/** The words of `<WhoCanOpen/>` that depend on a number, a provider or a refusal. */

import type { WhoCanOpenAccounts } from "./whoCanOpenClient.js";

export interface Names {
  org: string;
  platform: string;
  /** Who reads: the platform's staff are not "your company". */
  side: "organization" | "platform";
}

export const COUNT_FAILED = "We could not count the people this concerns.";
const OWNER_ONLY = "Only the owner of this organization can see and change this.";

export const people = (n: number) => (n === 1 ? "1 person" : `${n} people`);
/** When a change reaches an open session. The number only where the page knows the platform's setting. */
export const tokenTime = (n: Names, minutes?: number) =>
  minutes ? `within ${minutes} minutes` : `within the time ${n.platform} has set, usually 15 minutes`;
/** "a", "a or b", "a, b or c". */
export const anyOf = (names: string[]) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`;
export const have = (n: number) => (n === 1 ? "has" : "have");

/** `-1` means "could not count"; a number that did not come is unknown too. Neither is ever "none". */
export const counted = (...n: Array<number | undefined>) => n.every((v) => typeof v === "number" && v >= 0);

export const providerWord = (a: string | undefined) =>
  a === "google" ? "Google" : a === "microsoft" ? "Microsoft" : "company";

export const ownerOnly = (n: Names) =>
  n.side === "platform" ? `You need the right to manage domains at ${n.platform} to see and change this.` : OWNER_ONLY;

export const choiceLabel = (a: WhoCanOpenAccounts, n: Names) =>
  a === "company" ? "Any Google or Microsoft company account"
    : `Only ${providerWord(a)} accounts of ${n.side === "platform" ? n.org : "your company"}`;

export const WAYS: Record<string, string> = {
  password: "password",
  email_code: "code by email",
  phone_code: "code by phone",
  google: "Google",
  microsoft: "Microsoft",
};

export function day(iso: string | undefined): string {
  const d = new Date(iso ?? "");
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

interface Failure {
  code?: string;
  details?: Record<string, unknown>;
}

/** The server's own code, also where the client filed it under `details.server_code`. */
export function codeOf(e: unknown): string {
  const f = (e ?? {}) as Failure;
  const server = f.details?.["server_code"];
  return typeof server === "string" ? server : (f.code ?? "");
}

export const reasonOf = (e: unknown): string => {
  const r = (e as Failure | undefined)?.details?.["reason"];
  return typeof r === "string" ? r : "";
};

/** Shown where "any company account" meets a platform that signs people in through Firebase. */
export function firebaseText(n: Names, available: WhoCanOpenAccounts[]): string {
  const said = `${n.platform} signs people in through Firebase. There we cannot tell a company account from a private Google account that somebody has linked to their Firebase account. Such an account opens ${n.org}, also after the person has left your company's Google. Removing the person from ${n.org} stops it.`;
  return available.some((a) => a !== "company")
    ? `${said} Only Google and Only Microsoft are stricter: they accept no sign-in through Firebase.`
    : said;
}

/** Ending one's own exception was refused: "name yourself as an exception" would not fit here. */
export const OWN_EXCEPTION_NEEDED = (n: Names) =>
  `Without this exception the account you are signed in with would no longer open ${n.org}. Sign in with a company account that will, then remove it.`;

export function lockoutText(reason: string, n: Names): string {
  return reason === "sign_in_again"
    ? "Sign out and in again with your company account, then come back to this page."
    : `The account you are signed in with would no longer open ${n.org}. Sign in with a company account that will, or name yourself as an exception.`;
}

/** What to tell the person when a call was refused. */
export function refusalText(e: unknown, domain: string, n: Names, approvalAllowed: boolean): string {
  const reason = reasonOf(e);
  switch (codeOf(e)) {
    case "forbidden":
      return ownerOnly(n);
    case "directory_lookup_failed":
      return "We could not ask Microsoft.";
    case "admin_organization":
      return "This organization can only choose any company account.";
    case "user_not_found":
      return "This person is no longer a member.";
    case "mfa_registration_required":
      return "Set up a second factor first, then try again.";
    case "owner_link_not_clearable":
      if (reason === "rule_is_on") return "Take the sign-in choice away first.";
      if (reason === "not_turned_off_by_platform") return `This is only possible after ${n.platform} has taken the choice away.`;
      return "Something changed meanwhile. Look at the page again.";
    case "directory_not_available":
      switch (reason) {
        case "not_open_yet":
          return "Company accounts only is not available yet.";
        case "domain_not_held":
          return `${domain} is not one of ${n.side === "platform" ? `${n.org}'s` : "your"} domains.`;
        case "domain_not_checked":
          return `Prove ${domain}${approvalAllowed ? ` or ask ${n.platform} to approve it` : ""} first.`;
        case "directory_not_found":
          return `Microsoft knows no directory for ${domain}. Choose Google or any company account.`;
        case "directory_moved":
          return `Microsoft now names another directory for ${domain}. Look at the numbers again.`;
        case "locks_you_out":
        case "sign_in_again":
          return lockoutText(reason, n);
        default:
          return "This choice is not available.";
      }
    default:
      return "Something went wrong. Try again.";
  }
}
