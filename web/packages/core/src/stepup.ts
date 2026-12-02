/**
 * Mid-session operation step-up MFA (ADR-096 D8) — the CLIENT half.
 *
 * A partner BFF gates a small set of irreversible / credential-affecting
 * operations and answers `412` with a step-up envelope. Every authenticated
 * call an app makes funnels through one `fetch`, so ONE wrapper at that seam
 * covers all of them:
 *
 *     const realm = createRealm({
 *       baseUrl,
 *       fetch: withStepUpRetry((i, init) => globalThis.fetch(i, init), {
 *         baseUrl: () => baseUrl,
 *         currentBearer: () => realm.peekAccessToken(),
 *         adopt: (v) => realm.adopt({ accessToken: v.session_token!, … }),
 *         prompt: async (challenge) => showCodeDialog(challenge),
 *       }),
 *     });
 *
 * Without the retry the gate is a dead end: the user proves MFA and the
 * operation they were trying to perform is simply lost. With it, the flow is
 * prompt → verify → replay.
 *
 * FOUR behaviours, each silent when it breaks:
 *
 *  1. **Classify the 412.** `mfa_required` is a VERIFY challenge (the caller
 *     has a confirmed factor and can answer with a code); `mfa_registration_
 *     required` is an ENROLL challenge (ADR-096 D4 — there is nothing to verify
 *     against, so a code prompt is unanswerable and the app must route to
 *     enrollment instead). **Anything else on a 412 falls through untouched**,
 *     most importantly the session-limit 412, which shares the status and
 *     carries a `revocation_token` its own flow needs.
 *  2. **ADOPT the freshly minted session bearer.** `/auth/mfa/verify` always
 *     issues a NEW `session_token` and deletes the one presented. The replay
 *     must carry the new one — the old bearer is already stamped on the `init`
 *     we were handed, so the replay REWRITES Authorization rather than reusing
 *     it. Reusing it gets `session_expired`, and the user watches a successful
 *     MFA verify log them out.
 *  3. **Preserve the acting tenant.** MFA proof is per (session, tenant)
 *     (ADR-059), so the verify call carries the CURRENT session bearer and the
 *     server writes the proof on the tenant the user was acting in. Landing on
 *     a different one fails the same gate again — an endless prompt. The verify
 *     route is public (the challenge token is the auth), so this header is
 *     context, not credentials.
 *  4. **Replay EXACTLY once.** The replay calls the raw `inner` fetch, never
 *     this wrapper, so a gate the user cannot satisfy costs one prompt, not a
 *     loop.
 *
 * The prompt is a CALLBACK on `deps` rather than module state, so two realms in
 * one page cannot share (or steal) each other's dialog.
 */

import { unwrapData, parseErrorEnvelope } from "./envelope.js";
import { RealmError, classifyHttpStatus, type ErrorCode } from "./errors.js";
import { CeremonyGuard, passkeySupport } from "./webauthn.js";

/**
 * What a step-up prompt resolves to (SPEC §16.7). A plain string is a code, exactly as before; the
 * other two name the method. A passkey answer is what `challenge.passkey()` returns.
 */
export type StepUpAnswer =
  | string
  | { method: "passkey"; ceremonyId: string; credential: unknown }
  | { method: string; code: string };

export interface StepUpChallenge {
  /**
   * `verify` — the caller has a confirmed enrollment and answers with a TOTP
   * code. `enroll` — the caller has no factor yet, so there is nothing to
   * verify against and a code prompt would be unanswerable (ADR-096 D4). The
   * two arrive as different error codes and MUST be routed differently.
   */
  kind: "verify" | "enroll";
  /** One-shot token that authorises the `/auth/mfa/verify` call. */
  challengeToken: string;
  /** Methods the server will accept. Defaults to `["totp"]` when unstated. */
  methods: string[];
  /** SPEC §10.4: `no_mfa` | `stale_mfa` | `fresh_required`. */
  reason: string;
  /** How recent the proof must be, in seconds. `0` when unstated. */
  maxAgeSeconds: number;
  /**
   * Present ONLY when `methods` includes `"passkey"` AND the browser supports WebAuthn (SPEC §16.7,
   * §16.14). Calling it fetches the options lazily, runs the ceremony and resolves the answer to hand
   * back from the prompt, so a person who picks a code never starts one.
   */
  passkey?: (o?: { signal?: AbortSignal }) => Promise<StepUpAnswer>;
}

/**
 * Collects the answer. Resolves to the code, or `null` to abandon the step-up
 * (cancelled, or an ENROLL challenge this surface routes elsewhere) — in which
 * case the original 412 propagates to the caller unchanged, so nothing is
 * silently swallowed.
 */
export type StepUpPrompt = (challenge: StepUpChallenge) => Promise<StepUpAnswer | null>;

/** The `/auth/mfa/verify` success body — the same shape a login returns. */
export interface StepUpVerifyResponse {
  session_token?: string;
  expires_at?: number;
  user?: { id: string; email?: string; display_name?: string };
  tenants?: Array<{ id: string; role?: string; display_name?: string }>;
  [k: string]: unknown;
}

export type StepUpFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export interface StepUpDeps {
  /** Absolute base URL of the BFF, read lazily so a rebuild is picked up. */
  baseUrl: () => string;
  /** The session bearer currently in force, or `undefined` before login. */
  currentBearer: () => string | undefined;
  /** Install the session the verify just minted. Called before the replay. */
  adopt: (verified: StepUpVerifyResponse) => void;
  /** Ask the user. Omit (or return `null`) to leave the 412 to the caller. */
  prompt?: StepUpPrompt;
  /** Override the verify path. Default `/auth/mfa/verify`. */
  verifyPath?: string;
  /** Override the passkey options path. Default `/auth/mfa/passkey/options`. */
  passkeyOptionsPath?: string;
  /** The realm's ceremony guard, so a step-up ceremony and a sign-in cannot overlap. */
  ceremonies?: CeremonyGuard;
}

/** What `parseStepUp` needs to hang `challenge.passkey` on a challenge. */
export interface PasskeyStepUpContext {
  inner: StepUpFetch;
  deps: Pick<StepUpDeps, "baseUrl" | "currentBearer" | "passkeyOptionsPath" | "ceremonies">;
}

const defaultCeremonies = new CeremonyGuard();

/**
 * The two step-up codes and the challenge kind each implies. Anything NOT in
 * this map is not a step-up, whatever its status — that is behaviour 1, and it
 * is what keeps the session-limit 412 out of this flow.
 */
const STEP_UP_CODES: Readonly<Record<string, StepUpChallenge["kind"]>> = {
  mfa_required: "verify",
  mfa_registration_required: "enroll",
};

/**
 * Read the challenge off a 412 WITHOUT consuming the response — the caller
 * still gets the original body if we decide not to handle it. Returns `null`
 * for any 412 that is not a step-up.
 */
export async function parseStepUp(res: Response, ctx?: PasskeyStepUpContext): Promise<StepUpChallenge | null> {
  if (res.status !== 412) return null;
  let body: Record<string, unknown>;
  try {
    body = (await res.clone().json()) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (!body || typeof body !== "object") return null;
  const err = (
    body.error && typeof body.error === "object" && !Array.isArray(body.error) ? body.error : {}
  ) as Record<string, unknown>;
  const code = typeof err.code === "string" ? err.code : "";
  const kind = STEP_UP_CODES[code];
  if (!kind) return null;
  // The payload sits at ONE of TWO levels and the wrapper must not care which.
  // The RealmID BFF's `writeStepUpChallenge` puts it BESIDE `error` (ADR-096
  // D9); the ISSUER nests it, because GoFr merges every key an error's
  // `Response()` map adds into one object rendered under `error`. Reading only
  // the top level handed the prompt an EMPTY challengeToken on the issuer's own
  // 412 — a step-up the user has no token to complete. Nested wins a collision,
  // the precedence `parseErrorEnvelope` and sdk/go already use.
  const at = (key: string): unknown => (key in err ? err[key] : body[key]);
  const token = at("mfa_challenge_token");
  const methods = at("methods");
  const reason = at("reason");
  const maxAge = at("max_age_seconds");
  const challenge: StepUpChallenge = {
    kind,
    challengeToken: typeof token === "string" ? token : "",
    methods: Array.isArray(methods) ? (methods as string[]) : ["totp"],
    reason: typeof reason === "string" ? reason : "",
    maxAgeSeconds: typeof maxAge === "number" ? maxAge : 0,
  };
  if (ctx && kind === "verify" && challenge.methods.includes("passkey") && (await passkeySupport()).webauthn) {
    challenge.passkey = (o) => runPasskeyStepUp(ctx, challenge.challengeToken, o?.signal);
  }
  return challenge;
}

/** Options -> `get` -> answer. Options are fetched here, when the person picks the passkey. */
async function runPasskeyStepUp(
  ctx: PasskeyStepUpContext,
  challengeToken: string,
  signal?: AbortSignal,
): Promise<StepUpAnswer> {
  const { inner, deps } = ctx;
  const headers: Record<string, string> = { "Content-Type": "application/json", Accept: "application/json" };
  const bearer = deps.currentBearer();
  if (bearer) headers.Authorization = `Bearer ${bearer}`;
  let res: Response;
  try {
    res = await inner(`${deps.baseUrl()}${deps.passkeyOptionsPath ?? "/auth/mfa/passkey/options"}`, {
      method: "POST",
      headers,
      body: JSON.stringify({ mfa_challenge_token: challengeToken }),
      signal,
    });
  } catch (e) {
    throw new RealmError("network_error", (e as Error)?.message ?? "fetch failed");
  }
  const text = await res.text();
  let parsed: unknown;
  if (text) {
    try { parsed = JSON.parse(text); } catch { parsed = text; }
  }
  if (!res.ok) {
    const env = parseErrorEnvelope(parsed, res.status);
    throw new RealmError((env.code ?? classifyHttpStatus(res.status, parsed)) as ErrorCode, env.message, res.status, parsed);
  }
  const c = unwrapData<Record<string, unknown>>(parsed) ?? {};
  const ceremonyId = (c.ceremonyId ?? c.ceremony_id) as string | undefined;
  const publicKey = (c.publicKey ?? c.public_key) as Record<string, unknown> | undefined;
  if (!ceremonyId || !publicKey) throw new RealmError("server_error", "passkey options answer missing ceremony", res.status, parsed);
  const credential = await (deps.ceremonies ?? defaultCeremonies).get(publicKey, { signal });
  return { method: "passkey", ceremonyId, credential };
}

/**
 * Rewrite Authorization on the replay so it carries the token the verify just
 * minted (behaviour 2). Everything else about the request is preserved.
 */
function reauthorize(init: RequestInit | undefined, bearer: string): RequestInit {
  const headers = new Headers(init?.headers);
  headers.set("Authorization", `Bearer ${bearer}`);
  return { ...(init ?? {}), headers };
}

/**
 * The RequestInit marker a caller sets to answer its OWN step-up `412` (SPEC §15.8): `realm.device.*`
 * collects the code in its own card, so a host-wide prompt must never fire for it. A marked request's
 * response is returned untouched by {@link withStepUpRetry}.
 */
export const STEP_UP_MARKER = "realmidStepUp";

/**
 * The verify half of the sequence, shared by {@link withStepUpRetry} and `realm.device.completeStepUp`:
 * POST the challenge token and code to the verify path carrying the CURRENT bearer (behaviour 3), and
 * return the freshly minted session. Throws on any failure (non-2xx, transport, no `session_token`);
 * callers decide whether that is the original 412 or a typed error.
 */
export async function verifyStepUp(
  inner: StepUpFetch,
  deps: Pick<StepUpDeps, "baseUrl" | "currentBearer" | "verifyPath">,
  challenge: StepUpChallenge,
  answer: StepUpAnswer,
): Promise<StepUpVerifyResponse & { session_token: string }> {
  const bearer = deps.currentBearer();
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  // Behaviour 3. Absence degrades to "server picks a default tenant", which
  // is the bug this prevents — but an EMPTY header would be worse than none.
  if (bearer) headers.Authorization = `Bearer ${bearer}`;
  const vr = await inner(`${deps.baseUrl()}${deps.verifyPath ?? "/auth/mfa/verify"}`, {
    method: "POST",
    headers,
    body: JSON.stringify(verifyBody(challenge.challengeToken, answer)),
  });
  if (!vr.ok) throw new Error(`step-up verify failed: HTTP ${vr.status}`);
  const verified = unwrapData<StepUpVerifyResponse>(await vr.json());
  if (!verified?.session_token) throw new Error("step-up verify returned no session_token");
  return verified as StepUpVerifyResponse & { session_token: string };
}

/** A string answer is today's body, byte for byte; the others name their method (SPEC §16.7). */
function verifyBody(token: string, answer: StepUpAnswer): Record<string, unknown> {
  if (typeof answer === "string") return { mfa_challenge_token: token, code: answer };
  if (answer.method === "passkey" && "credential" in answer) {
    return { mfa_challenge_token: token, method: "passkey", ceremony_id: answer.ceremonyId, credential: answer.credential };
  }
  return { mfa_challenge_token: token, method: answer.method, code: (answer as { code: string }).code };
}

/** Wrap a fetch so operation step-up gates are answered and the call replayed. */
export function withStepUpRetry(inner: StepUpFetch, deps: StepUpDeps): StepUpFetch {
  const wrapped: StepUpFetch = async (input, init) => {
    // A caller that answers its own step-up opts out (SPEC §15.8): strip the marker (it is not a
    // fetch option) and hand the response back untouched, 412 included.
    if (init && (init as Record<string, unknown>)[STEP_UP_MARKER] === "caller") {
      const { [STEP_UP_MARKER]: _marker, ...rest } = init as Record<string, unknown>;
      return inner(input, rest as RequestInit);
    }
    const res = await inner(input, init);
    const challenge = await parseStepUp(res, { inner, deps });
    if (!challenge || !deps.prompt) return res;

    // An ENROLL challenge has no code to collect. The prompt is still asked (so
    // the app can explain and route to enrollment) but is expected to resolve
    // null, and the original 412 then reaches the caller.
    // A person who cancels or aborts the passkey ceremony in the prompt has declined: the same as a
    // null answer (owner ruling 2026-12-02). Any other thrown error propagates.
    let answer: Awaited<ReturnType<NonNullable<StepUpDeps["prompt"]>>>;
    try {
      answer = await deps.prompt(challenge);
    } catch (e) {
      const code = (e as { code?: unknown } | null)?.code;
      if (code === "passkey_cancelled" || code === "passkey_aborted") return res;
      throw e;
    }
    if (!answer) return res;

    let verified: StepUpVerifyResponse & { session_token: string };
    try {
      verified = await verifyStepUp(inner, deps, challenge, answer);
    } catch {
      // A failed verify must surface the ORIGINAL 412, not a transport error
      // about a call the caller never made.
      return res;
    }

    deps.adopt(verified);

    // Behaviour 4: exactly one replay, through the RAW fetch — never back
    // through this wrapper, so a gate that keeps refusing cannot become a loop.
    return inner(input, reauthorize(init, verified.session_token));
  };
  (wrapped as unknown as Record<symbol, unknown>)[UNWRAPPED] = inner;
  return wrapped;
}

const UNWRAPPED = Symbol.for("realmid.stepUpInner");

/**
 * The fetch underneath any {@link withStepUpRetry} wrappers (itself when it is not one). A realm that
 * installs its own `stepUpPrompt` wraps THIS, so a host that already wired a wrapper into `fetch` does not
 * stack two: stacked, the outer one strips the `realmidStepUp: "caller"` marker and the inner one
 * replays again.
 */
export function unwrapStepUp<F extends StepUpFetch>(f: F): F {
  const next = (x: unknown) => (x as Record<symbol, StepUpFetch | undefined>)[UNWRAPPED];
  let cur: StepUpFetch = f;
  for (let n = next(cur); n; n = next(cur)) cur = n;
  return cur as F;
}
