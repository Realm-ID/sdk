package dev.realmid.sdk;

/**
 * Stable, machine-readable identifier for any SDK failure. Mirrors the
 * ErrorCode union in the TypeScript SDK and the constants in the Go SDK
 * (SPEC §3.1).
 */
public enum ErrorCode {
    // verifier
    MALFORMED("malformed"),
    WRONG_ALGORITHM("wrong_algorithm"),
    BAD_SIGNATURE("bad_signature"),
    WRONG_ISSUER("wrong_issuer"),
    WRONG_AUDIENCE("wrong_audience"),
    EXPIRED("expired"),
    NOT_YET_VALID("not_yet_valid"),
    UNKNOWN_KID("unknown_kid"),
    JWKS_FETCH_FAILED("jwks_fetch_failed"),

    // auth-flow
    PROVIDER_TOKEN_INVALID("provider_token_invalid"),
    MFA_REQUIRED("mfa_required"),
    /**
     * The first-factor-ENROLLMENT variant of the MFA gate (412): the realm or
     * tenant requires MFA and the user has no confirmed factor yet, so the
     * remedy is an enrollment screen rather than a code prompt. Go has carried
     * this since ADR-061; Java did not, so it collapsed into the generic 412
     * mapping for exactly the clients that must render a different screen.
     */
    MFA_REGISTRATION_REQUIRED("mfa_registration_required"),
    SESSION_LIMIT_REACHED("session_limit_reached"),
    TENANT_REQUIRED("tenant_required"),
    /** R86 (SPEC 14.10): 403 {@code actor_required}, and the SDK's local refusal of an actor-less call. */
    ACTOR_REQUIRED("actor_required"),
    /** SPEC 14.4: a token under a kid the partner's share bundle does not pin. */
    UNPINNED_KID("unpinned_kid"),
    /** SPEC 14.4: the share source could not be read; never reported as {@code jwks_fetch_failed}. */
    SHARE_LOAD_FAILED("share_load_failed"),
    /** SPEC 14.9: the share source is read-only (environment); rotation on it is refused. */
    SHARE_SOURCE_READ_ONLY("share_source_read_only"),
    /** Device authorization (SPEC 3.1, 15; ADR-122): the RFC 8628 poll errors and the approval-flow refusals. */
    AUTHORIZATION_PENDING("authorization_pending"),
    SLOW_DOWN("slow_down"),
    ACCESS_DENIED("access_denied"),
    EXPIRED_TOKEN("expired_token"),
    DEVICE_CODE_ATTEMPTS_EXCEEDED("device_code_attempts_exceeded"),
    SUBJECT_SUSPENDED("subject_suspended"),
    DEVICE_AUTHORIZATION_NOT_PENDING("device_authorization_not_pending"),
    DEVICE_AUTHORIZATION_COLLECTED("device_authorization_collected"),
    REVOKE_EXISTING_SESSIONS_REQUIRED("revoke_existing_sessions_required"),
    INVALID_CLIENT_ID("invalid_client_id"),
    TENANT_NOT_MEMBER("tenant_not_member"),
    /** R86: the BFF's 403 when the partner's CanApprove refuses; see {@link DeviceApprovalNotAllowedException}. */
    DEVICE_APPROVAL_NOT_ALLOWED("device_approval_not_allowed"),
    /** Emailed sign-in codes and lockout guards (SPEC 3.1; issuer ADR-123, ADR-124). */
    ACKNOWLEDGEMENT_REQUIRED("acknowledgement_required"),
    EMAIL_OTP_REQUIRES_IDENTIFYING_EMAIL("email_otp_requires_identifying_email"),
    EMAIL_OTP_RATE_LIMITED("email_otp_rate_limited"),
    LAST_BROWSER_SIGN_IN("last_browser_sign_in"),
    LAST_MACHINE_CREDENTIAL("last_machine_credential"),
    /** Passkeys (SPEC 16, 3.1; issuer ADR-126). Four are typed exceptions in {@code dev.realmid.sdk.passkeys}. */
    PASSKEYS_DISABLED("passkeys_disabled"),
    PASSKEY_RP_ID_UNSET("passkey_rp_id_unset"),
    PASSKEY_RP_ID_NOT_PROVEN("passkey_rp_id_not_proven"),
    PASSKEY_RP_ID_ORPHANS("passkey_rp_id_orphans"),
    PASSKEY_CEREMONY_INVALID("passkey_ceremony_invalid"),
    PASSKEY_VERIFICATION_FAILED("passkey_verification_failed"),
    PASSKEY_NEEDS_FRESH_SIGN_IN("passkey_needs_fresh_sign_in"),
    PASSKEY_ALREADY_REGISTERED("passkey_already_registered"),
    PASSKEY_NOT_FOR_SERVICE_ACCOUNTS("passkey_not_for_service_accounts"),
    PASSKEY_ATTESTATION_REQUIRED("passkey_attestation_required"),
    PASSKEY_AUTHENTICATOR_NOT_ALLOWED("passkey_authenticator_not_allowed"),
    PASSKEY_METADATA_UNAVAILABLE("passkey_metadata_unavailable"),
    PASSKEY_RELATED_ORIGIN_NOT_PROVEN("passkey_related_origin_not_proven"),
    PASSKEY_NOT_FOUND("passkey_not_found"),
    PASSKEY_SECOND_FACTOR_ONLY("passkey_second_factor_only"),
    PASSKEY_SIGN_IN_DISABLED("passkey_sign_in_disabled"),
    PASSKEY_WRONG_ORG("passkey_wrong_org"),
    LAST_MFA_FACTOR("last_mfa_factor"),
    PASSKEY_ORIGINS_UNSET("passkey_origins_unset"),
    PASSKEY_NOT_OFFERED("passkey_not_offered"),
    /** BFF-only (SPEC 3.1 amendment 2026-12-03): 400 on the passkey enrol-options route; the issuer never sends it. */
    TENANT_MISMATCH("tenant_mismatch"),
    REASON_REQUIRED("reason_required"),
    INVALID_REASON("invalid_reason"),
    DELINK_METHOD_REQUIRED("delink_method_required"),
    DELINK_METHOD_NOT_LINKABLE("delink_method_not_linkable"),
    TENANT_INVALID("tenant_invalid"),
    ACCOUNT_SUSPENDED("account_suspended"),
    ACCOUNT_DEACTIVATED("account_deactivated"),
    /**
     * Returned (409) by {@code POST /auth/login} when a different provider
     * identity attempts to claim a contact (email/phone) already bound to
     * another user — the ADR-080 Phase B new-provider approval gate. The login
     * fails <em>closed</em>; an owner/admin must explicitly delink the contact
     * ({@code UsersClient.delinkContact}) or hand the account back
     * ({@code UsersClient.handBack}) before the new identity can bind. The
     * user-facing message is "managed by your org — contact an admin".
     */
    CONTACT_ADMIN_REQUIRED("contact_admin_required"),
    REALM_ORIGIN_MISMATCH("realm_origin_mismatch"),
    /**
     * ADR-041 client-side realm pin: the SDK was constructed for realm A
     * but the platform access token's {@code iss} references realm B (a
     * confused-deputy guard). Emitted locally before any subsequent API
     * call — never a server code on the partner surface (SPEC §3.1). The
     * Java SDK does not yet perform this client-side pin (Go/TS do); the
     * constant is present for cross-language taxonomy parity.
     */
    REALM_MISMATCH("realm_mismatch"),
    MISSING_ORIGIN("missing_origin"),

    /**
     * ADR-097 — a {@code scope} entry on {@code POST /auth/token} is not an RFC
     * 6749 §3.3 scope-token. Refused rather than reshaped: a SPACE inside a
     * value would split one scope into two, silently changing the authority
     * granted.
     *
     * <p>{@code insufficient_scope} — the 403 an SDK route gate emits — is
     * deliberately NOT in this taxonomy: no issuer handler produces it, and a
     * taxonomy entry with no producer is a phantom.
     */
    INVALID_SCOPE("invalid_scope"),
    /**
     * ADR-097 — {@code scope} exceeds the realm's
     * {@code user_api_keys.max_permission_strings}. Refused at mint rather than
     * handed back as a token that dies at the next hop with an opaque proxy
     * error.
     */
    TOO_MANY_SCOPES("too_many_scopes"),
    /** ADR-097 — a {@code scope} entry exceeds {@code max_permission_string_len}. */
    SCOPE_TOO_LONG("scope_too_long"),
    /**
     * ADR-097 — this session class mints no {@code scope} claim (a
     * service-class refresh). Refused rather than ignored: a field that is
     * sendable and enforced nowhere reads as working.
     */
    SCOPE_NOT_SUPPORTED("scope_not_supported"),
    /**
     * ADR-097 D3 — a {@code custom_claims} key collides with a reserved JWT
     * claim name. Previously dropped silently; refused now, because a dropped
     * claim is indistinguishable from an honoured one on the caller's side.
     */
    RESERVED_CLAIM_KEY("reserved_claim_key"),
    /**
     * ADR-097 §F — a scope rename against a {@code realmid}-audience realm,
     * whose permission vocabulary is RealmID's own validated ADR-074 catalog.
     */
    REALMID_AUDIENCE_IMMUTABLE("realmid_audience_immutable"),
    /** {@code to} equals {@code from} on a role or scope rename. */
    INVALID_RENAME("invalid_rename"),
    /**
     * Returned by {@code POST /auth/token} when the presented refresh token is
     * expired, revoked, or reuse-detected — terminal for the caller (no retry
     * will help). Distinct from the generic {@link #UNAUTHORIZED} so long-lived
     * clients (the {@code TokenManager}, SPEC §4.2.1) can deterministically
     * branch on "re-authentication required" versus a transient 401. The SDK
     * does not subdivide expiry/revocation/reuse — all three collapse here, as
     * the issuer does not distinguish them on the wire (SPEC §3.1).
     */
    REFRESH_INVALID("refresh_invalid"),

    /**
     * {@code token_stale} (401, ADR-107 D10) comes from the VERIFIER, not the
     * issuer: the access token was minted before the subject's authority
     * changed, so its {@code role}/{@code scope}/{@code product_roles} no
     * longer describe them. The remedy is a SINGLE refresh, which the client
     * SDK performs transparently.
     *
     * <p>Distinct from {@link #UNAUTHORIZED} and {@link #REFRESH_INVALID} for
     * the reason {@code refresh_invalid} itself exists: a client that collapses
     * every 401 into "sign the user out" would sign people out on PROMOTION —
     * on a grant that just widened their access. Branch on this code BEFORE any
     * generic 401 handling.
     */
    TOKEN_STALE("token_stale"),

    /**
     * {@code user_suspended} (403, issuer ADR-104 R-d): the subject's row in THAT
     * org is suspended or deactivated. Not a sign-out; the person may be active
     * in another org.
     */
    USER_SUSPENDED("user_suspended"),

    /**
     * {@code tenant_disabled} (403, spec 0.59.0): the org the token is for is
     * suspended or deactivated. The session is NOT ended and the person's other
     * orgs are unaffected. See {@link RealmException#isTenantDisabled}.
     */
    TENANT_DISABLED("tenant_disabled"),

    /**
     * {@code realm_suspended} (410): the realm is suspended or deactivated (login,
     * token, OIDC discovery/JWKS and the like). Distinct from the 403
     * {@code tenant_disabled}. See {@link RealmException#isRealmSuspended}.
     */
    REALM_SUSPENDED("realm_suspended"),

    /**
     * {@code tenant_suspended} (410): the target org of an integration call is not
     * active. Distinct from the 403 {@code tenant_disabled}. See
     * {@link RealmException#isTenantSuspended}.
     */
    TENANT_SUSPENDED("tenant_suspended"),

    /**
     * {@code escort_suspended} (403 from the issuer, ADR-104 R-d): the BFF's own
     * /auth/* escort account is disabled. A service problem, not the user's.
     */
    ESCORT_SUSPENDED("escort_suspended"),

    /**
     * {@code last_owner} (409) is returned by BOTH owner-protection paths:
     * changing the owner's role, and DEACTIVATING the owner. Transfer ownership
     * first (ADR-076).
     *
     * <p>Registered 2026-09-04 after a partner reported their error mapper "had
     * no {@code last_owner} case" — because the SDK never gave them one. Two doc
     * comments promised the code by name while no taxonomy declared it, so it
     * arrived as a generic {@code conflict} in every language.
     *
     * <p><b>⚠️ Only {@code deactivated} is guarded.</b> SUSPENDING the sole
     * owner succeeds by design — suspension is reversible — so a tenant can be
     * left with a suspended owner and no administrator.
     */
    LAST_OWNER("last_owner"),

    // partner OTP primitive (SPEC §X)
    INVALID_OTP("invalid_otp"),
    OTP_EXPIRED("otp_expired"),
    OTP_LOCKED("otp_locked"),
    OTP_NOT_FOUND("otp_not_found"),
    INVALID_PURPOSE("invalid_purpose"),
    INVALID_SUBJECT_REF("invalid_subject_ref"),

    // service accounts (ADR-071) + sources (ADR-072)
    HANDLE_TAKEN("handle_taken"),
    INVALID_ROLE("invalid_role"),
    SERVICE_ACCOUNT_NOT_FOUND("service_account_not_found"),
    NOT_SERVICE("not_service"),

    // the sign-in choice per domain (SPEC 18.3)
    DIRECTORY_SIGN_IN_REQUIRED("directory_sign_in_required"),
    DIRECTORY_NOT_AVAILABLE("directory_not_available"),
    DIRECTORY_LOOKUP_FAILED("directory_lookup_failed"),
    INVALID_ACCOUNTS("invalid_accounts"),
    SIGN_IN_CHOICE_SET("sign_in_choice_set"),
    ADMIN_ORGANIZATION("admin_organization"),
    INVALID_SHOW("invalid_show"),
    REQUEST_CHANGED("request_changed"),
    DIRECTORY_ADDRESS_RESTRICTED("directory_address_restricted"),
    OWNER_LINK_NOT_CLEARABLE("owner_link_not_clearable"),
    JOINS_BY_DOMAIN("joins_by_domain"),
    NOT_SIGNED_IN_YET("not_signed_in_yet"),
    OWNER_CHANGED("owner_changed"),
    METHOD_VIOLATES_KIND("method_violates_kind"),
    SOURCE_NOT_FOUND("source_not_found"),
    USER_NOT_FOUND("user_not_found"),

    /**
     * What the issuer answers on every by-id platform route (16 call sites).
     * Registered for the same reason as the six sibling {@code *_not_found}
     * codes: without it the code falls back to the status mapping and the
     * caller cannot tell "no such platform" from any other 404 on the request.
     * It never distinguishes "not yours" from "never existed" — the issuer
     * answers both identically on purpose (issuer v0.78.0 oracle rule), which
     * is a security property rather than a taxonomy one.
     */
    PLATFORM_NOT_FOUND("platform_not_found"),

    // cross-realm integrations (ADR-082/083)
    SLUG_TAKEN("slug_taken"),
    INTEGRATION_NOT_FOUND("integration_not_found"),
    ALREADY_INSTALLED("already_installed"),
    /**
     * RETAINED BUT DEAD: the issuer has emitted neither
     * {@code role_not_service_typed} nor {@code role_not_installable} since
     * ADR-101 D7 replaced the installed role with a stated permission list.
     * Kept so existing {@code switch}/comparison branches still compile; they
     * can no longer arrive from a current issuer. Match
     * {@link #PERMISSIONS_REQUIRED} / {@link #UNKNOWN_PERMISSION} /
     * {@link #PERMISSIONS_EXCEED_GRANTOR} instead.
     */
    ROLE_NOT_SERVICE_TYPED("role_not_service_typed"),
    /** @see #ROLE_NOT_SERVICE_TYPED — retained but dead since ADR-101 D7. */
    ROLE_NOT_INSTALLABLE("role_not_installable"),

    // ADR-101 D7 install refusals — the stated-permission replacement for the
    // role-based install.
    /**
     * 400 — the install named no permission at all. This is also what a client
     * still sending the retired {@code role_id} body gets back: an install
     * granting nothing can authorise no call.
     */
    PERMISSIONS_REQUIRED("permissions_required"),
    /**
     * 400 — an entry is not in the ADR-074 catalog. A typo would otherwise
     * store INERT: the install reads as configured and enforces nothing.
     */
    UNKNOWN_PERMISSION("unknown_permission"),
    /**
     * 403 — you cannot grant an integration authority you do not hold yourself.
     * The tenant owner is implicit-all and never sees this.
     */
    PERMISSIONS_EXCEED_GRANTOR("permissions_exceed_grantor"),

    /**
     * {@code 400} — the cursor is non-numeric, signed, or beyond the maximum
     * offset. Caller correction: RESTART THE WALK.
     *
     * <p>Does NOT fire for a well-formed cursor past the end — that still
     * returns an empty last page, because rows can be deleted mid-walk. So an
     * {@code invalid_cursor} on a cursor the caller did not hand-construct is a
     * bug in its cursor handling, not a race.
     */
    INVALID_CURSOR("invalid_cursor"),
    /**
     * {@code 400} — the limit is non-numeric or {@code <= 0}. Caller
     * correction: FIX YOUR CONSTANT.
     *
     * <p>A limit ABOVE the maximum still CLAMPS rather than rejecting, so this
     * only ever means the value was not a usable page size. Two codes rather
     * than one because the remedy differs from {@link #INVALID_CURSOR}.
     */
    INVALID_LIMIT("invalid_limit"),

    /**
     * {@code 403} at MINT, not install: the installation row states no
     * permissions, so the token it would produce could authorise nothing.
     */
    INSTALL_GRANTS_NOTHING("install_grants_nothing"),
    INSTALLATION_NOT_FOUND("installation_not_found"),
    INSTALLATION_REVOKED("installation_revoked"),
    ROLE_UNAVAILABLE("role_unavailable"),
    KEY_CLASS_MISMATCH("key_class_mismatch"),

    // membership self-service (ADR-092 D5). Present so the specific code
    // reaches the caller instead of collapsing into the generic 409
    // {@link #CONFLICT} — each has a distinct remedy and they are
    // indistinguishable by status alone. OWNER_CANNOT_BE_REVOKED and
    // OWNER_CANNOT_LEAVE are the same rule (`tenants.owner_user_id` is NOT
    // NULL) on two routes: both are answered by an ADR-076 ownership transfer,
    // never by a retry.
    OWNER_CANNOT_BE_REVOKED("owner_cannot_be_revoked"),
    /**
     * (404) The self-service membership routes' refusal when the caller has no
     * reachable membership in the named org — three sites in the issuer's
     * {@code me_memberships.go}. It NEVER distinguishes "not yours" from "never
     * existed": both answer identically on purpose, the same oracle rule
     * {@link #PLATFORM_NOT_FOUND} carries. Registered because the TypeScript
     * SDK's {@code MembershipActionCode} already listed it by name while no
     * taxonomy declared it, so the code a caller was told to branch on arrived
     * as a generic {@link #NOT_FOUND} in every language.
     */
    MEMBERSHIP_NOT_FOUND("membership_not_found"),
    SINGLE_TENANT_NOT_REQUIRED("single_tenant_not_required"),
    NOT_INVITED("not_invited"),
    NOT_PENDING("not_pending"),
    INVITATIONS_UNAVAILABLE("invitations_unavailable"),
    OWNER_CANNOT_LEAVE("owner_cannot_leave"),
    ALREADY_LEFT("already_left"),

    // management / generic
    UNAUTHORIZED("unauthorized"),
    FORBIDDEN("forbidden"),
    // ADR-111 credential reset (SPEC 3.1). password_must_change / password_too_short /
    // password_too_long are deliberately NOT here: they stay on details.server_code.
    PASSWORD_UNCHANGED("password_unchanged"),
    PASSWORD_CHANGE_NOT_REQUIRED("password_change_not_required"),
    RESET_LINK_REQUIRED("reset_link_required"),
    NO_VERIFIED_EMAIL("no_verified_email"),
    VERIFIED_EMAIL_REQUIRED("verified_email_required"),
    RESET_THROTTLED("reset_throttled"),
    RESET_TOKEN_INVALID("reset_token_invalid"),
    RESET_TOKEN_EXPIRED("reset_token_expired"),
    RESET_TOKEN_USED("reset_token_used"),
    RESET_TOKEN_SUPERSEDED("reset_token_superseded"),
    // Phone-delivery channel codes (SPEC section 3.1; ADR-115, issuer spec 0.60.0).
    // delivery_unavailable is deliberately NOT here: it has shipped since ADR-103 and
    // arrives as details.server_code, so registering it would move it. Its new
    // `channel` field lands in details.channel.
    INVALID_CHANNEL_CONFIG("invalid_channel_config"),
    CHANNEL_VALIDATION_FAILED("channel_validation_failed"),
    CHANNEL_NOT_CONFIGURED("channel_not_configured"),
    PHONE_OTP_RATE_LIMITED("phone_otp_rate_limited"),
    // Sign-in code send codes (SPEC section 3.1; ADR-116, issuer spec 0.61.0).
    // sign_in_ip_rate_limited and invalid_on_behalf_of_ip are new to the wire. method_not_enabled
    // is registered although it already ships (400 on the ADR-094 domain-SSO routes, where it
    // arrived as details.server_code): a BEHAVIOUR CHANGE, owner ruling 2026-10-18.
    // delivery_unavailable stays unregistered; see RealmException.isDeliveryUnavailable.
    SIGN_IN_IP_RATE_LIMITED("sign_in_ip_rate_limited"),
    METHOD_NOT_ENABLED("method_not_enabled"),
    INVALID_ON_BEHALF_OF_IP("invalid_on_behalf_of_ip"),
    // R7 + R9 (ADR-116 third amendment, ADR-117; issuer spec 0.62.0): unique contact kinds, contact
    // proof, invitation sign-up links. invalid_config_value and identifier_collision already ship
    // and stay unregistered here (see CHANGELOG).
    UNIQUE_KINDS_REQUIRES_PASSWORD("unique_kinds_requires_password"),
    PASSWORD_LOGIN_REQUIRED("password_login_required"),
    UNIQUE_KIND_LOCKOUT("unique_kind_lockout"),
    UNIQUE_KIND_LOCKOUT_CHECK_FAILED("unique_kind_lockout_check_failed"),
    UNIQUE_KIND_DUPLICATES("unique_kind_duplicates"),
    EMAIL_KEYED_SIGNIN_ENABLED("email_keyed_signin_enabled"),
    REQUIRE_VERIFIED_EMAIL_CONFLICT("require_verified_email_conflict"),
    IDP_REQUIRES_IDENTIFYING_EMAIL("idp_requires_identifying_email"),
    IDP_REQUIRES_IDENTIFYING_PHONE("idp_requires_identifying_phone"),
    DOMAIN_SSO_REQUIRES_UNIQUE_EMAIL("domain_sso_requires_unique_email"),
    INVITE_CONTACT_NOT_IDENTIFYING("invite_contact_not_identifying"),
    RECIPIENT_EMAIL_NOT_IDENTIFYING("recipient_email_not_identifying"),
    INVALID_INVITATION_TOKEN("invalid_invitation_token"),
    CONTACT_NOT_FOUND("contact_not_found"),
    CONTACT_ALREADY_VERIFIED("contact_already_verified"),
    CONTACT_CHANGED("contact_changed"),
    RESET_EMAIL_NOT_IDENTIFYING("reset_email_not_identifying"),
    // Workload login replay (SPEC section 3.1/4.0.1, 2026-10-26): 409 on a token-exchange login whose
    // assertion the issuer has already seen. Transient; PlatformTokenManager retries it.
    ASSERTION_REPLAYED("assertion_replayed"),
    // Customer workload links (SPEC 17.6, ADR-057 amendment 2026-12-23).
    // No released server has workload links yet.
    BINDING_REFUSED("binding_refused"),
    BINDING_OWNER_ONLY("binding_owner_only"),
    BINDING_MANAGERS_ONLY("binding_managers_only"),
    SERVICE_ACCOUNT_HAS_LINKS("service_account_has_links"),
    NOT_FOUND("not_found"),
    CONFLICT("conflict"),
    RATE_LIMITED("rate_limited"),
    BAD_REQUEST("bad_request"),
    NETWORK("network"),
    SERVER_ERROR("server_error");

    private final String wire;

    ErrorCode(String wire) {
        this.wire = wire;
    }

    /** Wire form, matches TS / Go SDK. */
    public String wire() {
        return wire;
    }

    /** Look up an ErrorCode by its wire string, or null if unknown. */
    public static ErrorCode fromWire(String s) {
        if (s == null) return null;
        for (ErrorCode c : values()) {
            if (c.wire.equals(s)) return c;
        }
        return null;
    }

    /** Fallback when the server doesn't carry an explicit code. */
    public static ErrorCode fromHttpStatus(int status) {
        if (status == 400) return BAD_REQUEST;
        if (status == 401) return UNAUTHORIZED;
        if (status == 403) return FORBIDDEN;
        if (status == 404) return NOT_FOUND;
        if (status == 409) return CONFLICT;
        if (status == 412) return BAD_REQUEST;
        if (status == 429) return RATE_LIMITED;
        if (status >= 500) return SERVER_ERROR;
        return BAD_REQUEST;
    }
}
