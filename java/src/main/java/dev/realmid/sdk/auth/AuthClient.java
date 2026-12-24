package dev.realmid.sdk.auth;

import com.fasterxml.jackson.databind.JsonNode;
import dev.realmid.sdk.ErrorCode;
import dev.realmid.sdk.RealmException;
import dev.realmid.sdk.scope.Scopes;
import dev.realmid.sdk.split.CoSigner;
import dev.realmid.sdk.split.PartialSigning;
import dev.realmid.sdk.split.SplitState;
import dev.realmid.sdk.http.HttpTransport;
import dev.realmid.sdk.pagination.Page;
import dev.realmid.sdk.pagination.PageReader;
import dev.realmid.sdk.pagination.Paginated;
import dev.realmid.sdk.passkeys.MFAEnrollPasskeyRequest;
import dev.realmid.sdk.passkeys.MFAPasskeyOptionsRequest;
import dev.realmid.sdk.passkeys.PasskeyCeremony;
import dev.realmid.sdk.passkeys.PasskeyLoginOptionsRequest;
import dev.realmid.sdk.passkeys.PasskeyLoginRequest;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.function.Supplier;

/** SPEC §4. */
public final class AuthClient {

    private final HttpTransport http;
    private final String realmId;
    private final Supplier<String> originResolver;
    /**
     * ADR-102 — resolves the PARTNER's own role names for a principal in one
     * org. null means the claim is simply omitted.
     */
    private final ProductRolesHandler productRoles;
    /**
     * ADR-097 — resolves the PARTNER's own scope strings (granted authority)
     * for a principal in one org. null means the claim is simply omitted.
     */
    private final ScopesHandler scopes;
    /**
     * The pre-mint-hook design's seam — fires once identity and tenant are
     * settled, immediately before {@link #productRoles} and {@link #scopes}
     * resolve. null means the seam is simply not consulted.
     */
    private final IdentityResolvedHandler onIdentityResolved;
    /** SPEC 10.2 (audit e-01): the ONLY source of custom claims on an SDK-run mint. null = none. */
    private CustomClaimsHandler customClaims;

    /** Wired by {@code Realm}; partners configure it through {@code Realm.builder().customClaims(...)}. */
    public void setCustomClaimsHandler(CustomClaimsHandler h) { this.customClaims = h; }
    /** ADR-041: where logout pushes the access token's jti. Null → no push. */
    private dev.realmid.sdk.revocation.RevocationCache revocation;
    /** SPEC 6.7 / 10.1 step 3a: where logout records the revoked session. Null on a bare AuthClient. */
    private dev.realmid.sdk.tokens.TokensClient tokens;
    private dev.realmid.sdk.verifier.Verifier verifier;
    private java.time.Clock clock = java.time.Clock.systemUTC();

    /** Wires the session store, the verifier and the clock that logout needs (SPEC 10.1 step 3a). */
    public void setLogoutSupport(dev.realmid.sdk.tokens.TokensClient tokens,
                                 dev.realmid.sdk.verifier.Verifier verifier, java.time.Clock clock) {
        this.tokens = tokens;
        this.verifier = verifier;
        if (clock != null) this.clock = clock;
    }

    // ---- per-session refresh lock (SPEC §4.2, §4.3, §4.3a; go 0.64.2) ----

    private dev.realmid.sdk.session.SessionStateStore sessionStore;
    private long lockPollMillis = dev.realmid.sdk.session.SessionLocks.POLL_MILLIS;
    private int lockPollTries = dev.realmid.sdk.session.SessionLocks.POLL_TRIES;

    /**
     * Wires the {@code SessionStateStore} whose refresh lock {@link #token} and the direct
     * MFA calls given a {@code refreshToken} serialise on. A bare client without one runs
     * {@code token} unlocked and refuses an MFA call that asked for the lock.
     *
     * <p>INTERNAL: called by {@code Realm}; no stability promise.
     */
    public void setSessionStore(dev.realmid.sdk.session.SessionStateStore store) {
        this.sessionStore = store;
    }

    /** Test hook: shortens the lock wait. The spec values (50 ms x 60 = 3 s) are the default. */
    void setLockWait(long pollMillis, int tries) {
        this.lockPollMillis = pollMillis;
        this.lockPollTries = tries;
    }

    private static final java.time.Duration WORK_BOUND = dev.realmid.sdk.session.SessionLocks.WORK_BOUND;

    /**
     * Runs {@code work} under the per-session lock keyed on {@code refreshToken} (SPEC §4.3), or
     * bare when it is empty. The issuer call runs bounded at the mint timeout on a thread
     * detached from the caller, so a cancelled caller cannot abandon a rotation the issuer
     * already performed. The rotated token is stored as the {@code mfa-verify} outcome BEFORE the
     * lock is released, also when the post-verify mint failed after the issuer rotated.
     */
    private Session withSessionLock(String refreshToken, java.util.function.Supplier<Session> work) {
        if (refreshToken == null || refreshToken.isEmpty()) return work.get();
        if (sessionStore == null) {
            throw new IllegalStateException("realmid: a refreshToken needs the Realm's session store");
        }
        Runnable release = dev.realmid.sdk.session.SessionLocks.acquire(
                sessionStore, refreshToken, lockPollMillis, lockPollTries);
        try {
            String rotated = null;
            try {
                // The work runs on THIS thread, so the partner's hooks keep their thread-locals;
                // only each issuer call inside it is detached, under one shared WORK_BOUND.
                Session s = dev.realmid.sdk.session.Detached.bounded(WORK_BOUND, work);
                rotated = s.refreshToken();
                return s;
            } catch (LoginMintException e) {
                rotated = e.session() == null ? null : e.session().refreshToken();
                throw e;
            } catch (dev.realmid.sdk.DirectorySignInRequiredException e) {
                // A refusal after the second factor: the issuer has rotated all the same.
                rotated = e.session() == null ? null : e.session().refreshToken();
                throw e;
            } finally {
                if (rotated != null && !rotated.isEmpty()) {
                    dev.realmid.sdk.session.SessionLocks.storeMfaOutcome(
                            sessionStore, http.mapper(), refreshToken, rotated);
                }
            }
        } finally {
            release.run();
        }
    }

    public AuthClient(HttpTransport http, String realmId, Supplier<String> originResolver) {
        this(http, realmId, originResolver, null, null);
    }

    /** Pre-ADR-097-handler constructor; registers no scope resolver. */
    public AuthClient(HttpTransport http, String realmId, Supplier<String> originResolver,
                      ProductRolesHandler productRoles) {
        this(http, realmId, originResolver, productRoles, null);
    }

    /** Pre-onIdentityResolved constructor; registers no identity-resolved hook. */
    public AuthClient(HttpTransport http, String realmId, Supplier<String> originResolver,
                      ProductRolesHandler productRoles, ScopesHandler scopes) {
        this(http, realmId, originResolver, productRoles, scopes, null);
    }

    public AuthClient(HttpTransport http, String realmId, Supplier<String> originResolver,
                      ProductRolesHandler productRoles, ScopesHandler scopes,
                      IdentityResolvedHandler onIdentityResolved) {
        this.http = http;
        this.realmId = realmId;
        this.originResolver = originResolver;
        this.productRoles = productRoles;
        this.scopes = scopes;
        this.onIdentityResolved = onIdentityResolved;
    }

    /**
     * Registers the ADR-041 denylist {@link #logout} pushes to. Package-visible
     * wiring called by {@code Realm}; partners configure it through
     * {@code Realm.builder().revocation(...)}, never here.
     */
    public void setRevocationCache(dev.realmid.sdk.revocation.RevocationCache c) {
        this.revocation = c;
    }

    /**
     * SPEC §4.1 — exchange a provider token for a realm-scoped session.
     *
     * <h2>⚠️ BREAKING (ADR-102 D10): {@code login} MINTS now</h2>
     *
     * <p>Once the tenant is settled, {@code login} follows {@code /auth/login}
     * with a {@code /auth/token} mint, and the {@link ProductRolesHandler} runs
     * there. It is a CHANGED entry point, not a new one: a separate
     * {@code loginAndMint} would have been non-breaking and would have left the
     * default wrong — every consumer who never knew to re-mint would keep the
     * role-blind token, which is the exact failure this removes.
     *
     * <p>Two branches, and they are the two {@code /auth/login} already has:
     *
     * <ul>
     *   <li><b>exactly one tenant</b> — mint immediately; the caller gets a
     *       fully-minted session in one call, as today.</li>
     *   <li><b>several tenants</b> ({@link Session#needsTenantChoice()}) — do
     *       NOT mint. Your app presents the choice, with your labels and your
     *       role names, and calls {@link #completeLogin} on selection.</li>
     * </ul>
     *
     * <p><b>⚠️ Do NOT settle the multi-tenant branch with
     * {@link Session#selectTenant(String)}.</b> Its {@code tenants[0]} fallback
     * would mint for an ARBITRARY tenant and resolve THAT tenant's roles — a
     * silent wrong answer, not an error.
     *
     * <p>What moves for you: the {@code 412 mfa_required} gate now surfaces from
     * {@code login} where it previously surfaced from your own {@code token}
     * call.
     *
     * <p>The session {@code /auth/login} created is NOT discarded when the mint
     * fails: it rides on a {@link LoginMintException}, the ADR-102 OQ8 RECOVERY
     * ANCHOR. Read that class for why it is on the exception rather than in the
     * return value.
     */
    public Session login(LoginRequest req) {
        if ("passkey".equals(req.method())) {
            // SPEC 16.3: login with method "passkey" IS passkeyLogin (same tail).
            return passkeyLogin(PasskeyLoginRequest.of(req.ceremonyId(), req.credential())
                    .withTenantId(req.tenantId()).withOrigin(req.origin()).withDeviceName(req.deviceName()));
        }
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("realm_id", realmId);
        // ADR-051: the issuer's loginReq reads grant_type/provider/token —
        // it never reads "provider_token" and the deprecated "method" field
        // rides a legacyMethodToGrant shim (Sunset 2026-08-01). Mirrors Go's
        // Auth.Login. The platform access token is auto-attached as the
        // Authorization bearer by HttpTransport — the two-step exchange of
        // ADR-051 §4.0: platform bearer authorizes the caller, this token
        // authenticates the user.
        body.put("grant_type", "provider_token");
        body.put("provider", req.method());
        body.put("token", req.providerToken());
        // ADR-100 D16. Null-guarded, not empty-guarded: an EMPTY supplied list is
        // a real instruction ("this role confers nothing here") that the issuer
        // answers with a 403 naming the org. Folding it into "not supplied" would
        // mint the unnarrowed cap instead — the widest reading of the narrowest
        // input.
        if (req.rolePermissions() != null) body.put("role_permissions", req.rolePermissions());
        HttpTransport.Request r = HttpTransport.Request.of("POST", "/auth/login").body(body);
        attachOrigin(r, req.origin());
        // ADR-062: the device label rides as a header on the USER grant only.
        // The platform bootstrap this call sits behind is an M2M mint that
        // records no device, so it never carries the label.
        String deviceLabel = headerSafeDeviceName(req.deviceName());
        if (!deviceLabel.isEmpty()) {
            r.header("x-device-name", deviceLabel);
        }
        JsonNode raw = issuer(r);
        Session session = loginSession(raw);
        // ADR-102 D10 — mint once the tenant is settled. See the doc comment.
        String settled = settledTenant(session);
        if (settled != null && !settled.isEmpty()) {
            return mintOrThrowWithAnchor(session, settled, req.rolePermissions(), req.origin(), AuthFlow.LOGIN);
        }
        return session;
    }

    /**
     * R44 (SPEC 14.1): a login-shaped answer decodes WITHOUT its {@code access_token}. Every access token
     * comes from {@code /auth/token} (or {@code /auth/token/partial}), so a stray one on a login, MFA,
     * recovery or invitation answer is never surfaced.
     */
    private Session loginSession(JsonNode raw) {
        return http.mapper().convertValue(raw, Session.class).withoutAccessToken();
    }

    /**
     * Mints, and on failure throws a {@link LoginMintException} CARRYING the
     * session.
     *
     * <p><b>⚠️ Throwing a bare exception would silently drop the ADR-102 OQ8
     * recovery anchor</b>, because a caller's {@code catch} has no other handle
     * on the session — and the users stranded by that are exactly the ones
     * ADR-092's session-limit affordance and ADR-061's enrollment gate exist for.
     */
    private Session mintOrThrowWithAnchor(Session session, String tenantId,
                                          java.util.List<String> rolePermissions, String origin,
                                          AuthFlow flow) {
        try {
            return mintProductRoles(session, tenantId, rolePermissions, origin, flow);
        } catch (dev.realmid.sdk.DirectorySignInRequiredException e) {
            // SPEC 18.3: the refusal reaches the caller as itself, with the session on it.
            throw new dev.realmid.sdk.DirectorySignInRequiredException(
                    e.getMessage(), e.getHttpStatus(), e.getDetails(), session);
        } catch (RuntimeException e) {
            throw new LoginMintException(session, tenantId, e);
        }
    }

    /**
     * Finishes a multi-tenant login: runs the {@link ProductRolesHandler} for
     * the CHOSEN tenant, mints through {@code /auth/token}, and returns the
     * updated session (ADR-102 D10).
     *
     * <p>A record cannot be updated in place, so this RETURNS a new session
     * where Go and TS mutate one. The contract is identical; only the idiom
     * differs.
     *
     * <p>Call it when {@link Session#needsTenantChoice()} reported true and your
     * app has presented the choice. A tenant the session does not list is
     * refused LOCALLY rather than sent: the issuer's answer for it
     * ({@code invalid_credentials}) would read as a login failure rather than
     * the caller bug it is.
     */
    public Session completeLogin(Session session, String tenantId,
                                 java.util.List<String> rolePermissions) {
        if (session == null) throw new IllegalArgumentException("completeLogin needs a session");
        if (tenantId == null || tenantId.isEmpty()) {
            throw new IllegalArgumentException(
                    "completeLogin needs a tenantId — the multi-tenant branch does not "
                            + "auto-pick, and selectTenant's tenants[0] fallback would mint "
                            + "for an arbitrary org");
        }
        boolean known = session.tenants() == null || session.tenants().isEmpty();
        if (session.tenants() != null) {
            for (Session.TenantRef t : session.tenants()) {
                if (tenantId.equals(t.id())) {
                    known = true;
                    break;
                }
            }
        }
        if (!known) {
            throw new IllegalArgumentException(
                    "tenant " + tenantId + " is not one of this session's memberships");
        }
        return mintProductRoles(session, tenantId, rolePermissions, null, AuthFlow.TENANT_CHOICE);
    }

    /**
     * Returns the tenant a login resolved to, or null when the caller must still
     * choose (ADR-102 D10).
     *
     * <p>"Settled" means the issuer picked one: a flat {@code tenant_id}, or
     * exactly one membership. It deliberately does NOT fall back to
     * {@code tenants[0]} on a multi-tenant login — that is what
     * {@link Session#selectTenant(String)} does for a caller who has already
     * decided, and using it here would mint for an arbitrary org and resolve
     * that org's roles.
     */
    private static String settledTenant(Session s) {
        if (s == null) return null;
        if (s.tenantId() != null && !s.tenantId().isEmpty()) return s.tenantId();
        if (s.tenants() != null && s.tenants().size() == 1) return s.tenants().get(0).id();
        return null;
    }

    /**
     * Runs the handler and re-mints the session through {@code /auth/token}.
     *
     * <p>With NO handler configured and an access token ALREADY in hand it
     * returns the session unchanged: a round trip that could only reproduce the
     * token we are holding is pure cost, and skipping it is what keeps D10 from
     * taxing every consumer who never adopts the claim.
     *
     * <p>The remaining condition — no handler, no access token — is exactly the
     * guard RealmID's own BFF hand-rolled, with a comment explaining that the
     * issuer skips its inline single-tenant mint under MFA and that the 412 gate
     * "fires on /auth/token, which login never calls". That is SDK documentation
     * living in a consumer; once {@code login} mints, the guard collapses and
     * the gate surfaces for EVERY consumer.
     */
    private Session mintProductRoles(Session session, String tenantId,
                                     java.util.List<String> rolePermissions, String origin,
                                     AuthFlow flow) {
        String userId = null;
        if (session.user() != null && session.user().get("id") != null) {
            userId = String.valueOf(session.user().get("id"));
        }
        // The pre-mint-hook design's seam: fires BEFORE the short-circuit below,
        // so it runs whenever the tenant is settled regardless of whether
        // productRoles/scopes are configured at all — it is orthogonal to them,
        // not gated by them. An error here refuses the mint unconditionally and,
        // via mintOrThrowWithAnchor, rides the same LoginMintException anchor a
        // ProductRolesException/ScopesException would.
        fireIdentityResolved(flow, tenantId, userId, roleForTenant(session, tenantId),
                userField(session, "email"), userField(session, "display_name"));
        // BOTH handlers gate the short-circuit. Consulting productRoles alone
        // would leave a scopes-only consumer silently never minting at all —
        // the mirror of the refresh bug, pointed at the other lane.
        // R44: login never carries the access token the SDK uses, so there is no "token already in hand"
        // short-circuit: every settled login mints at /auth/token (or /auth/token/partial).
        // The handler's failure surfaces as a ProductRolesException / a
        // ScopesException and is NOT mapped into a RealmException. The session
        // stays intact so the caller can recover — see login's doc comment.
        java.util.List<String> roles = ProductRoles.resolve(productRoles, tenantId, userId);
        // ADR-097 granted authority, resolved on the SAME lanes and by the same
        // rules. A scopes handler that worked on refresh but not here would be
        // the mirror of the bug this whole seam exists to close, and would be
        // found the same way: by a partner, in production.
        java.util.List<String> grantedScopes = ScopeClaims.resolve(scopes, tenantId, userId);
        // SPEC 10.2: the handler is the only source of custom claims on this mint too.
        Map<String, Object> custom = CustomClaims.resolve(customClaims, tenantId, userId);
        TokenResponse mint = tokenUnlocked(new TokenRequest(
                session.refreshToken(), tenantId, custom, origin, rolePermissions,
                grantedScopes, roles));
        return session.withMint(mint, tenantId);
    }

    /**
     * Runs {@link #onIdentityResolved}, if configured. NOT retried — exactly
     * one invocation per derived-claims resolution, unlike
     * {@link ProductRoles#resolve} / {@link ScopeClaims#resolve} — and an
     * exception refuses the mint unconditionally, with no fail-open knob (a
     * partner expresses fail-open by catching their own error and returning).
     */
    private void fireIdentityResolved(AuthFlow flow, String tenantId, String userId,
                                      String role, String email, String displayName) {
        if (onIdentityResolved == null) return;
        IdentityResolvedEvent ev = new IdentityResolvedEvent(flow, realmId, tenantId, userId,
                role == null ? "" : role, email == null ? "" : email,
                displayName == null ? "" : displayName);
        try {
            onIdentityResolved.onIdentityResolved(ev);
        } catch (Exception e) {
            throw new IdentityResolvedException(tenantId, userId, flow, e);
        }
    }

    /**
     * The role the SESSION's own {@code tenants[]} list carries for
     * {@code tenantId} — the same lookup {@link Session#withMint} does AFTER
     * the mint, hoisted here as a read-only copy so the hook can see it BEFORE
     * the mint runs.
     */
    private static String roleForTenant(Session session, String tenantId) {
        String r = session.role();
        if (session.tenants() != null) {
            for (Session.TenantRef t : session.tenants()) {
                if (t.id() != null && t.id().equals(tenantId)) {
                    return t.role();
                }
            }
        }
        return r;
    }

    /** Best-effort read of a {@code Session.user()} field. The wire response
     *  today carries only {@code id} (issuer httpapi.loginUserObj), so this is
     *  future-proofing more than a live path — {@code null} is the honest,
     *  common answer. */
    private static String userField(Session session, String key) {
        if (session.user() == null) return null;
        Object v = session.user().get(key);
        return v == null ? null : String.valueOf(v);
    }

    /**
     * Re-mints a freshly-refreshed token so it carries the derived claims
     * (ADR-102 {@code product_roles}, ADR-097 {@code scope}), returning the
     * token response the caller should hand back.
     *
     * <h2>The bug this closes</h2>
     *
     * <p>{@link #mintProductRoles} ran on the LOGIN lanes only. Nothing ran on
     * refresh, and {@code RealmFilter.handleRefresh} minted with
     * {@code {refreshToken, tenantId, customClaims}} alone. So a BFF-fronted
     * session carried {@code product_roles} for one access-TTL and then lost it
     * for the rest of its life, while {@link ProductRolesHandler} promised in
     * writing that the handler "runs on EVERY mint, refresh included".
     *
     * <p>{@code scope} had the same hole with a sharper edge: the issuer NEVER
     * stores {@code scope} on a session (deliberately, so it cannot go stale),
     * so an unrequested claim is an absent one and
     * {@code Scopes.scopesFrom} reads absence as no granted authority. A
     * {@code ScopePolicy} gate therefore starts denying everything one
     * access-TTL into every session.
     *
     * <h2>Why the resolution happens AFTER the mint</h2>
     *
     * <p>A handler needs the user id, and the refresh lane does not have one: it
     * holds a refresh token, and the subject is inside the ACCESS token it does
     * not have yet. So the order is mint &rarr; read the subject &rarr; resolve
     * &rarr; re-mint. The subject is read LOCALLY (no network, no verification
     * round trip) from a token the issuer just signed and handed us.
     *
     * <p>The alternative — peeking the subject off the EXPIRING access token the
     * caller still holds — would save a round trip, but it reads a token we are
     * explicitly not verifying (its expiry is the reason we are here at all) and
     * it assumes the old token is still in hand at that point in the caller's
     * deployment. A refresh is not on a human's critical path the way a login
     * is, so the round trip is the cheaper mistake to make.
     *
     * <p><b>It is a NO-OP when neither handler is configured</b>, and that guard
     * is load bearing: it is what keeps the second round trip off every consumer
     * who never adopts either claim. The cost is opt-in with the feature.
     *
     * <p>An error from either handler REFUSES the refresh (as a
     * {@link ProductRolesException} / {@link ScopesException}) rather than
     * minting without the claim. Minting anyway would hand back a token that
     * reads as "no granted authority" to every gate — turning a transient blip
     * in the partner's store into an authorization outage our own logs record as
     * a clean 200.
     *
     * @param minted    the response the first {@code /auth/token} call returned
     * @param tenantId  the tenant the refresh was requested for
     * @return {@code minted} itself when nothing needed re-minting, else the
     *         second mint's response
     */
    public TokenResponse enrichRefreshMint(TokenResponse minted, String tenantId) {
        // The identity-resolved hook (§4.3 of the design doc) is consulted
        // HERE too, alongside the two resolvers — a hook-only consumer must
        // fire on refresh exactly as a resolver-only one does, or it would
        // silently never see a refresh-lane (user, tenant) pair at all.
        if (productRoles == null && scopes == null && onIdentityResolved == null && customClaims == null) return minted;
        if (minted == null
                || minted.refreshToken() == null || minted.refreshToken().isEmpty()) {
            // Nothing to re-mint against. A credential-bootstrapped session gets
            // no refresh token at all (ADR-089), so this is a legitimate shape
            // and not an error — there is simply no second mint to make.
            return minted;
        }
        // Prefer the tenant the issuer actually settled on over the one we asked
        // for: on a tenant switch they differ, and resolving for the requested
        // tenant while the token is minted for another is a silent wrong answer.
        String tenant = minted.tenantId() != null && !minted.tenantId().isEmpty()
                ? minted.tenantId() : tenantId;
        // SPEC4_2_carry_all rule 1: the first mint rotated the refresh token, so EVERY later failure
        // (hook refusal, productRoles, scopes, customClaims, unreadable sub, second mint of any
        // status, 401 included) carries the rotated session.
        try {
            return enrichRotated(minted, tenant);
        } catch (RuntimeException e) {
            throw carrySession(e, minted);
        }
    }

    private TokenResponse enrichRotated(TokenResponse minted, String tenant) {
        JwtPeek.UserFields uf = JwtPeek.userFields(minted.accessToken());
        String userId = uf.sub();
        if (userId == null && customClaims != null) {
            // SPEC4_2_rotate_handover decision (c): the handler needs the subject; never return a
            // token silently lacking the partner's claims. Refuse with the handler error type and
            // carry the rotated session.
            throw carrySession(new CustomClaimsException(tenant, null, 0,
                    new IllegalStateException("customClaims: could not read the subject from the minted access token")),
                    minted);
        }
        if (userId == null) {
            // Deliberately NOT an error for a resolver-only consumer. The peek
            // is a convenience over a token the issuer signed; if its shape
            // ever changes we degrade to the old behaviour (the claim is
            // omitted) rather than breaking every refresh.
            //
            // BUT: when the identity-resolved hook is configured, "identity is
            // known" is its whole contract, and silently not firing is exactly
            // the failure this hook exists to end. Refuse the refresh instead —
            // this reaches ZERO current consumers, since nobody can have
            // configured a handler that did not exist before this change.
            if (onIdentityResolved != null) {
                throw new IdentityResolvedException(tenant, null, AuthFlow.REFRESH,
                        new IllegalStateException(
                                "identity: could not read the subject from the minted access token"));
            }
            return minted;
        }
        // Best-effort fields the wire response has no room for on this lane —
        // there is no session object on a refresh, only the freshly minted
        // token the issuer just signed and handed back.
        fireIdentityResolved(AuthFlow.REFRESH, tenant, userId, "", uf.email(), uf.name());

        if (productRoles == null && scopes == null && customClaims == null) return minted;

        java.util.List<String> roles = ProductRoles.resolve(productRoles, tenant, userId);
        // SPEC 10.2 (audit e-01): the handler, never request data, is the source of custom claims.
        Map<String, Object> custom = resolveCarrying(minted, tenant, userId);
        java.util.List<String> grantedScopes = ScopeClaims.resolve(scopes, tenant, userId);
        boolean nothingToCarry = (roles == null || roles.isEmpty())
                && (grantedScopes == null || grantedScopes.isEmpty())
                && custom == null;
        if (nothingToCarry) {
            // Both empty means both claims would be omitted, so the re-mint could
            // only reproduce the token we are already holding. Skipping it also
            // keeps a handler that legitimately returns nothing from costing a
            // round trip on every refresh forever.
            return minted;
        }

        // Re-mint against the ROTATED refresh token. The first mint already
        // spent the one the caller presented; re-using it would fail as a replay.
        try {
            return tokenUnlocked(new TokenRequest(minted.refreshToken(), tenant, custom, null,
                    null, grantedScopes, roles));
        } catch (RuntimeException e) {
            // SPEC4_2_rotate_handover rule 1: the first mint rotated the token; a refused or failed
            // second mint must not drop it.
            throw carrySession(e, minted);
        }
    }

    /** The §10.2 handler's output; its failure after a rotation carries the rotated session (rule 1). */
    private Map<String, Object> resolveCarrying(TokenResponse first, String tenant, String userId) {
        try {
            return CustomClaims.resolve(customClaims, tenant, userId);
        } catch (CustomClaimsException | CustomClaimKeyException e) {
            throw carrySession(e, first);
        }
    }

    /** Wraps {@code e} in the carrier holding the first mint's rotated refresh token and access token. */
    private static RefreshHandedOverException carrySession(RuntimeException e, TokenResponse first) {
        if (e instanceof RefreshHandedOverException ho) return ho;
        return new RefreshHandedOverException(e, first.refreshToken(), first.accessToken());
    }

    /**
     * SPEC4_2_fill: a direct {@link #token} call that omits customClaims (null) with a handler
     * configured is mint, read sub, handler, re-mint on the ROTATED refresh token. An explicit map,
     * even empty, is sent as given; a tokenless rotation is returned as minted.
     */
    private TokenResponse mintAndFill(TokenRequest req) {
        TokenResponse first = tokenUnlocked(req);
        if (customClaims == null || req.customClaims() != null) return first;
        if (first == null || first.refreshToken() == null || first.refreshToken().isEmpty()) return first;
        String tenant = first.tenantId() != null && !first.tenantId().isEmpty() ? first.tenantId() : req.tenantId();
        String userId = JwtPeek.userFields(first.accessToken()).sub();
        if (userId == null) {
            throw carrySession(new CustomClaimsException(tenant, null, 0,
                    new IllegalStateException("customClaims: could not read the subject from the minted access token")),
                    first);
        }
        Map<String, Object> custom = resolveCarrying(first, tenant, userId);
        if (custom == null || custom.isEmpty()) return first;
        try {
            return tokenUnlocked(new TokenRequest(first.refreshToken(), tenant, custom, req.origin(),
                    req.rolePermissions(), req.scope(), req.productRoles()));
        } catch (RuntimeException e) {
            throw carrySession(e, first);
        }
    }

    /** How many times {@link #token} follows a rotated token handed over by a winner whose request differed. */
    private static final int TOKEN_MAX_HOPS = 3;

    /**
     * SPEC §4.2. With a non-empty refresh token it takes the per-session refresh lock (the one the
     * middleware's refresh and MFA routes, and a direct MFA call given {@code refreshToken}, take),
     * so concurrent rotations of one session never both reach the issuer (go 0.64.2): a
     * concurrent identical request adopts the winner's result; one whose request differs retries
     * on the winner's ROTATED token (never the spent one), up to three hand-overs, then fails with
     * a {@link RefreshSupersededException} carrying the newest token. The issuer call runs bounded
     * at the mint timeout on a thread detached from the caller. The lock holds only across
     * replicas sharing one session store; a raw HTTP call to the issuer is not covered.
     */
    public TokenResponse token(TokenRequest req) {
        if (sessionStore == null || req.refreshToken() == null || req.refreshToken().isEmpty()) {
            return mintAndFill(req);
        }
        // A bad request never spends (and so never rotates away) the token: refuse it before the lock.
        Scopes.wireValue(req.scope());
        TokenRequest cur = req;
        for (int hop = 0; hop < TOKEN_MAX_HOPS; hop++) {
            String[] next = new String[1];
            TokenResponse out;
            try {
                out = tokenLockedOnce(cur, next);
            } catch (RuntimeException e) {
                throw carryAfterHandOver(e, req.refreshToken(), cur.refreshToken());
            }
            if (out != null) return out;
            cur = new TokenRequest(next[0], cur.tenantId(), cur.customClaims(), cur.origin(),
                    cur.rolePermissions(), cur.scope(), cur.productRoles());
        }
        throw new RefreshSupersededException(cur.refreshToken());
    }

    /**
     * SPEC §4.2: once the held token differs from the one the caller sent, every error carries it
     * ({@link RefreshHandedOverException}), except a token-level one (refresh_invalid, any 401).
     */
    /** A stored refresh outcome rebuilt as an error; the typed passkey exception is re-derived from the code (SPEC 3.1). */
    private static RealmException replayed(ErrorCode code, dev.realmid.sdk.session.RefreshOutcome oc) {
        ErrorCode c = code == null ? ErrorCode.SERVER_ERROR : code;
        RealmException typed = RealmException.directoryTyped(c, oc.message(), oc.status(), oc.details());
        if (typed == null) typed = RealmException.passkeyTyped(c, oc.message(), oc.status(), oc.details());
        return typed != null ? typed : new RealmException(c, oc.message(), oc.status(), oc.details());
    }

    private static RuntimeException carryAfterHandOver(RuntimeException e, String sent, String held) {
        if (held == null || held.isEmpty() || held.equals(sent)) return e;
        if (e instanceof RefreshSupersededException || e instanceof RefreshHandedOverException) return e;
        if (e instanceof RealmException r
                && (r.getCode() == ErrorCode.REFRESH_INVALID || r.getHttpStatus() == 401)) return e;
        return new RefreshHandedOverException(e, held);
    }

    /** Everything in the request that shapes the minted token; its prefix is shared with no middleware outcome. */
    private String tokenFingerprint(TokenRequest req) {
        Map<String, Object> shape = new LinkedHashMap<>();
        shape.put("tenant", req.tenantId());
        shape.put("custom", req.customClaims());
        shape.put("rolePermissions", req.rolePermissions());
        shape.put("productRoles", req.productRoles());
        shape.put("scope", req.scope());
        try {
            return "token\u0000" + http.mapper().copy()
                    .configure(com.fasterxml.jackson.databind.SerializationFeature.ORDER_MAP_ENTRIES_BY_KEYS, true)
                    .writeValueAsString(shape);
        } catch (java.io.IOException e) {
            return "token\u0000" + shape;
        }
    }

    private static boolean tokenLevel(dev.realmid.sdk.session.RefreshOutcome oc) {
        return ErrorCode.REFRESH_INVALID.wire().equals(oc.code()) || oc.status() == 401;
    }

    private static boolean tokenOutcomeUsable(dev.realmid.sdk.session.RefreshOutcome oc, String fp, String key) {
        if (oc.carriesSession()) return true;
        if (!oc.ok()) return fp.equals(oc.fp()) || tokenLevel(oc);
        if (fp.equals(oc.fp())) return true;
        return oc.refreshToken() != null && !oc.refreshToken().isEmpty() && !oc.refreshToken().equals(key);
    }

    private dev.realmid.sdk.session.RefreshOutcome loadOutcome(String key) {
        try {
            return dev.realmid.sdk.session.Detached.call(() -> {
                java.util.Optional<byte[]> b = sessionStore.getRefreshResult(
                        dev.realmid.sdk.session.SessionKeys.outcomeKey(key));
                return b.isPresent() ? dev.realmid.sdk.session.RefreshOutcome.decode(http.mapper(), b.get()) : null;
            }, STORE_TIMEOUT);
        } catch (RuntimeException | java.util.concurrent.TimeoutException e) {
            // Could not find out whether a previous winner already rotated: minting could
            // re-present a spent token. Fail closed.
            throw new RealmException(ErrorCode.SERVER_ERROR, "session store unavailable", 503, null, e);
        }
    }

    /** One winner-or-loser round: the result, or null with {@code next[0]} = the rotated token to retry on. */
    private TokenResponse tokenLockedOnce(TokenRequest req, String[] next) {
        String key = req.refreshToken();
        String fp = tokenFingerprint(req);
        dev.realmid.sdk.session.RefreshOutcome oc;
        dev.realmid.sdk.session.SessionStateStore.RefreshLock lock;
        RefreshHandedOverException winnerErr = null;
        if (Thread.currentThread().isInterrupted()) {
            throw new RealmException(ErrorCode.SERVER_ERROR, "cancelled before the session lock", 503, null);
        }
        // Detached and bounded; its release is too (SessionLocks.tryOnce), so an interrupted caller
        // cannot make the store drop the lock write.
        lock = dev.realmid.sdk.session.SessionLocks.tryOnce(sessionStore, dev.realmid.sdk.session.SessionKeys.lockKey(key));
        if (lock.acquired()) {
            try {
                // An outcome already stored (a repeat inside the window) answers the call, unless it
                // was minted for another request AND did not rotate the token: then no spent token
                // needs protecting and this call mints.
                oc = loadOutcome(key);
                if (oc != null && !tokenOutcomeUsable(oc, fp, key)) oc = null;
                if (oc == null) {
                    try {
                        oc = dev.realmid.sdk.session.RefreshOutcome.success(fp,
                                dev.realmid.sdk.session.Detached.call(() -> mintAndFill(req), WORK_BOUND), key);
                    } catch (RefreshHandedOverException e) {
                        // SPEC4_2_rotate_handover: store the rotated session with the error, and
                        // rethrow this very exception to the winner (its cause is the handler's).
                        winnerErr = e;
                        oc = dev.realmid.sdk.session.RefreshOutcome.errorCarrying(fp,
                                e.getHttpStatus() > 0 ? e.getHttpStatus() : 500, e.getCode().wire(),
                                e.getMessage(), e.getDetails(), e.accessToken(), e.refreshToken(), key);
                    } catch (RealmException e) {
                        oc = dev.realmid.sdk.session.RefreshOutcome.error(fp, e.getHttpStatus(),
                                e.getCode().wire(), e.getMessage(), e.getDetails());
                    } catch (java.util.concurrent.TimeoutException e) {
                        oc = dev.realmid.sdk.session.RefreshOutcome.error(fp, 504, ErrorCode.SERVER_ERROR.wire(),
                                "refresh timed out", null);
                    }
                    // errors too: a retry of a consumed token is a reuse. Detached, so a caller that
                    // hung up mid-mint still records the rotation (Go: a fresh context).
                    final dev.realmid.sdk.session.RefreshOutcome toStore = oc;
                    try {
                        dev.realmid.sdk.session.Detached.run(() ->
                                sessionStore.putRefreshResult(dev.realmid.sdk.session.SessionKeys.outcomeKey(key),
                                        toStore.encode(http.mapper()), dev.realmid.sdk.session.SessionLocks.OUTCOME_TTL),
                                STORE_TIMEOUT);
                    } catch (RuntimeException | java.util.concurrent.TimeoutException ignored) { /* the winner still answers its own caller */ }
                }
            } finally {
                try { lock.release().run(); } catch (RuntimeException ignored) { /* the TTL frees it */ }
            }
        } else {
            oc = null;
            for (int i = 0; i < lockPollTries && oc == null; i++) {
                try {
                    // A read error here keeps polling: a loser never mints, so waiting is safe.
                    oc = dev.realmid.sdk.session.Detached.call(() -> {
                        java.util.Optional<byte[]> b = sessionStore.getRefreshResult(
                                dev.realmid.sdk.session.SessionKeys.outcomeKey(key));
                        return b.isPresent() ? dev.realmid.sdk.session.RefreshOutcome.decode(http.mapper(), b.get()) : null;
                    }, STORE_TIMEOUT);
                } catch (RuntimeException | java.util.concurrent.TimeoutException ignored) {
                    oc = null;
                }
                if (oc != null) break;
                if (Thread.currentThread().isInterrupted()) break;
                try {
                    Thread.sleep(lockPollMillis);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
            }
            if (oc == null) {
                throw new RealmException(ErrorCode.SERVER_ERROR, "refresh in progress", 503, null);
            }
        }
        if (winnerErr != null) throw winnerErr;
        if (oc.carriesSession()) {
            // SPEC4_2_rotate_handover: a stored failure that carries the rotated session. The same
            // request gets the error WITH the token; another request retries on the live token.
            if (fp.equals(oc.fp())) {
                ErrorCode code = ErrorCode.fromWire(oc.code());
                throw new RefreshHandedOverException(replayed(code, oc),
                        oc.refreshToken(), oc.accessToken());
            }
            next[0] = oc.refreshToken();
            return null;
        }
        if (!oc.ok()) {
            if (fp.equals(oc.fp()) || tokenLevel(oc)) {
                ErrorCode code = ErrorCode.fromWire(oc.code());
                throw replayed(code, oc);
            }
            // Another request's shape-specific failure says nothing about this one. Every issuer
            // 4xx on /auth/token is returned before the rotation is written, so the token is still
            // live: go round again on it (the lock is free now, so this call mints for itself).
            next[0] = key;
            return null;
        }
        if (!fp.equals(oc.fp())) {
            // Minted for a different request or by an MFA verify: hand over the rotated token; the
            // caller retries on it as an ordinary winner.
            next[0] = oc.refreshToken() == null || oc.refreshToken().isEmpty() ? key : oc.refreshToken();
            return null;
        }
        return oc.toTokenResponse();
    }

    private static final java.time.Duration STORE_TIMEOUT = dev.realmid.sdk.session.SessionLocks.STORE_TIMEOUT;

    /** One issuer call: detached from the caller and bounded when inside a locked block, plain otherwise. */
    private JsonNode issuer(HttpTransport.Request r) {
        return dev.realmid.sdk.session.Detached.io(() -> http.request(r));
    }

    /**
     * The unlocked mint: for a caller that already holds the per-session lock (the lock is not re-entrant).
     *
     * <p>INTERNAL: public only for the middleware; no stability promise. Partners call {@link #token}.
     */
    public TokenResponse tokenUnlocked(TokenRequest req) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("realm_id", realmId);
        body.put("refresh_token", req.refreshToken());
        body.put("tenant_id", req.tenantId());
        if (req.customClaims() != null) body.put("custom_claims", req.customClaims());
        // ADR-100 D18 — supplied on refresh too, or a refreshed token comes back
        // WIDER than the one it replaces. See the note on the login body above
        // for why this is null-guarded rather than empty-guarded.
        if (req.rolePermissions() != null) body.put("role_permissions", req.rolePermissions());
        // ADR-102 D11 rule 2. Keyed on EMPTINESS, not null — the opposite of
        // rolePermissions directly above, and the difference is the whole point.
        // An empty rolePermissions is an instruction ("this role confers nothing
        // here"); an empty productRoles is not, because absent and empty must
        // mean the same thing. Every token issued before ADR-102 has no claim at
        // all, so a reader handles absence regardless, and minting [] would
        // invent a third state for them to interpret.
        if (req.productRoles() != null && !req.productRoles().isEmpty()) {
            body.put("product_roles", req.productRoles());
        }
        // ADR-097 mint half. Keyed on emptiness, not null — the inverse of
        // rolePermissions above, and for the stated reason: parseScope trims and
        // returns nil for "", so an empty scope IS an absent one. Computed
        // BEFORE the request is built, so an unsendable entry never spends (and
        // rotates away) the refresh token.
        String scopeWire = Scopes.wireValue(req.scope());
        if (scopeWire != null) body.put("scope", scopeWire);
        boolean split = splitState != null && splitState.isSplit();
        HttpTransport.Request r = HttpTransport.Request.of("POST", split ? "/auth/token/partial" : "/auth/token").body(body);
        attachOrigin(r, req.origin());
        JsonNode raw = issuer(r);
        if (split) raw = finishPartial(raw);
        return http.mapper().convertValue(raw, TokenResponse.class);
    }

    /**
     * SPEC 14.2: finishes a {@code /auth/token/partial} answer with the partner's share. A corrupt partial, a
     * kid the bundle does not hold, or a signature that does not verify throws and releases NO access token.
     */
    private JsonNode finishPartial(JsonNode raw) {
        JsonNode s = raw == null ? null : raw.get("signing");
        if (s == null || !s.isObject() || !"partial".equals(raw.path("token_type").asText(null))) {
            throw new RealmException(ErrorCode.SERVER_ERROR,
                    "a split realm's token endpoint answered without a partial signature");
        }
        String kid = s.path("kid").asText("");
        String jwt = CoSigner.coSign(splitState.entry(kid), splitState.expectedIssuer(), new PartialSigning(kid,
                s.path("header").asText(null), s.path("payload").asText(null), s.path("partial_ri").asText(null)));
        splitState.noteExpiresIn(raw.path("expires_in").asLong(0));
        com.fasterxml.jackson.databind.node.ObjectNode out = ((com.fasterxml.jackson.databind.node.ObjectNode) raw).deepCopy();
        out.remove("signing");
        out.put("access_token", jwt);
        out.put("token_type", "Bearer");
        return out;
    }

    private SplitState splitState;

    /** INTERNAL: called by {@code Realm}; the split-signing state (SPEC 14.2). */
    public void setSplitState(SplitState s) {
        this.splitState = s;
    }

    /**
     * SPEC §4.2.1 — build a {@link TokenManager} for a long-lived,
     * single-identity client, seeded with a refresh token the client already
     * holds (obtained out-of-band, e.g. at enrollment). The manager refreshes
     * against {@code POST /auth/token} directly on that token.
     */
    public TokenManager newTokenManager(String refreshToken) {
        return new TokenManager(this, refreshToken, null);
    }

    /** SPEC §4.2.1 — {@link #newTokenManager(String)} with options. */
    public TokenManager newTokenManager(String refreshToken, TokenManagerOptions opts) {
        return new TokenManager(this, refreshToken, opts);
    }

    /**
     * SPEC §4.3. With {@link MFAVerifyRequest#refreshToken()} set, the call runs under the
     * per-session refresh lock (go 0.64.2); the middleware's own route never sets it.
     */
    public Session mfaVerify(MFAVerifyRequest req) {
        return withSessionLock(req.refreshToken(), () -> mfaVerifyUnlocked(req));
    }

    /**
     * SPEC §4.3a — completes an MFA challenge with a single-use recovery code in place of the
     * TOTP code ({@code POST /auth/mfa/recovery}, ADR-077 §2). Post-verify handling is that of
     * {@link #mfaVerify}, under {@link AuthFlow#MFA_RECOVERY}. The code is consumed and the
     * returned session has {@link Session#reenrollRequired()} set: the old authenticator is
     * cleared, so the user must re-enroll. Errors: 401 for an invalid challenge or code, 429
     * {@code mfa_too_many_fails}.
     */
    public Session redeemRecoveryCode(RedeemRecoveryCodeRequest req) {
        return withSessionLock(req.refreshToken(), () -> redeemRecoveryCodeUnlocked(req));
    }

    private Session redeemRecoveryCodeUnlocked(RedeemRecoveryCodeRequest req) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("realm_id", realmId);
        body.put("mfa_challenge_token", req.challengeToken());
        body.put("code", req.code());
        HttpTransport.Request r = HttpTransport.Request.of("POST", "/auth/mfa/recovery").body(body);
        attachOrigin(r, req.origin());
        if (req.onBehalfOfIp() != null && !req.onBehalfOfIp().isEmpty()) r.header("x-on-behalf-of-ip", req.onBehalfOfIp());
        Session session = loginSession(issuer(r));
        return finishMfaSession(session, req.origin(), AuthFlow.MFA_RECOVERY);
    }

    /** The post-verify handling shared by every lane that completes an MFA challenge (ADR-102 D10). */
    private Session finishMfaSession(Session session, String origin, AuthFlow flow) {
        // A step-up issues the token the user carries for the rest of the session, so it is the
        // LAST lane that may hand back a claim-blind one. Without this, a partner who requires
        // MFA has every human denied by their own scope gate immediately after passing the
        // second factor.
        String settled = settledTenant(session);
        if (settled != null && !settled.isEmpty()) {
            return mintOrThrowWithAnchor(session, settled, null, origin, flow);
        }
        return session;
    }

    private Session mfaVerifyUnlocked(MFAVerifyRequest req) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("realm_id", realmId);
        // Wire field is "mfa_challenge_token" (server MFAVerifyRequest required:
        // [mfa_challenge_token, code]). Go (sdk/go/auth.go) and TS
        // (sdk/ts/src/auth.ts) send the same key.
        body.put("mfa_challenge_token", req.challengeToken());
        boolean hasCred = req.credential() != null && !req.credential().isNull() && !req.credential().isMissingNode();
        String method = req.method() == null || req.method().isEmpty() ? (hasCred ? "passkey" : "totp") : req.method();
        boolean hasCode = req.code() != null && !req.code().isEmpty();
        if ((hasCred && (hasCode || !"passkey".equals(method))) || ("passkey".equals(method) && !hasCred)) {
            throw new RealmException(ErrorCode.BAD_REQUEST,
                    "mfa verify: a passkey answer takes a credential and no code; a code answer takes no credential");
        }
        if (hasCred) {
            body.put("method", method);
            body.put("ceremony_id", req.ceremonyId());
            body.put("credential", req.credential()); // JsonNode: serialised verbatim
            if (req.emailRecoveryCodes()) body.put("email_recovery_codes", true);
        } else {
            body.put("code", req.code());
            body.put("method", method);
        }
        HttpTransport.Request r = HttpTransport.Request.of("POST", "/auth/mfa/verify").body(body);
        attachOrigin(r, req.origin());
        if (req.onBehalfOfIp() != null && !req.onBehalfOfIp().isEmpty()) r.header("x-on-behalf-of-ip", req.onBehalfOfIp());
        JsonNode raw = issuer(r);
        Session session = loginSession(raw);
        return finishMfaSession(session, req.origin(), AuthFlow.MFA_VERIFY);
    }

    /**
     * SPEC §X.4 — partner OTP single-factor login. Wraps {@code POST
     * /auth/login} with {@code grant_type=otp} (ADR-071 §4 renamed the grant
     * value from {@code otp_internal}; direct cutover — the issuer no longer
     * accepts the old name); {@code identifier} is an E.164 phone or email the
     * server resolves to a tenant-scoped user, {@code presented} is the
     * manager-issued OTP value the user typed. Realm precondition:
     * {@code otp_login_enabled = true}. Mirrors Go's {@code Auth.OTPLogin} /
     * TS's {@code auth.otpLogin}.
     */
    public Session otpLogin(OtpLoginRequest req) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("realm_id", realmId);
        body.put("grant_type", "otp");
        body.put("identifier", req.identifier());
        body.put("presented", req.presented());
        if (req.tenantId() != null && !req.tenantId().isEmpty()) body.put("tenant_id", req.tenantId());
        HttpTransport.Request r = HttpTransport.Request.of("POST", "/auth/login").body(body);
        attachOrigin(r, req.origin());
        JsonNode raw = issuer(r);
        Session session = loginSession(raw);
        // ADR-102 D10 — an OTP login is a login. This lane was uncovered until
        // the Go SDK's AST-derived lane guard found it; the defect report that
        // prompted the guard named only mfaVerify.
        String settled = settledTenant(session);
        if (settled != null && !settled.isEmpty()) {
            return mintOrThrowWithAnchor(session, settled, null, req.origin(), AuthFlow.OTP);
        }
        return session;
    }

    /**
     * Signs a customer workload in through its link (SPEC 17.4) in ONE call: {@code POST /auth/token}
     * ({@code /auth/token/partial} on a split realm) with the token-exchange grant. Sent exactly once.
     * The answer has no refresh token; {@code tenantId} and {@code role} are null for a
     * {@code service} subject (read the organization from the token's {@code tenant_id} claim).
     * {@code subjectType} is {@code service} for a link; a caller handing the result on MUST refuse
     * anything else. An empty link id or subject token is refused here, before anything is sent, with
     * {@code details.server_code} {@code missing_binding_id} / {@code missing_subject_token}. A failed
     * platform-token mint carries a {@code server_code} too ({@code platform_token_unavailable} when
     * the issuer gave none), so it is never read as a refused identity token.
     * No released server has workload links yet.
     */
    public TokenResponse workloadLogin(WorkloadLoginRequest req) {
        if (req.bindingId() == null || req.bindingId().isEmpty()) {
            throw new RealmException(ErrorCode.BAD_REQUEST, "bindingId is required for a workload login",
                    400, Map.of("server_code", "missing_binding_id"));
        }
        if (req.subjectToken() == null || req.subjectToken().isEmpty()) {
            throw new RealmException(ErrorCode.BAD_REQUEST, "subjectToken is required for a workload login",
                    400, Map.of("server_code", "missing_subject_token"));
        }
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("grant_type", "urn:ietf:params:oauth:grant-type:token-exchange");
        body.put("subject_token", req.subjectToken());
        body.put("subject_token_type", "urn:ietf:params:oauth:token-type:jwt");
        body.put("binding_id", req.bindingId());
        body.put("platform_id", realmId);
        boolean split = splitState != null && splitState.isSplit();
        HttpTransport.Request r = HttpTransport.Request.of("POST", split ? "/auth/token/partial" : "/auth/token")
                .body(body).tagPlatformTokenFailure(); // no Origin: a workload is not a browser (SPEC 17.4)
        if (req.onBehalfOfIp() != null && !req.onBehalfOfIp().isEmpty()) r.header("x-on-behalf-of-ip", req.onBehalfOfIp());
        JsonNode raw = issuer(r);
        if (split) raw = finishPartial(raw);
        return http.mapper().convertValue(raw, TokenResponse.class);
    }

    /**
     * Pairs a SERVICE ACCOUNT by OTP in ONE call (owner ruling Q3, 2026-10-29): {@code POST /auth/token}
     * ({@code /auth/token/partial} on a split realm) with {@code grant_type=otp}, {@code identifier},
     * {@code presented} and a REQUIRED {@code tenant_id}; the answer carries the access and refresh
     * tokens. A bot never uses {@code /auth/login}, which stays people-only. A missing tenant id is
     * refused here with {@code details.server_code = missing_tenant_id}. People keep {@link #otpLogin}.
     */
    public TokenResponse serviceAccountOtpLogin(ServiceAccountOtpLoginRequest req) {
        if (req.tenantId() == null || req.tenantId().isEmpty()) {
            throw new RealmException(ErrorCode.BAD_REQUEST, "tenantId is required for a service-account OTP login",
                    400, Map.of("server_code", "missing_tenant_id"));
        }
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("realm_id", realmId);
        body.put("grant_type", "otp");
        body.put("identifier", req.identifier());
        body.put("presented", req.presented());
        body.put("tenant_id", req.tenantId());
        boolean split = splitState != null && splitState.isSplit();
        HttpTransport.Request r = HttpTransport.Request.of("POST", split ? "/auth/token/partial" : "/auth/token").body(body);
        attachOrigin(r, req.origin());
        JsonNode raw = issuer(r);
        if (split) raw = finishPartial(raw);
        return http.mapper().convertValue(raw, TokenResponse.class);
    }

    /**
     * SPEC X.4a (issuer ADR-116) — send the sign-in code to a person who is NOT signed in, by SMS
     * or WhatsApp: {@code POST /auth/otp/send-login} with the platform token. The answer is
     * enumeration-safe by design ({@code sentIfRegistered} is always true), so show the same text
     * whether or not the number is registered, then call {@link #otpLogin} with the same
     * identifier (and tenantId). {@code onBehalfOfIp} rides as {@code X-On-Behalf-Of-IP}. The 202
     * body is bare, not {@code {"data":...}}. Mirrors Go's {@code Auth.SendLoginCode} / TS's
     * {@code auth.sendLoginCode}.
     */
    public SendLoginCodeResponse sendLoginCode(SendLoginCodeRequest req) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("identifier", req.identifier());
        body.put("delivery_mode", req.deliveryMode());
        if (req.tenantId() != null && !req.tenantId().isEmpty()) body.put("tenant_id", req.tenantId());
        HttpTransport.Request r = HttpTransport.Request.of("POST", "/auth/otp/send-login").body(body);
        if (req.onBehalfOfIp() != null && !req.onBehalfOfIp().isEmpty()) {
            r.header("x-on-behalf-of-ip", req.onBehalfOfIp());
        }
        JsonNode raw = issuer(r);
        return new SendLoginCodeResponse(raw != null && raw.path("sent_if_registered").asBoolean(false));
    }

    /**
     * ADR-104 — sign in with a native username/password credential.
     *
     * <p>Every failure collapses to {@code 401 invalid_credentials} — an unknown
     * handle, a user with no credential row, a wrong password, a stored
     * algorithm this issuer cannot verify. Reporting "this account has no
     * password set" separately would tell a prober which accounts are
     * password-enabled.
     *
     * <p><b>⚠️ {@code 403 password_must_change} is DIFFERENT and is not
     * collapsed:</b> the password was CORRECT, but an administrator set it, so
     * it is an assertion rather than a proof and the holder must replace it
     * through {@code PUT /me/password} first. Saying "invalid credentials" there
     * would send them to a reset flow that does not exist.
     *
     * <p>A {@code kind=service} account cannot hold a password: its lanes are
     * {@code api_key} and {@code otp}/{@code view_bff} (ADR-071), and a service
     * account with a human-chosen secret is a shared password by another name.
     */
    public Session passwordLogin(PasswordLoginRequest req) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("realm_id", realmId);
        body.put("grant_type", "password");
        body.put("identifier", req.identifier());
        body.put("presented", req.presented());
        if (req.newPassword() != null && !req.newPassword().isEmpty()) {
            body.put("new_password", req.newPassword()); // change at sign-in (ADR-111, SPEC 4.1.8)
        }
        if (req.tenantId() != null && !req.tenantId().isEmpty()) {
            body.put("tenant_id", req.tenantId());
        }
        // Never replayed: with newPassword set a replay presents the now-dead password.
        HttpTransport.Request r = HttpTransport.Request.of("POST", "/auth/login").body(body).noRetry();
        attachOrigin(r, req.origin());
        return finishPasswordGrant(issuer(r), req.origin());
    }

    /**
     * SPEC 16.3: finishes a passkey sign-in via {@code POST /auth/login grant_type=passkey}. It runs the SAME
     * tail as {@link #passwordLogin} (login, then the product-roles mint once the tenant is settled; a mint
     * failure hands the session back as {@link LoginMintException}). Typed refusals:
     * {@code PasskeySignInDisabledException}, {@code PasskeyWrongOrgException},
     * {@code PasskeySecondFactorOnlyException}. A credential is single-use: it is never retried.
     */
    public Session passkeyLogin(PasskeyLoginRequest req) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("realm_id", realmId);
        body.put("grant_type", "passkey");
        body.put("ceremony_id", req.ceremonyId());
        body.put("credential", req.credential()); // JsonNode: serialised verbatim
        if (req.tenantId() != null && !req.tenantId().isEmpty()) body.put("tenant_id", req.tenantId());
        HttpTransport.Request r = HttpTransport.Request.of("POST", "/auth/login").body(body).noRetry();
        attachOrigin(r, req.origin());
        String label = headerSafeDeviceName(req.deviceName());
        if (!label.isEmpty()) r.header("x-device-name", label);
        if (req.onBehalfOfIp() != null && !req.onBehalfOfIp().isEmpty()) r.header("x-on-behalf-of-ip", req.onBehalfOfIp());
        return finishPasswordGrant(issuer(r), req.origin(), AuthFlow.PASSKEY);
    }

    private PasskeyCeremony ceremony(String path, Map<String, Object> body, String ip, String userToken) {
        HttpTransport.Request r = HttpTransport.Request.of("POST", path).body(body);
        if (ip != null && !ip.isEmpty()) r.header("x-on-behalf-of-ip", ip);
        if (userToken != null && !userToken.isEmpty()) r.header("x-user-token", userToken);
        return http.mapper().convertValue(issuer(r), PasskeyCeremony.class);
    }

    /**
     * SPEC 16.3: starts a passkey sign-in, {@code POST /auth/passkeys/login/begin} (anonymous: platform
     * bearer, no actor). The options carry an EMPTY allowCredentials (discoverable credentials).
     */
    public PasskeyCeremony passkeyLoginOptions(PasskeyLoginOptionsRequest req) {
        Map<String, Object> body = new LinkedHashMap<>();
        if (req.tenantId() != null && !req.tenantId().isEmpty()) body.put("tenant_id", req.tenantId());
        return ceremony("/auth/passkeys/login/begin", body, req.onBehalfOfIp(), null);
    }

    /** SPEC 16.3: starts the passkey answer to an MFA challenge, {@code POST /auth/mfa/passkey/begin}. */
    public PasskeyCeremony mfaPasskeyOptions(MFAPasskeyOptionsRequest req) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("mfa_challenge_token", req.challengeToken());
        return ceremony("/auth/mfa/passkey/begin", body, req.onBehalfOfIp(), null);
    }

    /**
     * SPEC 16.3: starts enrolling a passkey as the first MFA factor, {@code POST /auth/mfa/enroll/passkey/begin}.
     * Like {@link #enrollMfa} it is refresh-authed (refresh token in the body, no per-session lock: it does not
     * rotate). The answer carries an ENROLL-scoped {@code mfaChallengeToken}; finish with
     * {@link #mfaVerify} (method "passkey", ceremonyId, credential).
     */
    public PasskeyCeremony mfaEnrollPasskeyOptions(MFAEnrollPasskeyRequest req) {
        if (req.tenantId() == null || req.tenantId().isEmpty()) {
            // Owner ruling Q-W3c-1: the server never guesses the membership. Refused locally, no HTTP call.
            throw new RealmException(ErrorCode.BAD_REQUEST, "tenant_id is required to enrol a passkey as an MFA factor",
                    400, Map.of("server_code", "missing_tenant_id"));
        }
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("refresh_token", req.refreshToken());
        body.put("tenant_id", req.tenantId());
        return ceremony("/auth/mfa/enroll/passkey/begin", body, req.onBehalfOfIp(), req.userToken());
    }

    /**
     * ADR-117 D6: asks whether an invitation sign-up link is still usable, writing and consuming
     * nothing, so a page can say so BEFORE asking for a username. {@code POST
     * /auth/invitations/inspect {token}}; the token goes in the body only and is never logged.
     * One failure code for every bad link (unknown, used, expired, superseded, withdrawn):
     * {@code invalid_invitation_token}.
     */
    public InvitationInspection inspectInvitation(String token) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("token", token);
        JsonNode raw = issuer(HttpTransport.Request.of("POST", "/auth/invitations/inspect").body(body));
        JsonNode d = gofrData(raw);
        if (d == null) d = raw;
        if (d == null) return new InvitationInspection("", "", null);
        String at = d.path("expires_at").isTextual() ? d.get("expires_at").asText() : null;
        try {
            return new InvitationInspection(d.path("tenant_id").asText(""),
                    d.path("tenant_display_name").asText(""), at == null ? null : java.time.Instant.parse(at));
        } catch (java.time.format.DateTimeParseException e) {
            throw new RealmException(ErrorCode.SERVER_ERROR, "unexpected expires_at in invitation inspect response", e);
        }
    }

    /**
     * ADR-117 D6: accepts an invitation from its sign-up link, creating the username and password,
     * and SIGNS THE PERSON IN. {@code POST /auth/invitations/accept}. The answer is exactly the
     * {@code grant_type=password} login's, from the same completion code: this returns the same
     * {@link Session} as {@link #passwordLogin}, and an MFA challenge or first-login enrolment
     * arrives as the same {@code mfa_required} / {@code mfa_registration_required} error. Accepting
     * never proves the invited email. Input errors ({@code invalid_username};
     * {@code password_too_short}/{@code password_too_long} as {@code details.server_code}) are
     * checked before the token is touched, so the link is not burned. {@code identifier_collision}
     * (409, username taken in that org) is the one the person can fix. NEVER retried: a replay after
     * a lost response answers {@code invalid_invitation_token} though the account WAS created.
     */
    public Session acceptInvitation(AcceptInvitationRequest req) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("token", req.token());
        body.put("username", req.username());
        body.put("password", req.password());
        HttpTransport.Request r = HttpTransport.Request.of("POST", "/auth/invitations/accept").body(body).noRetry();
        attachOrigin(r, req.origin());
        return finishPasswordGrant(issuer(r), req.origin());
    }

    /** The shared completion of a password-grant response (login and invitation accept). */
    private Session finishPasswordGrant(JsonNode raw, String origin) {
        return finishPasswordGrant(raw, origin, AuthFlow.PASSWORD);
    }

    private Session finishPasswordGrant(JsonNode raw, String origin, AuthFlow flow) {
        Session session = loginSession(raw);
        // ADR-104 R-e: a change at sign-in ended the holder's other sessions; write them into the
        // session store like logout does so a local verify refuses them. /auth/login is raw(...),
        // so revoked_sids is top-level here (unlike the GoFr-wrapped reset/me routes).
        session = session.withRevokedSids(revokeLocally(
                sessionIds(null, raw == null ? null : raw.get("revoked_sids"))));
        // ADR-102 D10 — same mint rule as login: once the tenant is settled the
        // product-roles handler runs and the session is re-minted. A password
        // login is a login, so it must not be the one lane that returns a
        // role-blind token.
        String settled = settledTenant(session);
        if (settled != null && !settled.isEmpty()) {
            return mintOrThrowWithAnchor(session, settled, null, origin, flow);
        }
        return session;
    }

    /**
     * SPEC §X.5 — partner OTP second-factor verify. Thin wrapper over
     * {@link #mfaVerify(MFAVerifyRequest)} with {@code method=otp} pre-set
     * (ADR-071 §4 renamed the value from {@code otp_internal}); the
     * {@code mfaToken} comes from a prior {@code /auth/login} response that
     * advertised {@code "otp"} in {@code methods[]}. Realm precondition:
     * {@code otp_mfa_enabled = true} and the user is enrolled in {@code otp}.
     * Mirrors Go's {@code Auth.MFAVerifyOTP} / TS's {@code auth.mfaVerifyOtp}.
     */
    public Session mfaVerifyOtp(MfaVerifyOtpRequest req) {
        return mfaVerify(new MFAVerifyRequest(req.mfaToken(), req.presented(), "otp", req.origin(),
                req.refreshToken()));
    }

    /** SPEC §4.4. */
    public Map<String, Object> logout(LogoutRequest req) {
        if (req == null) req = LogoutRequest.empty();
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("realm_id", realmId);
        body.put("refresh_token", req.refreshToken());
        if (req.all()) body.put("all", true);
        HttpTransport.Request r = HttpTransport.Request.of("POST", "/auth/logout").body(body);
        attachOrigin(r, req.origin());
        JsonNode raw;
        try {
            raw = issuer(r);
        } catch (RuntimeException e) {
            // The issuer call failed: fall back to a VERIFIED, UNEXPIRED bearer (step 3a.3).
            revokeByVerifiedBearer(req.accessToken());
            throw e;
        }
        // SPEC 10.1 step 3a: the ISSUER names the session to revoke (sid, and
        // revoked_sids for all=true). Only when it names none do we fall back to
        // the caller's bearer, and only if that verifies unexpired.
        java.util.List<String> sids = raw != null && raw.isObject()
                ? sessionIds(raw.get("sid"), raw.get("revoked_sids")) : java.util.List.of();
        if (!sids.isEmpty()) {
            for (String id : sids) revokeSessionEverywhere(id);
        } else {
            revokeByVerifiedBearer(req.accessToken());
        }
        @SuppressWarnings("unchecked")
        Map<String, Object> out = http.mapper().convertValue(raw, Map.class);
        return out == null ? Map.of("status", "ok") : out;
    }

    /**
     * Merges an optional {@code sid} with a {@code revoked_sids} array, de-duplicated and in order,
     * skipping empties. A non-array {@code revoked_sids} is ignored (never an error: an older
     * issuer omits it). One copy of the policy shared by logout and the ADR-104 R-e whole-identity
     * revokes.
     *
     * <p><b>INTERNAL, no stability promise:</b> {@code public} only because {@code MeClient} (another
     * package) shares it. Not part of the SDK API; may change in any release.
     */
    public static java.util.List<String> sessionIds(JsonNode sid, JsonNode revokedSids) {
        java.util.LinkedHashSet<String> out = new java.util.LinkedHashSet<>();
        if (sid != null && sid.isTextual() && !sid.asText().isEmpty()) out.add(sid.asText());
        if (revokedSids != null && revokedSids.isArray()) {
            for (JsonNode n : revokedSids) {
                if (n.isTextual() && !n.asText().isEmpty()) out.add(n.asText());
            }
        }
        return java.util.List.copyOf(out);
    }

    /**
     * ADR-104 R-e: writes each session id into the session store (and the revocation cache when
     * configured), as logout does. A store write error is logged by the store layer and never
     * thrown. Store I/O is bounded at 2s and detached by {@link #revokeSessionEverywhere}.
     * Returns {@code ids} for chaining.
     */
    java.util.List<String> revokeLocally(java.util.List<String> ids) {
        for (String id : ids) revokeSessionEverywhere(id);
        return ids;
    }

    /** The {@code data} object of a GoFr-wrapped success body, or null when the body is not wrapped. */
    static JsonNode gofrData(JsonNode raw) {
        JsonNode d = raw == null ? null : raw.get("data");
        return d != null && d.isObject() ? d : null;
    }

    /**
     * ADR-111 (SPEC 4.10): asks whether a reset-link token is still usable without writing
     * anything, so a page can show invalid / expired / used / superseded BEFORE asking for a
     * password. {@code POST /auth/password/reset/inspect {token}}; the token goes in the body only,
     * never a query string, and is never logged. The SDK sends its platform bearer as on every auth
     * call, which pins the call to the configured realm. Errors: reset_token_invalid,
     * reset_token_expired, reset_token_used, reset_token_superseded.
     */
    public PasswordResetInspection inspectPasswordReset(String token) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("token", token);
        JsonNode data = gofrData(issuer(HttpTransport.Request.of("POST", "/auth/password/reset/inspect").body(body)));
        JsonNode at = data == null ? null : data.get("expires_at");
        try {
            return new PasswordResetInspection(
                    at != null && at.isTextual() ? java.time.Instant.parse(at.asText()) : null);
        } catch (java.time.format.DateTimeParseException e) {
            throw new RealmException(ErrorCode.SERVER_ERROR, "unexpected expires_at in password-reset inspect response", e);
        }
    }

    /**
     * ADR-111 (SPEC 4.10): sets the password a reset link was sent for. It mints NO session: send
     * the holder to {@link #passwordLogin}, where every MFA and eligibility gate lives.
     *
     * <p>NEVER retried by the SDK: a consume replayed after a lost response answers
     * {@code reset_token_used} even though the password WAS set. Length rules are the issuer's
     * ({@code password_too_short} / {@code password_too_long} arrive as
     * {@code details.server_code}); the SDK does not pre-validate. The token and
     * {@code newPassword} are secrets and are never logged.
     *
     * <p>ADR-104 R-e: the consume ends every session of the person in the realm; the response's
     * {@code revoked_sids} are written into the session store before this returns.
     */
    public PasswordResetConsumed consumePasswordReset(String token, String newPassword) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("token", token);
        body.put("new_password", newPassword);
        JsonNode data = gofrData(issuer(HttpTransport.Request.of("POST", "/auth/password/reset")
                .body(body).noRetry()));
        java.util.List<String> ids = data == null ? java.util.List.of()
                : sessionIds(null, data.get("revoked_sids"));
        return new PasswordResetConsumed(revokeLocally(ids));
    }

    /**
     * Revokes {@code sessionKey} locally: the session store (SPEC 6.7) and, when
     * configured, the ADR-041 {@code Revocation} cache, both until now + 24h.
     * Best-effort BY DESIGN: the issuer-side revocation is the load-bearing
     * operation and has already happened, so a store that throws must not turn a
     * successful logout into a failed one.
     */
    public void revokeSessionEverywhere(String sessionKey) {
        if (sessionKey == null || sessionKey.isEmpty()) return;
        if (tokens != null) tokens.revokeSession(sessionKey); // never throws
        if (revocation != null) {
            try {
                revocation.revoke(sessionKey, java.time.Instant.now(clock).plus(java.time.Duration.ofHours(24)));
            } catch (RuntimeException ignored) {
                // see above
            }
        }
    }

    /**
     * SPEC 10.1 step 3a.3: revokes the session of {@code accessToken} ONLY if it
     * passes the full {@code verify()} - expiry included. An expired, forged,
     * wrongly typed or blank-sub token revokes nothing: anyone holding any old
     * access token of a live session could otherwise log the user out of this
     * app. Never throws.
     */
    public void revokeByVerifiedBearer(String accessToken) {
        if (accessToken == null || accessToken.isEmpty() || verifier == null) return;
        try {
            revokeSessionEverywhere(dev.realmid.sdk.session.SessionKeys.sessionKey(verifier.verify(accessToken)));
        } catch (RuntimeException ignored) {
            // not a live, trustworthy token: nothing to revoke locally
        }
    }

    /** SPEC §4.5, escort form (R60): the actor is the one the realm carries ({@code withUserToken}). */
    public void revokeSession(String sessionId) {
        revokeSession(sessionId, null);
    }

    /**
     * SPEC §4.5. {@code userToken}, when non-empty, rides in {@code X-User-Token} for this call (the
     * platform token stays the bearer, R60); null means the realm's own actor. No actor is
     * {@link dev.realmid.sdk.ActorRequiredException}.
     */
    public void revokeSession(String sessionId, String userToken) {
        HttpTransport.Request r = HttpTransport.Request.of(
                "DELETE", "/auth/sessions/" + java.net.URLEncoder.encode(sessionId, java.nio.charset.StandardCharsets.UTF_8));
        http.applyActor(r, "revokeSession", null, userToken, null);
        issuer(r);
    }

    /** SPEC §4.6, escort form (R60): the actor is the one the realm carries ({@code withUserToken}). */
    public Paginated<Session> listSessions() {
        return listSessions(null);
    }

    /**
     * SPEC §4.6. Note: paginated wire shape per SPEC §7. {@code userToken} as in
     * {@link #revokeSession(String, String)}.
     */
    public Paginated<Session> listSessions(String userToken) {
        return Paginated.of(opts -> {
            Map<String, Object> q = new LinkedHashMap<>();
            if (opts.cursor() != null) q.put("cursor", opts.cursor());
            if (opts.limit() != null) q.put("limit", opts.limit());
            HttpTransport.Request r = HttpTransport.Request.of("GET", "/auth/sessions").query(q);
            http.applyActor(r, "listSessions", null, userToken, null);
            JsonNode raw = issuer(r);
            return PageReader.read(http.mapper(), raw, Session.class);
        });
    }

    /**
     * SPEC §10.1 / §10.4 — mint an MFA challenge token from an access
     * token. The middleware uses this to issue 412 envelopes on
     * MFA-protected paths without forcing the partner app to round-trip
     * through {@link #login} again.
     *
     * The server endpoint may not exist yet. On 404/501, this throws
     * {@link RealmException} with {@link ErrorCode#SERVER_ERROR} and the
     * message "mfa challenge mint not yet supported by server" — same
     * semantics as the TS/Go SDKs.
     */
    public MfaChallengeMint mintMfaChallenge(String accessToken) {
        // Empty body — the bearer identifies user, session, and realm.
        Map<String, Object> body = new LinkedHashMap<>();
        JsonNode raw;
        try {
            // R60: the user's access token names the caller in X-User-Token; the platform token is the bearer.
            raw = http.request(HttpTransport.Request.of("POST", "/auth/mfa/challenge")
                    .header("x-user-token", accessToken).body(body));
        } catch (RealmException e) {
            if (e.getHttpStatus() == 404 || e.getHttpStatus() == 501) {
                throw new RealmException(ErrorCode.SERVER_ERROR,
                        "mfa challenge mint not yet supported by server", e);
            }
            throw e;
        }
        MFAChallenge c = http.mapper().convertValue(raw, MFAChallenge.class);
        if (c == null || c.mfaChallengeToken() == null || c.mfaChallengeToken().isEmpty()) {
            throw new RealmException(ErrorCode.SERVER_ERROR,
                    "mfa challenge mint not yet supported by server");
        }
        java.util.List<String> methods = c.methods();
        if (methods == null || methods.isEmpty()) methods = java.util.List.of("totp");
        return new MfaChallengeMint(c.mfaChallengeToken(), methods);
    }

    /** Result of {@link #mintMfaChallenge(String)} (SPEC §10.4). */
    public record MfaChallengeMint(String challengeToken, java.util.List<String> methods) {

    /** Never prints a credential. */
    @Override
    public String toString() {
        return "MfaChallengeMint[redacted]";
    }
}

    /**
     * Self-service MFA enroll — refresh-authed {@code POST /auth/mfa/enroll}
     * (ADR-061). The user's {@code refreshToken} authorizes enrollment, so a
     * first-login user whose access token was withheld by the MFA gate can
     * still bootstrap a factor; the same call serves a post-login user
     * switching into an MFA-required tenant. The refresh travels in the body
     * and the platform token rides as the Authorization bearer (auto-attached
     * by {@link HttpTransport}), exactly mirroring {@link #token(TokenRequest)}.
     *
     * <p>{@code method} is optional (server defaults to {@code "totp"}).
     * Returns the freshly provisioned TOTP secret, an otpauth QR URL, recovery
     * codes, and an enroll-scoped {@code mfa_challenge_token} the caller
     * completes via {@link #mfaVerify(MFAVerifyRequest)} — there is no separate
     * confirm step.
     */
    public MfaEnrollment enrollMfa(SelfEnrollMfaRequest req) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("refresh_token", req.refreshToken());
        body.put("tenant_id", req.tenantId());
        if (req.method() != null && !req.method().isEmpty()) body.put("method", req.method());
        // No explicit bearer: HttpTransport auto-attaches the platform token,
        // and the refresh rides in the body (mirrors token()).
        HttpTransport.Request r = HttpTransport.Request.of("POST", "/auth/mfa/enroll").body(body);
        attachOrigin(r, req.origin());
        JsonNode raw = issuer(r);
        return http.mapper().convertValue(raw, MfaEnrollment.class);
    }

    /**
     * Self-service MFA disable — {@code DELETE /auth/mfa} with a step-up TOTP
     * code in the body. Current-user op; dual-mode bearer. The server returns
     * {@code {"status":"disabled"}}; the SDK returns void.
     */
    public void disableMfa(DisableMfaRequest req) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("code", req.code());
        HttpTransport.Request r = HttpTransport.Request.of("DELETE", "/auth/mfa").body(body);
        http.applyActor(r, "disableMfa", req.userId(), req.userToken(), req.onBehalfOfIp());
        issuer(r);
    }

    /**
     * Revoke all of the current user's sessions — {@code DELETE /auth/sessions}.
     * Current-user op; dual-mode bearer; no body. The server returns
     * {@code {"status":"ok"}}; the SDK returns void. Revocation-class tokens
     * are rejected by the server with {@code insufficient_scope}, surfaced as a
     * {@link RealmException}.
     */
    public void revokeAllSessions(RevokeAllSessionsRequest req) {
        HttpTransport.Request r = HttpTransport.Request.of("DELETE", "/auth/sessions");
        http.applyActor(r, "revokeAllSessions", req.userId(), req.userToken(), req.onBehalfOfIp());
        issuer(r);
    }

    /**
     * List the current user's enrolled MFA authenticator(s) and remaining
     * backup-code count — {@code GET /auth/mfa/authenticators} (issuer v0.50.0).
     * A read, NOT MFA-gated. Current-user op; dual-mode bearer; no body.
     */
    public AuthenticatorList listAuthenticators(ListAuthenticatorsRequest req) {
        HttpTransport.Request r = HttpTransport.Request.of("GET", "/auth/mfa/authenticators");
        http.applyActor(r, "listAuthenticators", req.userId(), req.userToken(), req.onBehalfOfIp());
        JsonNode raw = issuer(r);
        return http.mapper().convertValue(raw, AuthenticatorList.class);
    }

    /**
     * Mint a fresh set of recovery codes for the current user — {@code POST
     * /auth/mfa/recovery/regenerate} (issuer v0.50.0), invalidating the previous
     * set. Requires a CONFIRMED enrollment (else {@code RealmException(conflict)},
     * 409, code {@code not_enrolled}) and is gated on a FRESH TOTP within the
     * elevated window ({@code RealmException(mfa_required)}, 412, until
     * re-verified). Codes are shown once and also emailed (ADR-079). Current-user
     * op; dual-mode bearer; no body.
     */
    public RecoveryCodes regenerateRecoveryCodes(RegenerateRecoveryCodesRequest req) {
        HttpTransport.Request r = HttpTransport.Request.of("POST", "/auth/mfa/recovery/regenerate");
        http.applyActor(r, "regenerateRecoveryCodes", req.userId(), req.userToken(), req.onBehalfOfIp());
        JsonNode raw = issuer(r);
        return http.mapper().convertValue(raw, RecoveryCodes.class);
    }

    /**
     * Removes the characters an HTTP header field value cannot carry (C0
     * controls and DEL). NOT a policy check: the issuer's
     * {@code sanitizeDeviceName} strips the same class AND caps the value at
     * 120 characters — the cap stays there, because a client-side copy of a
     * server policy drifts the day either side changes.
     *
     * <p>This exists because the transport refuses such a value outright: the
     * JDK's {@code HttpRequest.Builder.header} rejects illegal characters, as
     * undici and Go's http client do, so a label containing a newline did not
     * arrive sanitized — the whole login failed with an error naming the
     * network rather than the argument. Stripping here yields exactly the value
     * the server would have stored.
     */
    static String headerSafeDeviceName(String s) {
        if (s == null) return "";
        StringBuilder b = new StringBuilder(s.length());
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c >= 0x20 && c != 0x7f) b.append(c);
        }
        return b.toString().trim();
    }

    private void attachOrigin(HttpTransport.Request r, String perCall) {
        String o = perCall != null && !perCall.isEmpty() ? perCall
                : (originResolver == null ? null : originResolver.get());
        if (o != null && !o.isEmpty()) r.header("origin", o);
    }
}
