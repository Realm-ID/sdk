import { RealmError, classifyHttpStatus, type ErrorCode } from "./errors.js";
import { unwrapData, parseErrorEnvelope } from "./envelope.js";
import { Observable } from "./observable.js";
import { createDeviceClient, type DeviceClient } from "./device.js";
import {
  verifyStepUp,
  withStepUpRetry,
  unwrapStepUp,
  STEP_UP_MARKER,
  type StepUpDeps,
  type StepUpFetch,
  type StepUpVerifyResponse,
} from "./stepup.js";
import { CeremonyGuard, hasWebauthn, passkeySupport, unsupportedError } from "./webauthn.js";
import { Transport } from "./transport.js";
import {
  buildAuthorizeUrl,
  exchangeCode,
  idTokenNonceMatches,
  isOidcProvider,
  readCallback,
  readCallbackError,
  describeCallbackError,
  OIDC_STORAGE_KEY,
  type PendingOidc,
} from "./oidc.js";
import { signInWithFirebase } from "./firebase-driver.js";
import { directoryFields, openTenant, readDirectoryMark, readDirectoryMarks } from "./directory-marks.js";
import { TokenManager, readOrgSessionMode } from "./token-manager.js";
import { createTabBus, type TabBus } from "./multi-tab.js";
import { resolveExpiresIn } from "./util.js";
import { memoryStorage, type StorageAdapter, type StoredSession } from "./storage.js";
import type {
  AcceptInvitationRequest,
  InvitationInspection,
  AuthEvent,
  AuthState,
  GateRule,
  IdentityProvider,
  LoginMethod,
  LoginRequest,
  LoginResponse,
  MeResponse,
  MfaEnrollPasskeyResult,
  Passkey,
  PasskeyCeremony,
  PasskeySupport,
  ProvidersResponse,
  RealmConfig,
  RequestAdapters,
  ResponseAdapters,
  TenantRef,
  UserSummary,
} from "./types.js";

export interface FetchOptions extends RequestInit {
  /** Per-call tenant override; defaults to the realm's current tenant. */
  tenantId?: string;
  /** Skip auto-attach (useful for explicitly anonymous calls). */
  anonymous?: boolean;
}

export class Realm {
  private transport: Transport;
  private tokens: TokenManager;
  private events = new Observable<AuthEvent>();
  private bus: TabBus;
  private adapters: ResponseAdapters;
  private requestAdapters: RequestAdapters;
  private gates: GateRule[];
  private tenantQueryParam: string;
  private clientTypeQueryParam: string;
  private switchEndpoint: string | null;
  private loginEndpoint: string;
  private state: AuthState = {
    status: "loading",
    user: null,
    tenants: [],
    currentTenantId: null,
  };
  private mfaPending: { challengeId?: string; challengeToken?: string; method?: string } | null = null;
  // Provider credential retained across a `tenants_required` gate so the tenant
  // pick re-submits the SAME token (see resolveTenant) rather than re-running
  // the provider redirect/popup. Single-use: cleared on session issue / anon.
  private pendingProviderLogin: { method: LoginMethod; providerToken: string } | null = null;
  // One WebAuthn ceremony at a time per realm (SPEC §16.7).
  private ceremonies = new CeremonyGuard();
  private stepUpFetch?: StepUpFetch;
  // The issuer's `passkey_reenrol_suggested`, last seen on a login / MFA answer. undefined = not said.
  private reenrolFlag: boolean | undefined;
  /** The session bearer while every organization is refused, so there is no tenant to file it under. */
  private unboundBearer?: string;
  private unboundExpiresAtMs?: number;
  private restorePromise: Promise<void> | null = null;
  private storage: StorageAdapter;
  private tokenless: boolean;

  /**
   * Device approval (SPEC §15.8): inspect / approve / deny / signOut plus `completeStepUp`. Built in the
   * constructor because it needs the transport; every dependency is read lazily.
   */
  readonly device: DeviceClient;

  constructor(cfg: RealmConfig) {
    this.transport = new Transport(cfg);
    const ep = this.transport.endpoints;
    this.device = createDeviceClient({
      paths: { inspect: ep.deviceInspect, approve: ep.deviceApprove, deny: ep.deviceDeny, signOut: ep.deviceSignOut },
      resolve: (p) => this.transport.resolve(p),
      // With a session the call goes through the authenticated wrapper (bearer, refresh-on-401); before
      // one exists it is sent bare, so the BFF answers 401 itself and a step-up adopt can follow.
      fetch: (url, init) =>
        this.tokens.getCurrentTenant() ? this.fetch(url, init) : this.transport.fetchImpl(url, init),
      verify: async (challenge, answer) => {
        const v = await verifyStepUp(this.transport.fetchImpl, this.stepUpDeps(), challenge, answer);
        this.adoptVerified(v);
      },
      stepUp: () => ({ inner: this.transport.fetchImpl, deps: this.stepUpDeps() }),
    });
    if (cfg.stepUpPrompt) this.stepUpFetch = withStepUpRetry(unwrapStepUp(this.transport.fetchImpl), this.stepUpDeps(cfg.stepUpPrompt));
    this.adapters = cfg.adapters ?? {};
    this.requestAdapters = cfg.requestAdapters ?? {};
    this.gates = cfg.gates ?? [];
    this.tenantQueryParam = cfg.tenantQueryParam ?? "tenant_id";
    this.clientTypeQueryParam = cfg.clientTypeQueryParam ?? "client_type";
    this.switchEndpoint = this.transport.endpoints.switchTenant;
    this.loginEndpoint = this.transport.endpoints.login;
    this.storage = cfg.storage ?? memoryStorage();
    this.tokenless = cfg.refresh?.tokenless ?? false;

    const skew = cfg.refreshSkewMs ?? 60_000;
    const channel = cfg.channelName ?? `realmid:${this.transport.baseUrl}`;
    this.bus = createTabBus(channel);
    this.tokens = new TokenManager(this.transport, {
      refreshSkewMs: skew,
      onRefreshed: () => {
        // The manager already broadcast the result (tenant, token, expiry).
        this.events.emit({ type: "token_refreshed" });
      },
      onLost: (reason) => {
        this.handleSessionLost(reason as "expired" | "replaced" | "revoked");
      },
      adapters: this.adapters,
      requestAdapters: this.requestAdapters,
      gates: this.gates,
      refresh: cfg.refresh ?? {},
      bus: this.bus,
      channelName: channel,
    });

    this.bus.subscribe((msg) => this.onTabMessage(msg));

    if (cfg.autoRestore !== false) {
      const stored = this.readStoredSession();
      if (stored) {
        // Paint authenticated state synchronously, then revalidate /me in
        // the background. If /me 401s the session is stale — drop to anon.
        this.adoptStored(stored);
        this.restorePromise = this.restore().catch(() => {
          /* restore handles 401 → anonymous + clears storage internally */
        });
      } else {
        this.restorePromise = this.restore().catch(() => {
          /* restore swallows — initial /me 401 is normal anonymous state */
        });
      }
    } else {
      this.setState({ ...this.state, status: "anonymous" });
    }
  }

  /** The step-up wiring shared by `device`, the passkey step-up answer and `config.stepUpPrompt`. */
  private stepUpDeps(prompt?: StepUpDeps["prompt"]): StepUpDeps {
    const t = this.transport;
    return {
      baseUrl: () => t.baseUrl,
      currentBearer: () => this.tokens.peek() ?? undefined,
      adopt: (v) => this.adoptVerified(v),
      prompt,
      verifyPath: t.endpoints.mfaVerify,
      passkeyOptionsPath: t.endpoints.mfaPasskeyOptions,
      ceremonies: this.ceremonies,
    };
  }

  /** Install the session a step-up verify minted. */
  private adoptVerified(v: StepUpVerifyResponse): void {
    // MFA proof is per (session, tenant) (ADR-059): keep the tenant already acting.
    const tenants: TenantRef[] | undefined = v.tenants?.map((x) => ({
      id: x.id,
      role: x.role ?? "",
      displayName: x.display_name,
      ...directoryFields(x as unknown as Record<string, unknown>),
    }));
    const tenantId = openTenant(tenants ?? [], this.tokens.getCurrentTenant());
    if (!v.user || (!tenantId && !tenants?.length)) throw new RealmError("mfa_failed", "step-up verify returned no session context");
    const user = { id: v.user.id, email: v.user.email, displayName: v.user.display_name };
    if (!tenantId) {
      // Every organization refused: the code was right, and none is current.
      const expiresIn = resolveExpiresIn(typeof v.expires_in === "number" ? v.expires_in : undefined, v.expires_at);
      this.tokens.clear();
      this.unboundBearer = v.session_token!;
      this.unboundExpiresAtMs = expiresIn === undefined ? undefined : Date.now() + expiresIn * 1000;
      this.setState({ status: "authenticated", user, tenants: tenants!, currentTenantId: null });
      // As at sign-in: without an expiry nothing is written, and the older session must not stay.
      this.storage.clear();
      this.persistSession();
      this.events.emit({ type: "ready", user, tenants: tenants!, currentTenantId: null });
      return;
    }
    this.adopt({
      accessToken: v.session_token!,
      expiresIn: typeof v.expires_in === "number" ? v.expires_in : undefined,
      expiresAt: v.expires_at,
      tenantId,
      user,
      tenants: tenants && tenants.length > 0 ? tenants : this.state.tenants,
    });
  }

  private readStoredSession(): StoredSession | null {
    const s = this.storage.read();
    if (!s) return null;
    // Tokenless (BFF) rotation: the stored `accessToken` is the DURABLE opaque
    // session bearer — rotated server-side, the client keeps the same value —
    // and `expiresAt` is only the short-lived access-JWT hint (~15m). It must
    // NOT gate session survival. Discarding the snapshot here dropped the
    // bearer, so the next reload's /me went out unauthenticated → the BFF
    // 401'd `session_missing` → sign-out on any reload >15m after the last
    // mint (RCA 2026-07-01). Keep it; restore()'s authenticated /me is the
    // authority and clears storage on a real 401.
    if (this.tokenless) return s;
    const nowSec = Math.floor(Date.now() / 1000);
    // Classic (self-expiring bearer): a past-expiry token is genuinely dead —
    // 5s skew so the SDK doesn't paint state we're about to throw away.
    if (s.expiresAt <= nowSec + 5) {
      this.storage.clear();
      return null;
    }
    return s;
  }

  private adoptStored(s: StoredSession): void {
    if (!s.user) return;
    const tenants = s.tenants ?? [];
    const tenantId = s.tenantId ? openTenant(tenants, s.tenantId) : null;
    if (!tenantId) {
      if (tenants.length === 0 || !tenants.every((t) => t.directorySignInRequired)) return;
      // Every organization refused (SPEC §18.4): signed in, none current.
      this.unboundBearer = s.accessToken;
      this.unboundExpiresAtMs = s.expiresAt * 1000;
      this.setState({ status: "authenticated", user: s.user, tenants, currentTenantId: null });
      return;
    }
    try {
      this.adopt({
        accessToken: s.accessToken,
        expiresAt: s.expiresAt,
        tenantId,
        user: s.user,
        tenants: s.tenants,
      });
    } catch {
      this.storage.clear();
    }
  }

  private persistSession(): void {
    const tid = this.tokens.getCurrentTenant();
    if (this.state.status !== "authenticated" || !this.state.user) return;
    // With every organization refused the session is stored with no current one (SPEC §18.4).
    const { tenants } = this.state;
    if (!tid && !(tenants.length > 0 && tenants.every((t) => t.directorySignInRequired))) return;
    const accessToken = (tid ? this.tokens.peek(tid) : this.unboundBearer) ?? "";
    const expiresAtMs = tid ? this.tokens.peekExpiresAt(tid) : this.unboundExpiresAtMs;
    if (expiresAtMs === undefined) return;
    const expiresAt = Math.floor(expiresAtMs / 1000);
    this.storage.write({
      accessToken,
      expiresAt,
      ...(tid ? { tenantId: tid } : {}),
      user: this.state.user,
      tenants: this.state.tenants,
    });
  }

  /* -------------------------------------------------- state + events */

  getState(): AuthState {
    return this.state;
  }

  onAuthChange(listener: (ev: AuthEvent) => void): () => void {
    return this.events.subscribe(listener);
  }

  /** Resolves once the initial restore probe has settled. */
  ready(): Promise<void> {
    return this.restorePromise ?? Promise.resolve();
  }

  /* -------------------------------------------------- discovery */

  async providers(opts: { tenantId?: string; clientType?: string } = {}): Promise<ProvidersResponse> {
    const qs = new URLSearchParams();
    if (opts.tenantId) qs.set(this.tenantQueryParam, opts.tenantId);
    if (opts.clientType) qs.set(this.clientTypeQueryParam, opts.clientType);
    const path = this.transport.endpoints.providers + (qs.size ? `?${qs}` : "");
    const res = await this.transport.request<unknown>("GET", path, { gates: this.gates });
    const adapted = this.adapters.providers
      ? this.adapters.providers(res.body, { status: res.status, headers: res.headers })
      : (res.body as ProvidersResponse);
    return adapted;
  }

  /* -------------------------------------------------- sign-in (provider-driven) */

  /**
   * Sign in with an identity provider configured in RI. The SDK fetches the
   * provider's public config from `realm.providers()` — so the app needs NO
   * provider config of its own, only the BFF base URL.
   *
   *  - `microsoft` / `google` (plain OIDC): redirects to the IdP with a PKCE
   *    challenge; this call does not return (the page navigates away). On the
   *    way back, call `completeSignIn()` to finish.
   *  - `firebase`: opens a popup via the lazily-loaded Firebase SDK (init'd
   *    from RI's served config) and resolves with the LoginResponse.
   */
  async signIn(
    type: string,
    opts: { tenantId?: string; redirectUri?: string } = {},
  ): Promise<LoginResponse | void> {
    const provider = await this.resolveProvider(type, opts.tenantId);

    if (type === "firebase") {
      // The Firebase project id is the row's client_id; the rest of the
      // public web config (apiKey/authDomain/appId) rides in `config`.
      const fbConfig = { projectId: provider.clientId, ...(provider.config ?? {}) };
      const idToken = await signInWithFirebase(fbConfig);
      return this.login({
        method: "firebase" as LoginRequest["method"],
        providerToken: idToken,
        tenantId: opts.tenantId,
      });
    }

    if (!isOidcProvider(type)) {
      throw new RealmError("unsupported_provider", `sign-in for "${type}" is not supported`);
    }
    const clientId = provider.clientId;
    if (!clientId) {
      throw new RealmError("provider_not_configured", `no client_id configured for ${type}`);
    }
    const store = this.requireOidcStore();
    const redirectUri = opts.redirectUri ?? defaultRedirectUri();
    const { url, pending } = await buildAuthorizeUrl({ type, clientId, redirectUri, tenantId: opts.tenantId });
    store.setItem(OIDC_STORAGE_KEY, JSON.stringify(pending));
    window.location.assign(url); // navigates away
  }

  /**
   * Complete an OIDC redirect sign-in. Call once on app load: if the URL is a
   * provider callback (`?code&state`), exchanges the code for an id_token and
   * logs in, returning the LoginResponse; otherwise returns null. Cleans the
   * OIDC params from the URL on success.
   *
   * An error return (`?error=…` — the user declined, the app is misconfigured,
   * the provider is down) THROWS a `RealmError` with code
   * `oidc_provider_error`, whose `message` is a user-facing sentence and whose
   * `body` carries the raw `{ error, error_description }`. It used to return
   * `null`, which is the same value as "this is not a callback", so an app
   * could not tell a refused sign-in from an ordinary page load without
   * re-parsing the query string itself — and every one of them did.
   */
  async completeSignIn(): Promise<LoginResponse | null> {
    const store = this.oidcStore();
    if (typeof window === "undefined") return null;

    // BEFORE the readCallback short-circuit: an error return carries no
    // `code`, so readCallback answers null and the refusal would be
    // indistinguishable from a normal load.
    const failed = readCallbackError(window.location.search);
    if (failed) {
      // Clear the pending PKCE record even if the app never retries — it is
      // single-use and a stale one turns the NEXT sign-in into a state
      // mismatch. Best-effort: a missing store is not a reason to swallow the
      // refusal.
      try { store?.removeItem(OIDC_STORAGE_KEY); } catch { /* storage disabled */ }
      stripOidcParams();
      throw new RealmError("oidc_provider_error", describeCallbackError(failed), 0, {
        error: failed.error,
        error_description: failed.errorDescription,
      });
    }

    if (!store) return null;
    const cb = readCallback(window.location.search);
    if (!cb) return null;
    const raw = store.getItem(OIDC_STORAGE_KEY);
    if (!raw) return null;
    let pending: PendingOidc;
    try {
      pending = JSON.parse(raw) as PendingOidc;
    } catch {
      store.removeItem(OIDC_STORAGE_KEY);
      return null;
    }
    store.removeItem(OIDC_STORAGE_KEY);
    if (pending.state !== cb.state) {
      throw new RealmError("oidc_state_mismatch", "OIDC state did not match");
    }
    const idToken = await exchangeCode({
      type: pending.type,
      code: cb.code,
      verifier: pending.verifier,
      clientId: pending.clientId,
      redirectUri: pending.redirectUri,
      fetchImpl: this.transport.fetchImpl,
    });
    if (!idTokenNonceMatches(idToken, pending.nonce)) {
      stripOidcParams();
      throw new RealmError("oidc_state_mismatch", "OIDC nonce did not match");
    }
    stripOidcParams();
    return this.login({
      method: pending.type as LoginRequest["method"],
      providerToken: idToken,
      tenantId: pending.tenantId,
    });
  }

  private async resolveProvider(type: string, tenantId?: string): Promise<IdentityProvider> {
    const resp = await this.providers({ tenantId, clientType: "web" });
    const row = resp.providers.find((p) => p.provider === type || (p as { type?: string }).type === type);
    if (!row) {
      throw new RealmError("provider_not_configured", `no ${type} provider configured for this realm`);
    }
    return row;
  }

  private oidcStore(): Storage | null {
    try {
      return typeof window !== "undefined" ? window.sessionStorage : null;
    } catch {
      return null;
    }
  }

  private requireOidcStore(): Storage {
    const s = this.oidcStore();
    if (!s) throw new RealmError("no_browser", "signIn() requires a browser environment");
    return s;
  }

  /* -------------------------------------------------- session */

  async restore(): Promise<void> {
    try {
      const res = await this.transport.request<unknown>("GET", this.transport.endpoints.me, {
        // Attach the current session bearer so the revalidation is
        // authenticated. The BFF's /me requires it (loadSession → 401
        // `session_missing` when the Authorization bearer is absent), and the
        // refresh path already attaches it. Omitting it here sent a bearerless
        // /me that always 401'd, dropping the just-adopted session to anonymous
        // and racing the app's own authed /me → the reload sign-out
        // (RCA 2026-07-01). undefined when there's no session (initial probe).
        accessToken: this.tokens.peek() ?? this.unboundBearer,
        gates: this.gates,
      });
      const adapted = this.adapters.me
        ? this.adapters.me(res.body, { status: res.status, headers: res.headers })
        : (res.body as MeResponse);
      // A 200 that names no user (an HTML page, `{}`, an error body) is not a session.
      if (!namesUser(adapted?.user)) throw new Error("GET /me answered without a user");
      this.applyMe({ ...adapted, tenants: (adapted.tenants ?? []).map(readDirectoryMark) });
    } catch (err) {
      if (err instanceof RealmError) {
        // ADR-107 D11: `token_stale` is a 401 that must NOT tear the session
        // down. The user stays signed in and refreshes into a token that
        // describes their new authority — and on a PROMOTION, signing them out
        // here would end the session on a grant that just widened their access.
        // It is listed before the blanket `status === 401` because that blanket
        // is exactly what would swallow it.
        if (err.code === "token_stale") {
          return;
        }
        if (err.status === 401 || err.code === "unauthorized" || err.code === "session_expired" || err.code === "session_replaced" || err.code === "session_revoked") {
          this.tokens.clear();
          this.setAnonymous();
          this.storage.clear();
          this.events.emit({ type: "ready", user: null, tenants: [], currentTenantId: null });
          return;
        }
        if (err.code === "network_error" || err.code === "server_error") {
          this.setState({
            status: "error",
            user: null,
            tenants: [],
            currentTenantId: null,
            errorReason: err.code,
          });
          this.events.emit({ type: "error", reason: err.code });
          throw err;
        }
      }
      this.setAnonymous();
      this.events.emit({ type: "ready", user: null, tenants: [], currentTenantId: null });
    }
  }

  async login(req: LoginRequest): Promise<LoginResponse> {
    const wireBody = this.requestAdapters.login ? this.requestAdapters.login(req) : req;
    return this.loginVia(this.loginEndpoint, wireBody, req);
  }

  /**
   * ADR-117 D6: is this emailed sign-up link still usable, and for which org? Anonymous (no cookie,
   * the token rides the body, never the URL). Writes and consumes nothing.
   */
  async inspectInvitation(token: string): Promise<InvitationInspection> {
    const res = await this.transport.request<unknown>("POST", "/auth/invitations/inspect", {
      body: { token },
      credentials: "omit",
      applyCsrf: false,
    });
    const b = unwrapData<{ tenant_id?: string; tenant_display_name?: string; expires_at?: string }>(res.body);
    return {
      tenantId: b?.tenant_id ?? "",
      tenantDisplayName: b?.tenant_display_name ?? "",
      expiresAt: b?.expires_at ?? "",
    };
  }

  /**
   * ADR-117 D6: choose a username and password for an invited membership and sign in. Everything
   * after the request is `login`'s tail: the session, the tenant picker, and an MFA challenge
   * (412 `mfa_required`, left pending for `mfa.verify`). A taken username is `409 conflict` with
   * `details.server_code: "identifier_collision"`.
   */
  async acceptInvitation(req: AcceptInvitationRequest): Promise<LoginResponse> {
    const wire = { token: req.token, username: req.username, password: req.password };
    return this.loginVia("/auth/invitations/accept", wire, { method: "password" });
  }

  private async loginVia(endpoint: string, wireBody: unknown, req: LoginRequest, keepServerCode = false): Promise<LoginResponse> {
    try {
      const res = await this.transport.request<unknown>("POST", endpoint, {
        body: wireBody,
        gates: this.gates,
        keepServerCode,
      });
      const body = this.adaptLogin(res.body, res.status, res.headers);
      return this.handleLoginResponse(body);
    } catch (thrown) {
      // A 412 `mfa_required` with no gate rule configured is still a pending challenge on the login
      // tail: a passkey sign-in that reaches it must be answerable by `mfa.verifyPasskey`.
      const err = thrown instanceof RealmError ? unconfiguredMfaGate(thrown) : thrown;
      // Gate-thrown errors (412 MFA, 412 session_limit, etc.) bypass
      // handleLoginResponse — but callers will want the same internal
      // state hooks (mfaPending, state.pendingTenants) so the follow-up
      // verify / pick-tenant calls work uniformly.
      if (err instanceof RealmError) {
        if (err.code === "mfa_required" || err.code === "mfa_registration_required") {
          const b = (err.body ?? {}) as { challengeToken?: string; challengeId?: string; method?: string };
          this.mfaPending = {
            challengeId: b.challengeId,
            challengeToken: b.challengeToken,
            method: b.method ?? "totp",
          };
        } else if (err.code === "tenants_required") {
          const b = (err.body ?? {}) as { tenants?: TenantRef[]; raw?: unknown };
          const tenants = b.tenants ?? extractTenants(b.raw);
          if (tenants && tenants.length > 0) {
            this.setState({ ...this.state, pendingTenants: tenants });
          }
          // Retain the provider token so resolveTenant() can re-submit it with
          // the chosen tenant — no second provider redirect. Only for
          // provider-driven logins (a tenant-pin re-call carries no token).
          if (req.providerToken) {
            this.pendingProviderLogin = { method: req.method, providerToken: req.providerToken };
          }
        }
      }
      throw err;
    }
  }

  /**
   * Complete a `tenants_required` gate raised by a provider-driven login
   * (`signIn` / `completeSignIn` / `login`) by re-submitting the SAME provider
   * token with the chosen tenant. This avoids a second provider redirect/popup
   * — the redirect flows (microsoft/google OIDC) do not otherwise retain the
   * exchanged id_token, so without this the app would re-run the whole IdP
   * round-trip just to attach a tenant. Throws `no_pending_login` if there is
   * no retained provider login (e.g. the gate came from a non-provider flow, or
   * the token was already consumed / a session was issued).
   */
  async resolveTenant(tenantId: string): Promise<LoginResponse> {
    const pending = this.pendingProviderLogin;
    if (!pending) {
      throw new RealmError(
        "no_pending_login",
        "no pending provider login to resolve; sign in again",
      );
    }
    return this.login({ method: pending.method, providerToken: pending.providerToken, tenantId });
  }

  /**
   * Ends this session. `{ all: true }` logs the user out EVERYWHERE (every
   * session of the identity; SPEC §4.4) — sent as `all: true` to the BFF, which
   * relays it to the issuer. Plain `logout()` still sends `{}`.
   */
  async logout(opts?: { all?: boolean }): Promise<void> {
    try {
      await this.transport.request("POST", this.transport.endpoints.logout, {
        body: opts?.all ? { all: true } : {},
        // BFF-SPEC v0.63.0: the BFF's fallback for an issuer older than Issuer A.
        accessToken: this.tokens.peek() || this.unboundBearer,
        gates: this.gates,
      });
    } catch (err) {
      if (!(err instanceof RealmError) || (err.status !== 401 && err.status !== 404)) throw err;
    }
    this.tokens.clear();
    this.setAnonymous();
    this.storage.clear();
    this.events.emit({ type: "logout", reason: "user" });
    this.bus.post({ type: "logout", reason: "user" });
  }

  async switchTenant(tenantId: string): Promise<void> {
    if (!this.state.tenants.find((t) => t.id === tenantId)) {
      throw new RealmError("tenant_not_found", `tenant ${tenantId} not in current session`);
    }

    if (this.switchEndpoint) {
      const marked = this.state.tenants.find((t) => t.id === tenantId && t.directorySignInRequired);
      if (marked) throw directoryRefusal(marked);
      const wireBody = this.requestAdapters.switchTenant
        ? this.requestAdapters.switchTenant({ tenantId })
        : { tenantId };
      const res = await this.transport.request<unknown>("POST", this.switchEndpoint, {
        body: wireBody,
        // Authenticated call: attach the current bearer so a BFF that re-pins
        // server-side can load the session. Without this the request is
        // anonymous and the BFF rejects it (missing session bearer).
        accessToken: this.tokens.peek() ?? this.unboundBearer,
        gates: this.gates,
      });
      const adapted = this.adapters.token
        ? this.adapters.token(res.body, {
            status: res.status,
            headers: res.headers,
            currentAccessToken: this.tokens.peek() ?? undefined,
          })
        : (res.body as { accessToken?: string; expiresIn?: number; expiresAt?: string | number });
      const expiresIn = resolveExpiresIn(adapted.expiresIn, adapted.expiresAt);
      if (expiresIn === undefined) {
        throw new RealmError("server_error", "switch-tenant response missing expiry");
      }
      const accessToken = adapted.accessToken ?? this.tokens.peek() ?? "";
      this.tokens.set(tenantId, accessToken, expiresIn);
      this.tokens.setCurrentTenant(tenantId);
    } else {
      // Fallback: call /login again with tenantId. Used by BFFs that collapse
      // tenant pinning into the login round-trip.
      const canonical: LoginRequest = { method: "tenant-pin" as LoginRequest["method"], tenantId };
      const wireBody = this.requestAdapters.login ? this.requestAdapters.login(canonical) : canonical;
      const res = await this.transport.request<unknown>("POST", this.loginEndpoint, {
        body: wireBody,
        gates: this.gates,
      });
      const body = this.adaptLogin(res.body, res.status, res.headers);
      const refused = body.tenants?.find((t) => t.id === tenantId && t.directorySignInRequired);
      if (refused) {
        throw directoryRefusal(refused);
      }
      // We expect tokens this time; treat as authenticated.
      this.handleLoginResponse(body);
    }

    this.setState({ ...this.state, currentTenantId: tenantId });
    this.persistSession();
    this.events.emit({ type: "tenant_switched", currentTenantId: tenantId });
    this.bus.post({ type: "tenant_switched", tenantId });
  }

  /* -------------------------------------------------- mfa */

  readonly mfa = {
    pending: () => this.mfaPending,
    challenge: async (req: { method: string; destination?: string }): Promise<{ challengeId: string }> => {
      const wireBody = this.requestAdapters.mfaChallenge ? this.requestAdapters.mfaChallenge(req) : req;
      const { body } = await this.transport.request<{ challengeId: string }>(
        "POST",
        this.transport.endpoints.mfaChallenge,
        { body: wireBody, gates: this.gates },
      );
      this.mfaPending = { challengeId: body.challengeId, method: req.method };
      return body;
    },
    verify: async (code: string, opts: { method?: string } = {}): Promise<LoginResponse> => {
      if (!this.mfaPending) throw new RealmError("mfa_failed", "no challenge pending");
      const canonical = {
        challengeId: this.mfaPending.challengeId,
        challengeToken: this.mfaPending.challengeToken,
        code,
        method: opts.method ?? this.mfaPending.method,
      };
      const wireBody = this.requestAdapters.mfaVerify ? this.requestAdapters.mfaVerify(canonical) : canonical;
      const res = await this.transport.request<unknown>("POST", this.transport.endpoints.mfaVerify, {
        body: wireBody,
        gates: this.gates,
      });
      const adapted = this.adaptLogin(res.body, res.status, res.headers);
      this.mfaPending = null;
      return this.handleLoginResponse(adapted);
    },
    /**
     * Completes the pending challenge with a single-use recovery code (SPEC §4.3b).
     * Handled like `verify`; `reenrollRequired` is the backend's `reenroll_required`
     * (true on a successful redeem unless the backend says otherwise). A failed
     * attempt leaves the challenge pending.
     */
    recover: async (code: string): Promise<LoginResponse & { reenrollRequired: boolean }> => {
      if (!this.mfaPending) throw new RealmError("mfa_failed", "no challenge pending");
      const canonical = { challengeToken: this.mfaPending.challengeToken, code };
      const wireBody = this.requestAdapters.mfaRecovery ? this.requestAdapters.mfaRecovery(canonical) : canonical;
      const res = await this.transport.request<unknown>("POST", this.transport.endpoints.mfaRecovery, {
        body: wireBody,
        gates: this.gates,
      });
      const raw = (res.body ?? {}) as { reenroll_required?: unknown };
      const reenrollRequired = raw.reenroll_required !== false;
      const adapted = this.adaptLogin(res.body, res.status, res.headers);
      this.mfaPending = null;
      const out = await this.handleLoginResponse(adapted);
      return { ...out, reenrollRequired };
    },
    /**
     * Answer the pending challenge with a passkey (SPEC §16.7): options with the pending token, the
     * browser ceremony, then `mfaVerify {challengeToken, method: "passkey", ceremonyId, credential}`.
     * A failure leaves the challenge pending, exactly as `verify` does.
     */
    verifyPasskey: async (): Promise<LoginResponse> => {
      this.requireWebauthn();
      const pending = this.mfaPending;
      if (!pending?.challengeToken) throw new RealmError("mfa_failed", "no challenge pending");
      const cer = await this.ceremonyOptions("mfaPasskeyOptions", { challengeToken: pending.challengeToken });
      const credential = await this.ceremonies.get(cer.publicKey);
      const canonical = {
        challengeId: pending.challengeId,
        challengeToken: pending.challengeToken,
        method: "passkey",
        ceremonyId: cer.ceremonyId,
        credential,
      };
      const wireBody = this.requestAdapters.mfaVerify ? this.requestAdapters.mfaVerify(canonical) : canonical;
      const res = await this.transport.request<unknown>("POST", this.transport.endpoints.mfaVerify, {
        body: wireBody,
        gates: this.gates,
        keepServerCode: true,
      });
      const adapted = this.adaptLogin(res.body, res.status, res.headers);
      this.mfaPending = null;
      return this.handleLoginResponse(adapted);
    },
    /**
     * First-login enforced enrolment with a passkey (SPEC §16.7). `sessionToken` is the pending-MFA
     * bearer. Registers the passkey AND confirms MFA in one verify call; it does NOT write the session,
     * the caller adopts the answer as it adopts the TOTP enrol verify.
     */
    enrollPasskey: async (o: {
      sessionToken: string;
      tenantId: string;
      emailRecoveryCodes?: boolean;
    }): Promise<MfaEnrollPasskeyResult> => {
      this.requireWebauthn();
      // Owner ruling Q-W3c-1: the issuer requires tenant_id on the enrol begin and never guesses the
      // membership, so refuse here rather than send a request it must reject.
      if (!o.tenantId) throw new RealmError("bad_request", "mfa.enrollPasskey requires tenantId");
      const cer = await this.ceremonyOptions("mfaEnrollPasskeyOptions", { tenantId: o.tenantId }, o.sessionToken);
      // The verify cannot succeed without the enrol-scoped token: refuse BEFORE a passkey is created on
      // the person's device that could never be confirmed.
      if (!cer.challengeToken) {
        throw new RealmError("server_error", "passkey enrol options answer carried no challenge token", 0);
      }
      const credential = await this.ceremonies.create(cer.publicKey);
      const canonical = {
        challengeToken: cer.challengeToken,
        method: "passkey",
        ceremonyId: cer.ceremonyId,
        credential,
        ...(o.emailRecoveryCodes !== undefined ? { emailRecoveryCodes: o.emailRecoveryCodes } : {}),
      };
      const wireBody = this.requestAdapters.mfaVerify ? this.requestAdapters.mfaVerify(canonical) : canonical;
      const res = await this.transport.request<unknown>("POST", this.transport.endpoints.mfaVerify, {
        body: wireBody,
        gates: this.gates,
        keepServerCode: true,
        accessToken: o.sessionToken,
      });
      const raw = (res.body ?? {}) as Record<string, unknown>;
      const adapted: LoginResponse = this.adapters.login
        ? this.adapters.login(res.body, { status: res.status, headers: res.headers })
        : (raw as LoginResponse);
      const codes = raw.recoveryCodes ?? raw.recovery_codes;
      const emailed = raw.recoveryCodesEmailed ?? raw.recovery_codes_emailed;
      return {
        ...adapted,
        ...(Array.isArray(codes) ? { recoveryCodes: codes as string[] } : {}),
        ...(typeof emailed === "boolean" ? { recoveryCodesEmailed: emailed } : {}),
      };
    },
  };

  /* -------------------------------------------------- passkeys */

  readonly passkeys = {
    support: (): Promise<PasskeySupport> => passkeySupport(),
    /** options -> `create` -> finish. Needs a session; the host step-up wrapper answers a 412. */
    register: async (o: { name?: string; emailRecoveryCodes?: boolean } = {}): Promise<Passkey> => {
      this.requireWebauthn();
      const ep = this.transport.endpoints;
      const opt = await this.authedJson("POST", ep.passkeyRegisterOptions, {});
      const cer = normalizeCeremony(
        this.adapters.passkeyRegisterOptions ? this.adapters.passkeyRegisterOptions(opt.body, opt) : opt.body,
        opt.status,
      );
      const credential = await this.ceremonies.create(cer.publicKey);
      const canonical = {
        ceremonyId: cer.ceremonyId,
        credential,
        name: o.name,
        ...(o.emailRecoveryCodes !== undefined ? { emailRecoveryCodes: o.emailRecoveryCodes } : {}),
      };
      const wire = this.requestAdapters.passkeyRegisterFinish
        ? this.requestAdapters.passkeyRegisterFinish(canonical)
        : canonical;
      // The finish consumes the single-use ceremony, so a replay after a step-up 412 can only fail
      // `passkey_ceremony_invalid`: no wrapper answers it, the 412 surfaces and the person restarts.
      const fin = await this.authedJson("POST", ep.passkeyRegisterFinish, wire, "caller");
      this.reenrolFlag = undefined;
      return (this.adapters.passkeyRegisterFinish ? this.adapters.passkeyRegisterFinish(fin.body, fin) : fin.body) as Passkey;
    },
    list: async (): Promise<Passkey[]> => {
      const res = await this.authedJson("GET", this.transport.endpoints.passkeyList);
      const out = this.adapters.passkeyList ? this.adapters.passkeyList(res.body, res) : res.body;
      const list = Array.isArray(out) ? out : (out as { passkeys?: Passkey[] } | undefined)?.passkeys;
      return Array.isArray(list) ? list : [];
    },
    rename: async (id: string, name: string): Promise<Passkey> => {
      const res = await this.authedJson("PATCH", this.passkeyItemPath(id), { name });
      return (this.adapters.passkeyItem ? this.adapters.passkeyItem(res.body, res) : res.body) as Passkey;
    },
    remove: async (id: string): Promise<void> => {
      await this.authedJson("DELETE", this.passkeyItemPath(id));
      this.reenrolFlag = undefined;
    },
    /** options -> `get` -> the login tail with `{method: "passkey", ceremonyId, credential}`. */
    signIn: async (
      o: { mediation?: "optional" | "conditional"; signal?: AbortSignal; tenantId?: string } = {},
    ): Promise<LoginResponse> => {
      this.requireWebauthn();
      const cer = await this.ceremonyOptions("passkeyLoginOptions", { tenantId: o.tenantId }, undefined, o.signal);
      const credential = await this.ceremonies.get(cer.publicKey, { mediation: o.mediation, signal: o.signal });
      return this.finishPasskeyLogin(cer.ceremonyId, credential, o.tenantId);
    },
    /**
     * A conditional `get` for the browser's autofill UI. Restarted before the ceremony's `expiresAt`;
     * `passkey_cancelled` and `passkey_aborted` are never passed to `onError`. A modal sign-in aborts it,
     * and it is then over: call `autofill` again to resume.
     */
    autofill: (h: { onSignedIn(r: LoginResponse): void; onError?(e: RealmError): void }): { stop(): void } => {
      let stopped = false;
      let current: AbortController | null = null;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const report = (e: unknown) => {
        const err = e instanceof RealmError ? e : new RealmError("passkey_failed", (e as Error)?.message ?? "passkey failed");
        if (err.code === "passkey_cancelled" || err.code === "passkey_aborted") return;
        h.onError?.(err);
      };
      const run = async (): Promise<void> => {
        while (!stopped) {
          const ctl = (current = new AbortController());
          let restarted = false;
          let cer: PasskeyCeremony;
          let credential: unknown;
          try {
            const s = await passkeySupport();
            if (!s.webauthn || !s.conditional) throw unsupportedError();
            cer = await this.ceremonyOptions("passkeyLoginOptions", {}, undefined, ctl.signal);
            const exp = cer.expiresAt ? Date.parse(cer.expiresAt) : NaN;
            if (Number.isFinite(exp)) {
              const ms = Math.min(Math.max(exp - Date.now() - 5_000, 1_000), 2 ** 31 - 1);
              timer = setTimeout(() => { restarted = true; ctl.abort(); }, ms);
              (timer as { unref?: () => void }).unref?.();
            }
            credential = await this.ceremonies.get(cer.publicKey, { mediation: "conditional", signal: ctl.signal });
          } catch (e) {
            clearTimeout(timer);
            if (stopped) return;
            if (restarted) continue;
            report(e);
            return;
          }
          clearTimeout(timer);
          if (stopped) return;
          try {
            h.onSignedIn(await this.finishPasskeyLogin(cer.ceremonyId, credential));
          } catch (e) {
            report(e);
          }
          return;
        }
      };
      void run();
      return {
        stop: () => {
          stopped = true;
          clearTimeout(timer);
          current?.abort();
        },
      };
    },
    /**
     * The issuer's `passkey_reenrol_suggested` from the last login / MFA answer; against an issuer that
     * does not send it, `list()` decides (an orphaned entry and no active one). Never reads a missing
     * flag as `false`.
     */
    reenrolSuggested: async (): Promise<boolean> => {
      if (this.reenrolFlag !== undefined) return this.reenrolFlag;
      const l = await this.passkeys.list();
      return l.some((p) => p.state === "orphaned") && !l.some((p) => p.state === "active");
    },
  };

  /** Refuse locally, before any network call, when this browser cannot run a ceremony (SPEC §16.14). */
  private requireWebauthn(): void {
    if (!hasWebauthn()) throw unsupportedError();
  }

  private passkeyItemPath(id: string): string {
    return `${this.transport.endpoints.passkeyItem.replace(/\/+$/, "")}/${encodeURIComponent(id)}`;
  }

  /** A begin call that carries no session of its own (login, MFA) or the pending-MFA bearer (enrol). */
  private async ceremonyOptions(
    key: "passkeyLoginOptions" | "mfaPasskeyOptions" | "mfaEnrollPasskeyOptions",
    canonical: { tenantId?: string; challengeToken?: string },
    accessToken?: string,
    signal?: AbortSignal,
  ): Promise<PasskeyCeremony> {
    const ra = this.requestAdapters[key] as ((c: typeof canonical) => unknown) | undefined;
    const res = await this.transport.request<unknown>("POST", this.transport.endpoints[key], {
      body: ra ? ra(canonical) : canonical,
      gates: this.gates,
      keepServerCode: true,
      accessToken,
      signal,
    });
    const ad = this.adapters[key];
    return normalizeCeremony(ad ? ad(res.body, { status: res.status, headers: res.headers }) : res.body, res.status);
  }

  private finishPasskeyLogin(ceremonyId: string, credential: unknown, tenantId?: string): Promise<LoginResponse> {
    const req: LoginRequest = { method: "passkey", ceremonyId, credential, ...(tenantId ? { tenantId } : {}) };
    return this.loginVia(this.loginEndpoint, this.requestAdapters.login ? this.requestAdapters.login(req) : req, req, true);
  }

  /** A session-bearing JSON call through `this.fetch`: bearer, refresh-on-401 and the step-up wrapper. */
  private async authedJson(
    method: string,
    path: string,
    body?: unknown,
    /** `"caller"`: no step-up wrapper may answer a 412 for this call; it surfaces as the thrown error. */
    stepUp?: "caller",
  ): Promise<{ body: unknown; status: number; headers: Headers }> {
    const init: FetchOptions & Record<string, unknown> = {
      ...(stepUp ? { [STEP_UP_MARKER]: stepUp } : {}),
      method,
      headers: body !== undefined ? { "Content-Type": "application/json", Accept: "application/json" } : { Accept: "application/json" },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: "include",
      // As `device` does: with no session the call goes out bare and the BFF answers 401 itself.
      anonymous: !this.tokens.getCurrentTenant(),
    };
    let res: Response;
    try {
      res = await this.fetch(this.transport.resolve(path), init);
    } catch (e) {
      if (typeof (e as { code?: unknown } | null)?.code === "string") throw e;
      throw new RealmError("network_error", (e as Error)?.message ?? "fetch failed");
    }
    const text = await res.text();
    let parsed: unknown;
    if (text) {
      try { parsed = JSON.parse(text); } catch { parsed = text; }
    }
    if (!res.ok) {
      const env = parseErrorEnvelope(parsed, res.status);
      const code = (env.code ?? classifyHttpStatus(res.status, parsed)) as ErrorCode;
      throw new RealmError(code, env.message, res.status, parsed, env.details);
    }
    return { body: unwrapData(parsed), status: res.status, headers: res.headers };
  }

  /* -------------------------------------------------- fetch */

  /**
   * Authenticated fetch wrapper. Auto-attaches Authorization, dedupes
   * refresh-on-401, and replays the original request once on success.
   */
  async fetch(input: string | URL | Request, init: FetchOptions = {}): Promise<Response> {
    const { tenantId, anonymous, ...rest } = init;
    if (anonymous) {
      return this.transport.fetchImpl(input as RequestInfo, rest);
    }

    const tid = tenantId ?? this.tokens.getCurrentTenant();
    if (!tid) throw new RealmError("unauthorized", "no current tenant");

    const access = await this.tokens.get(tid);
    const res = await this.doFetch(input, rest, access);
    if (res.status !== 401) return res;

    // ADR-107: is this the authority-staleness 401, or an ordinary one? The
    // body is read from a CLONE — a Response body is single-use, and the caller
    // gets the original back on the hard-failure path below.
    const stale = await isTokenStaleResponse(res);

    // D13, the loop-breaker. A `token_stale` on a token that a forced refresh
    // ALREADY produced means refreshing again cannot help: the marker is ahead
    // of the issuer's clock, or the subject is being re-marked faster than a
    // token can be used. Surface the 401 rather than minting again — every
    // replica looping against the mint endpoint is what C5 calls a worse
    // outcome than the window it closes.
    if (stale && this.tokens.wasForcedFor(tid, access)) return res;

    const fresh = await this.tokens.refresh(tid);
    if (fresh === access) return res;
    if (stale) this.tokens.markForced(tid, fresh);
    return this.doFetch(input, rest, fresh);
  }

  private async doFetch(input: string | URL | Request, init: RequestInit, accessToken: string): Promise<Response> {
    const headers = new Headers(init.headers);
    if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);
    const stamped = { ...init, headers };
    return this.stepUpFetch
      ? this.stepUpFetch(input as RequestInfo, stamped)
      : this.transport.fetchImpl(input as RequestInfo, stamped);
  }

  /* -------------------------------------------------- internals */

  private adaptLogin(raw: unknown, status: number, headers: Headers): LoginResponse {
    const mode = readOrgSessionMode(raw);
    if (mode) this.tokens.setOrgSessionMode(mode);
    if (this.adapters.login) {
      return readDirectoryMarks(this.adapters.login(raw, { status, headers, currentAccessToken: this.tokens.peek() ?? undefined }));
    }
    return readDirectoryMarks(raw as LoginResponse);
  }

  private handleLoginResponse(body: LoginResponse): LoginResponse {
    // 1. Success-body MFA gate (BFF-SPEC v0.1). Status-based MFA gates surface as RealmError already.
    if (body.mfa) {
      this.mfaPending = body.mfa;
      throw new RealmError("mfa_required", "mfa challenge pending", 0, body);
    }

    // 2. Tenant picker — successful response, no tokens, just choose a tenant.
    if (body.tenantsRequired) {
      this.setState({
        ...this.state,
        status: this.state.status === "authenticated" ? "authenticated" : "anonymous",
        pendingTenants: body.tenants ?? [],
      });
      throw new RealmError("tenants_required", "tenant selection required", 0, body);
    }

    // 3. Authenticated branch.
    if (!body.user) {
      throw new RealmError("server_error", "login response missing user", 0, body);
    }
    const tenants = body.tenants ?? [];
    const tid = openTenant(tenants, body.defaultTenantId);
    // Every organization refused: none is current. The bearer is kept, for logout and /me.
    const noneOpen = !tid && tenants.length > 0;
    const expiresIn = resolveExpiresIn(body.expiresIn, body.expiresAt);
    this.unboundBearer = noneOpen ? (body.accessToken ?? "") : undefined;
    this.unboundExpiresAtMs = noneOpen && expiresIn !== undefined ? Date.now() + expiresIn * 1000 : undefined;
    if (noneOpen) {
      this.tokens.setCurrentTenant(null);
      this.storage.clear();
    }
    if (tid && body.accessToken !== undefined && expiresIn !== undefined) {
      this.tokens.set(tid, body.accessToken, expiresIn);
      this.tokens.setCurrentTenant(tid);
    } else if (tid && expiresIn !== undefined) {
      // Tokenless login (rare) — keep tenant pointer but no bearer.
      this.tokens.set(tid, "", expiresIn);
      this.tokens.setCurrentTenant(tid);
    }
    this.pendingProviderLogin = null; // session issued — retained token consumed
    const reenrol = body.passkeyReenrolSuggested ?? (body as Record<string, unknown>).passkey_reenrol_suggested;
    if (typeof reenrol === "boolean") this.reenrolFlag = reenrol;
    this.setState({
      status: "authenticated",
      user: body.user,
      tenants,
      currentTenantId: tid,
    });
    this.persistSession();
    this.events.emit({ type: "login", user: body.user, tenants, currentTenantId: tid });
    this.bus.post({ type: "login" });
    return body;
  }

  private applyMe(body: MeResponse): void {
    const tid = openTenant(body.tenants, body.currentTenantId);
    if (!tid && body.tenants.length > 0) {
      this.unboundExpiresAtMs = this.tokens.peekExpiresAt() ?? this.unboundExpiresAtMs;
      this.unboundBearer = this.tokens.peek() || this.unboundBearer || "";
    }
    this.tokens.follow(tid);
    if (tid) this.fileUnbound(tid);
    if (tid && body.expiresAt !== undefined) {
      const expiresIn = resolveExpiresIn(undefined, body.expiresAt);
      if (expiresIn !== undefined) {
        // No bearer surfaced by /me (it's session-bound on the BFF). Store
        // a placeholder so refresh schedules correctly; realm.fetch will
        // pull a fresh bearer via /token if the partner uses the
        // tokenless-rotation pattern.
        const existing = this.tokens.peek(tid);
        this.tokens.set(tid, existing ?? "", expiresIn);
      }
    }
    this.setState({
      status: "authenticated",
      user: body.user,
      tenants: body.tenants,
      currentTenantId: tid,
    });
    this.persistSession();
    this.events.emit({ type: "ready", user: body.user, tenants: body.tenants, currentTenantId: tid });
  }

  /** An organization is open again: the session bearer held without one is filed under it. */
  private fileUnbound(tenantId: string): void {
    if (this.unboundBearer === undefined) return;
    const leftMs = Math.max(0, (this.unboundExpiresAtMs ?? 0) - Date.now());
    this.tokens.set(tenantId, this.unboundBearer, leftMs / 1000);
    this.unboundBearer = this.unboundExpiresAtMs = undefined;
  }

  private handleSessionLost(reason: "expired" | "replaced" | "revoked"): void {
    this.tokens.clear();
    this.setAnonymous();
    this.storage.clear();
    this.events.emit({ type: "logout", reason });
    this.bus.post({ type: "logout", reason });
  }

  private setAnonymous(): void {
    this.pendingProviderLogin = null;
    this.reenrolFlag = undefined;
    this.unboundBearer = this.unboundExpiresAtMs = undefined;
    this.setState({ status: "anonymous", user: null, tenants: [], currentTenantId: null });
  }

  private setState(next: AuthState): void {
    this.state = next;
  }

  private onTabMessage(msg: { type: string; reason?: string; tenantId?: string }): void {
    switch (msg.type) {
      case "logout":
        if (this.state.status !== "anonymous") {
          this.tokens.clear();
          this.setAnonymous();
          const reason = (["user", "expired", "replaced", "revoked"] as const).find((r) => r === msg.reason) ?? "user";
          this.events.emit({ type: "logout", reason });
        }
        break;
      case "login":
        // Another tab logged in; re-pull /me to mirror state.
        this.restore().catch(() => {});
        break;
      case "tenant_switched":
        if (msg.tenantId) {
          // Never a marked organization (SPEC §18.4): take back the pointer the token manager moved.
          if (this.state.tenants.some((t) => t.id === msg.tenantId && t.directorySignInRequired)) {
            this.tokens.follow(this.state.currentTenantId);
            break;
          }
          this.tokens.setCurrentTenant(msg.tenantId);
          this.setState({ ...this.state, currentTenantId: msg.tenantId });
          this.events.emit({ type: "tenant_switched", currentTenantId: msg.tenantId });
        }
        break;
      case "token_refreshed":
        this.events.emit({ type: "token_refreshed" });
        break;
    }
  }

  /**
   * Adopt an existing session that the SDK didn't mint itself — typically
   * a token persisted in sessionStorage from a prior page-load, or a
   * server-side render handoff. Sets state directly without hitting
   * /login or /me. Callers usually verify the session first (e.g. via
   * `realm.fetch("/me")` with the bearer) and pass the result here.
   *
   * If the SDK's token manager already has a different tenant, the new
   * one becomes "current".
   */
  adopt(input: {
    accessToken: string;
    expiresIn?: number;
    expiresAt?: string | number;
    tenantId: string;
    user: UserSummary;
    tenants?: TenantRef[];
  }): void {
    const expiresIn = resolveExpiresIn(input.expiresIn, input.expiresAt);
    if (expiresIn === undefined) {
      throw new RealmError("server_error", "adopt() requires expiresIn or expiresAt");
    }
    this.tokens.set(input.tenantId, input.accessToken, expiresIn);
    this.tokens.setCurrentTenant(input.tenantId);
    const tenants = input.tenants ?? [{ id: input.tenantId, role: "" }];
    this.setState({
      status: "authenticated",
      user: input.user,
      tenants,
      currentTenantId: input.tenantId,
    });
    this.persistSession();
    this.events.emit({ type: "ready", user: input.user, tenants, currentTenantId: input.tenantId });
  }

  /** Peek the current bearer for `tenantId` (default: current). Read-only. */
  peekAccessToken(tenantId?: string): string | undefined {
    return this.tokens.peek(tenantId);
  }

  /** Tear down listeners — useful in tests + SSR rehydration. */
  close(): void {
    this.bus.close();
    this.tokens.clear();
  }

  /* exposed for adapters that need direct access */
  get _transport(): Transport {
    return this.transport;
  }
}

/** True when `user` has one of `UserSummary`'s identifying fields. */
function namesUser(user: UserSummary | undefined | null): boolean {
  if (!user || typeof user !== "object") return false;
  return [user.id, user.email, user.displayName].some((v) => (typeof v === "string" && v !== "") || typeof v === "number");
}

function directoryRefusal(tenant: TenantRef): RealmError {
  return new RealmError("directory_sign_in_required", "this organization accepts only company accounts for this address", 403, undefined, {
    tenant_id: tenant.id,
    ...tenant.directory,
  });
}

export function createRealm(cfg: RealmConfig): Realm {
  return new Realm(cfg);
}

/** Current page URL without query/hash — the default OIDC redirect_uri. */
function defaultRedirectUri(): string {
  if (typeof window === "undefined") return "";
  return window.location.origin + window.location.pathname;
}

/** Remove the OIDC callback params (`code`/`state`/`session_state`) from the
 *  address bar after a successful exchange, without a reload. */
function stripOidcParams(): void {
  if (typeof window === "undefined" || !window.history?.replaceState) return;
  const url = new URL(window.location.href);
  // `error`/`error_description`/`error_uri` are stripped too: an error return
  // is a callback as much as a success is, and leaving it in the address bar
  // means a reload replays the refusal forever.
  for (const k of [
    "code", "state", "session_state", "nonce",
    "error", "error_description", "error_uri",
  ]) url.searchParams.delete(k);
  window.history.replaceState({}, document.title, url.pathname + (url.search ? url.search : "") + url.hash);
}

/**
 * A `412` the transport classified as a plain `bad_request` (no `gates` rule matched) whose body carries
 * the wire MFA code becomes the same `mfa_required` error a configured gate raises, with the challenge
 * token read from beside or inside `error`. Anything else is returned untouched.
 */
function unconfiguredMfaGate(err: RealmError): RealmError {
  if (err.status !== 412 || err.code !== "bad_request") return err;
  const raw = (err.body ?? {}) as Record<string, unknown>;
  const nested = raw.error && typeof raw.error === "object" ? (raw.error as Record<string, unknown>) : {};
  const code = nested.code ?? raw.code;
  if (code !== "mfa_required" && code !== "mfa_registration_required") return err;
  const at = (k: string): unknown => (k in nested ? nested[k] : raw[k]);
  const token = at("mfa_challenge_token");
  return new RealmError(code, err.message, err.status, {
    challengeToken: typeof token === "string" ? token : undefined,
    methods: at("methods"),
    method: "totp",
    raw,
  });
}

/** Both casings of a begin answer -> the canonical camelCase ceremony. */
function normalizeCeremony(raw: unknown, status = 0): PasskeyCeremony {
  const c = (raw && typeof raw === "object" ? unwrapData<Record<string, unknown>>(raw) : {}) as Record<string, unknown>;
  const ceremonyId = (c.ceremonyId ?? c.ceremony_id) as string | undefined;
  const publicKey = (c.publicKey ?? c.public_key) as Record<string, unknown> | undefined;
  if (!ceremonyId || !publicKey) throw new RealmError("server_error", "passkey options answer missing ceremony", status, raw);
  const expiresAt = (c.expiresAt ?? c.expires_at) as string | undefined;
  const challengeToken = (c.challengeToken ?? c.mfaChallengeToken ?? c.mfa_challenge_token) as string | undefined;
  return { ceremonyId, publicKey, expiresAt, challengeToken };
}

/** Best-effort tenant extraction from a partner BFF's raw 412/200 body. */
function extractTenants(raw: unknown): TenantRef[] | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const list = r.tenants ?? r.memberships;
  if (!Array.isArray(list)) return undefined;
  return list.map((t) => {
    const x = t as Record<string, unknown>;
    return {
      id: (x.id ?? x.tenant_id ?? "") as string,
      role: (x.role ?? "") as string,
      displayName: (x.display_name ?? x.displayName) as string | undefined,
      ...directoryFields(x),
    };
  });
}

// Re-export user-facing types for convenience.
export type { UserSummary, TenantRef };

/**
 * True when a 401 Response carries the ADR-107 `token_stale` wire code.
 *
 * Reads a CLONE so the caller still gets an unconsumed body — a Response body
 * is single-use, and handing back a drained one would turn a diagnostic read
 * into a broken response.
 */
async function isTokenStaleResponse(res: Response): Promise<boolean> {
  try {
    const body = (await res.clone().json()) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") return false;
    if (body.code === "token_stale") return true;
    const nested = body.error as Record<string, unknown> | undefined;
    return !!nested && typeof nested === "object" && nested.code === "token_stale";
  } catch {
    // A non-JSON or already-consumed 401 is simply not a staleness signal.
    return false;
  }
}
