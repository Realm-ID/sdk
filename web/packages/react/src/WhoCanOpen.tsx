/**
 * `<WhoCanOpen/>` (SPEC §18.7): the card "Who can open Globex". For each domain the organization's owner
 * chooses which company accounts open it; the platform's side can only take a choice away. It calls the
 * client it is given and keeps no rule of its own: the server decides.
 */

import { useCallback, useEffect, useRef, useState, Fragment, type ReactNode } from "react";
import { useRealm } from "./index.js";
import { Button, Dialog, PagedList, useAll, useDomId, useFreshCode, type Loaded } from "./whoCanOpenParts.js";
import {
  COUNT_FAILED, WAYS, anyOf, choiceLabel, codeOf, counted, day, have, lockoutText, people, providerWord,
  ownerOnly, reasonOf, refusalText, tokenTime, firebaseText, OWN_EXCEPTION_NEEDED, type Names,
} from "./whoCanOpenText.js";
import type {
  WhoCanOpenAccounts, WhoCanOpenClient, WhoCanOpenDomain, WhoCanOpenException, WhoCanOpenNotReady, WhoCanOpenOtherWay, WhoCanOpenPreview,
  WhoCanOpenState, WhoCanOpenUsers,
} from "./whoCanOpenClient.js";

interface CommonProps {
  /** `admin.tenants.signIn`. */
  signIn: WhoCanOpenClient;
  tenantId: string;
  organizationName: string;
  platformName: string;
  /** False when the person holds no right here: nothing is called. */
  canManage?: boolean;
  /** Where a second factor is set up. */
  enrollHref?: string;
}

export type WhoCanOpenProps =
  | (CommonProps & {
      side?: "organization";
      /** Whether joining by domain is switched on for the organization. */
      joiningByDomain: boolean;
      /** The page where domains are added and proven. */
      domainsHref: string;
      /** Domains another organization has proven (`proven_elsewhere` of the domain list). */
      provenElsewhere?: string[];
      /** Whether the platform also approves domains, for the sentence about an unproven one. */
      approvalAllowed?: boolean;
      /** The platform's access-token lifetime. Absent: "within the time <platform> has set, usually 15 minutes". */
      accessTokenMinutes?: number;
      /** `admin.tenants.users`; absent: no "Clear old sign-in". */
      users?: WhoCanOpenUsers;
      /** Finds members by name or address; absent: no exception can be added here. */
      searchPeople?: (query: string) => Promise<Array<{ id: string; name?: string; email?: string }>>;
      /** The signed-in person's user ID in this organization; default: the realm's current user. */
      currentUserId?: string;
    })
  | (CommonProps & {
      side: "platform";
      /** The organization's owner, for the dialog that clears their old sign-in. */
      ownerName?: string;
    });

type Load = { kind: "loading" } | { kind: "error" } | { kind: "refused" } | { kind: "ok"; state: WhoCanOpenState };

type Open =
  | { kind: "choose"; domain: string }
  | { kind: "takeAway"; domain: string }
  | { kind: "notReady"; domain: string }
  | { kind: "toClear"; domain: string }
  | { kind: "otherWays" }
  | { kind: "addException" }
  | { kind: "removeException"; row: WhoCanOpenException }
  | { kind: "ownerLink"; from: string };

export function WhoCanOpen(props: WhoCanOpenProps) {
  const { signIn, tenantId, organizationName: org, platformName: platform } = props;
  const organization = props.side !== "platform";
  const names: Names = { org, platform, side: organization ? "organization" : "platform" };
  const allowed = props.canManage !== false;
  const headingId = useDomId("realmid-signin-heading");
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [open, setOpen] = useState<Open | null>(null);
  const [notice, setNotice] = useState("");
  const latest = useRef(0);

  const reload = useCallback(async (keep = false) => {
    const mine = ++latest.current;
    if (!keep) setLoad({ kind: "loading" });
    try {
      const state = await signIn.domains(tenantId);
      if (mine === latest.current) setLoad({ kind: "ok", state });
    } catch (e) {
      if (mine === latest.current) setLoad({ kind: codeOf(e) === "forbidden" ? "refused" : "error" });
    }
  }, [signIn, tenantId]);
  useEffect(() => {
    setOpen(null);
    setNotice("");
    if (allowed) void reload();
  }, [allowed, reload]);

  const exceptions = useAll<WhoCanOpenException>(
    allowed && organization && load.kind === "ok" ? () => signIn.exceptions(tenantId) : null,
    `${tenantId}:${load.kind === "ok"}`,
  );

  // The six numbers count a person at a domain with nothing chosen as "outside"; only the list says which.
  const loaded = load.kind === "ok" ? load.state : undefined;
  const splitOutside = organization && !!loaded?.members && loaded.members.outside_address > 0
    && loaded.domains.some((d) => !d.accounts);
  const elsewhere = useAll<WhoCanOpenOtherWay>(
    allowed && splitOutside ? () => signIn.membersWithOtherWays(tenantId) : null,
    `${tenantId}:${JSON.stringify([loaded?.members, loaded?.domains.map((d) => d.accounts)])}`,
  );

  const card = (body: ReactNode) => (
    <section className="realmid-signin" aria-labelledby={headingId}>
      <h2 id={headingId} className="realmid-signin__title" tabIndex={-1}>Who can open {org}</h2>
      {body}
    </section>
  );
  const muted = (text: string) => <p className="realmid-signin__muted">{text}</p>;

  if (!allowed || load.kind === "refused") return card(muted(ownerOnly(names)));
  if (load.kind === "loading") {
    return card(
      <div className="realmid-signin__skeleton" aria-busy="true" role="status">
        <span className="realmid-signin__sr">Loading</span>
        <span /><span /><span />
      </div>,
    );
  }
  if (load.kind === "error") {
    return card(
      <div role="alert">
        <p className="realmid-signin__error">Could not load the sign-in settings of {org}.</p>
        <Button onClick={() => void reload()}>Try again</Button>
      </div>,
    );
  }

  const state = load.state;
  const choosable = organization && state.available.length > 0;
  const close = () => setOpen(null);
  const show = (next: Open) => { setNotice(""); setOpen(next); };
  /** After a write: show the state the server answered with, or read it again. */
  const done = (next?: WhoCanOpenState) => {
    close();
    setNotice(next?.owner_notified === false ? `We could not email ${org}'s owner. Tell them yourself.` : "Saved.");
    if (!next) { void reload(true); exceptions.reload(); return; }
    ++latest.current;
    setLoad({ kind: "ok", state: next });
  };

  const provenElsewhere = props.side === "platform" ? [] : (props.provenElsewhere ?? []);
  const domainsHref = props.side === "platform" ? undefined : props.domainsHref;
  const failedCount = (
    <span className="realmid-signin__error">
      {COUNT_FAILED} <Button onClick={() => void reload()}>Try again</Button>
    </span>
  );
  const notes = (d: WhoCanOpenDomain) => (
    <>
      {d.ended?.side === "platform" && <p className="realmid-signin__muted">{platform} took this away on {day(d.ended.at)}.</p>}
      {provenElsewhere.includes(d.domain) && (
        <p className="realmid-signin__error">{provenText(d.domain, names)}</p>
      )}
    </>
  );
  const takeAway = (d: WhoCanOpenDomain) => (
    <Button label={`Take away from ${d.domain}`} onClick={() => show({ kind: "takeAway", domain: d.domain })}>Take away</Button>
  );

  // A domain without a choice stands above the others, each time, until a choice is made.
  const waiting = choosable ? state.domains.filter((d) => d.checked && !d.accounts) : [];
  const lines = state.domains.filter((d) => !waiting.includes(d));
  const m = state.members;
  const anotherWay = m ? m.outside_address + m.no_address + m.exceptions : 0;
  const gone = state.domains.find((d) => d.ended?.side === "platform");
  const noChoice = elsewhere.rows?.filter((r) => r.why === "no_choice").length;
  const outsideText = !m ? ""
    : !splitOutside ? `${m.outside_address} with an address outside your domains`
    : noChoice === undefined ? `${m.outside_address} with no address at a domain that has a choice`
    : noChoice === 0 ? `${m.outside_address} with an address outside your domains`
    : `${noChoice} with an address at a domain with nothing chosen, ${Math.max(0, m.outside_address - noChoice)} with an address outside your domains`;

  const showNotReady = (d: WhoCanOpenDomain) => (
    <Button label={`Show who has no fitting account at ${d.domain}`} onClick={() => show({ kind: "notReady", domain: d.domain })}>Show</Button>
  );

  const line = (d: WhoCanOpenDomain) => (
    <li key={d.domain} className="realmid-signin__domain">
      <div className="realmid-signin__domain-head">
        <strong>{d.domain}</strong>
        <span>{d.accounts ? choiceLabel(d.accounts, names) : d.checked ? "Nothing chosen yet" : "Not proven or approved yet"}</span>
        {!d.checked && domainsHref && (
          <a className="realmid-signin__button" href={domainsHref} aria-label={`Prove it: ${d.domain}`}>Prove it</a>
        )}
        {d.accounts && choosable && (
          <Button label={`Change for ${d.domain}`} onClick={() => show({ kind: "choose", domain: d.domain })}>Change</Button>
        )}
        {d.accounts && takeAway(d)}
      </div>
      {d.accounts && d.since && (
        <p className="realmid-signin__muted">
          since {day(d.since)}
          {d.directory_id && (
            <>
              {` · directory ${d.directory_id} `}
              <Button
                label={`Copy the directory ID of ${d.domain}`}
                onClick={() => void navigator.clipboard?.writeText(d.directory_id!).then(() => setNotice("Copied."), () => setNotice("Could not copy."))}
              >
                Copy
              </Button>
            </>
          )}
        </p>
      )}
      {organization && d.accounts && (
        counted(d.people, d.ready, d.with_password, d.to_clear) ? (
          <>
            <p>{people(d.people!)} · {d.ready} ready · {d.with_password} still {have(d.with_password!)} a password {showNotReady(d)}</p>
            {d.to_clear! > 0 && (
              <p>
                {d.to_clear === 1 ? "1 old sign-in" : `${d.to_clear} old sign-ins`} must be cleared{" "}
                <Button label={`Show old sign-ins at ${d.domain}`} onClick={() => show({ kind: "toClear", domain: d.domain })}>Show</Button>
              </p>
            )}
          </>
        ) : <p>{failedCount}</p>
      )}
      {organization && d.accounts === "company" && state.firebase_sign_in && (
        <p className="realmid-signin__warning">{firebaseText(names, state.available)}</p>
      )}
      {notes(d)}
    </li>
  );

  return card(
    <>
      <p className="realmid-signin__muted">
        {organization ? `Choose, for each of your domains, which accounts open ${org}.` : `Which accounts open ${org}, per domain.`}
      </p>
      {/* Always there, so that a screen reader hears it; without a text it takes no room. */}
      <p role="status" className={notice ? "realmid-signin__muted" : "realmid-signin__sr"}>{notice}</p>
      {organization && state.available.length === 0 && muted("Company accounts only is not available yet.")}
      {props.side !== "platform" && state.domains.length > 0 && muted(`Joining by domain is ${props.joiningByDomain ? "on" : "off"}`)}

      {state.domains.length === 0 && (
        <>
          {organization
            ? muted(`${org} has no domain yet. Add one under Domains; then you can choose who opens ${org} with an address there.`)
            : muted(`${org} has no domain yet.`)}
          {domainsHref && <a className="realmid-signin__button" href={domainsHref}>Go to Domains</a>}
        </>
      )}

      {waiting.map((d) => (
        <div key={d.domain} className="realmid-signin__waiting">
          <p>
            {d.domain} waits for you. Nobody can join through it yet.{" "}
            {counted(d.people) ? <>{people(d.people!)} {have(d.people!)} an address there. {showNotReady(d)}</> : failedCount}
          </p>
          <Button primary label={`Choose for ${d.domain}`} onClick={() => show({ kind: "choose", domain: d.domain })}>Choose</Button>
          {notes(d)}
        </div>
      ))}

      {lines.length > 0 && <ul className="realmid-signin__domains">{lines.map(line)}</ul>}

      {organization && m && state.domains.length > 0 && (
        counted(m.outside_address, m.no_address, m.exceptions) ? (
          <div>
            <p>
              {people(anotherWay)} can sign in another way:{" "}
              <Button label="Show who can sign in another way" onClick={() => show({ kind: "otherWays" })}>Show</Button>
            </p>
            <p className="realmid-signin__muted">
              {outsideText}, {m.no_address} without an address, {m.exceptions === 1 ? "1 exception" : `${m.exceptions} exceptions`}.
            </p>
          </div>
        ) : <p>{failedCount}</p>
      )}

      {organization && state.domains.length > 0 && (
        <div className="realmid-signin__exceptions">
          <div className="realmid-signin__domain-head">
            <strong>Exceptions</strong>
            {props.searchPeople && (
              <Button label="Add an exception" onClick={() => show({ kind: "addException" })}>Add</Button>
            )}
          </div>
          <PagedList
            list={exceptions}
            name="exceptions"
            textOf={(r) => r.name ?? r.user_id}
            keyOf={(r) => r.user_id}
            empty="Nobody is an exception."
            failure="We could not load the exceptions."
            row={(r) => {
              const name = r.name ?? r.user_id;
              return (
                <>
                  <span>
                    {r.other_ways === null ? `We could not read the other ways of ${name}.`
                      : r.other_ways.length === 0 ? `${name} has no other way in yet. Set a password first.`
                      : `${name} (${r.other_ways.map((w) => WAYS[w] ?? w).join(", ")})`}
                  </span>
                  <Button label={`Remove the exception of ${name}`} onClick={() => show({ kind: "removeException", row: r })}>Remove</Button>
                </>
              );
            }}
          />
        </div>
      )}

      {!organization && gone && (
        <p>
          Is {org}'s directory new, and can its owner not get in?{" "}
          <Button onClick={() => show({ kind: "ownerLink", from: gone.ended!.from })}>Clear the owner's old sign-in</Button>
        </p>
      )}

      {open?.kind === "choose" && props.side !== "platform" && (
        <Choose {...props} state={state} domain={open.domain} names={names} exceptions={exceptions} onClose={close} onDone={done} onChanged={() => { void reload(true); exceptions.reload(); }} />
      )}
      {open?.kind === "takeAway" && (
        <TakeAway {...props} state={state} domain={open.domain} names={names} onClose={close} onDone={done} onChanged={() => { void reload(true); exceptions.reload(); }} />
      )}
      {open?.kind === "notReady" && (
        <Dialog title="No fitting account yet" onClose={close}>
          <NotReady signIn={signIn} tenantId={tenantId} domain={open.domain} />
          {actions(<Button key="x" onClick={close}>Close</Button>)}
        </Dialog>
      )}
      {open?.kind === "toClear" && props.side !== "platform" && (
        <ToClear {...props} domain={open.domain} names={names} onClose={close} onCleared={() => void reload(true)} />
      )}
      {open?.kind === "otherWays" && <OtherWays signIn={signIn} tenantId={tenantId} onClose={close} />}
      {open?.kind === "addException" && props.side !== "platform" && props.searchPeople && (
        <AddException signIn={signIn} tenantId={tenantId} search={props.searchPeople} names={names} enrollHref={props.enrollHref} onClose={close} onDone={() => done()} />
      )}
      {open?.kind === "removeException" && (
        <RemoveException signIn={signIn} tenantId={tenantId} row={open.row} names={names} accessTokenMinutes={props.side === "platform" ? undefined : props.accessTokenMinutes} enrollHref={props.enrollHref} onClose={close} onDone={() => done()} />
      )}
      {open?.kind === "ownerLink" && props.side === "platform" && (
        <OwnerLink signIn={signIn} tenantId={tenantId} from={open.from} owner={props.ownerName} names={names} enrollHref={props.enrollHref} onClose={close} />
      )}
    </>,
  );
}

/* -------------------------------------------------- writes */

const provenText = (domain: string, n: Names) =>
  `Another organization has proven ${domain} by DNS. Nobody new can join ${n.org} through it. Members go on as before. If it is yours, contact ${n.platform}.`;

/** One write at a time, with the fresh code; a refusal is told inside the dialog. */
function useWrite(names: Names, domain: string, approvalAllowed = false, enrollHref?: string, lockedOut?: string) {
  const fresh = useFreshCode();
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const busy = useRef(false);
  async function write<T>(send: () => Promise<T>, after: (value: T) => void, refused?: (e: unknown) => void) {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    setFailure(null);
    try {
      const out = await fresh.run(send);
      if (out) after(out.value);
    } catch (e) {
      setFailure(e);
      refused?.(e);
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }
  const message = failure ? (
    <div role="alert">
      <p className="realmid-signin__error">
        {lockedOut && reasonOf(failure) === "locks_you_out" ? lockedOut : refusalText(failure, domain, names, approvalAllowed)}
      </p>
      {codeOf(failure) === "mfa_registration_required" && enrollHref && (
        <a className="realmid-signin__button" href={enrollHref}>Set up a second factor</a>
      )}
    </div>
  ) : null;
  const clear = () => setFailure(null);
  return { write, saving, message, prompt: fresh.prompt, failure, clear };
}

const actions = (...children: ReactNode[]) => <div className="realmid-signin__actions">{children}</div>;

/** The line about people at other domains, with their names. */
function ShutOut({ signIn, tenantId, domain, accounts, count }: {
  signIn: WhoCanOpenClient; tenantId: string; domain: string; accounts: WhoCanOpenAccounts | "none"; count: number;
}) {
  const [shown, setShown] = useState(false);
  const list = useAll(shown ? () => signIn.membersShutOut(tenantId, domain, accounts) : null, `${domain}:${accounts}:${shown}`);
  if (count <= 0) return null;
  return (
    <div className="realmid-signin__warning">
      <p>
        {people(count)} at your other domains would be shut out too, because the account they use belongs to {domain}.{" "}
        <Button label="Show the people shut out elsewhere" onClick={() => setShown(true)}>Show</Button>
      </p>
      {shown && (
        <PagedList list={list} name="people shut out" textOf={(r) => `${r.name ?? ""} ${r.address}`} keyOf={(r) => r.user_id}
          empty="Nobody." failure="We could not load this list." row={(r) => <span>{r.name ? `${r.name}, ${r.address}` : r.address}</span>} />
      )}
    </div>
  );
}

/** Her own domain stands on another domain's choice: said beside a lock-out. */
function ownDomainText(email: string | undefined, domain: string, state: WhoCanOpenState): string {
  const own = email?.split("@")[1]?.toLowerCase();
  const d = state.domains.find((x) => x.domain === own);
  if (!d?.accounts || own === domain) return "";
  return `Your own domain, ${own}, accepts ${providerWord(d.accounts)} accounts of ${domain} only as long as ${domain} accepts them.`;
}

type OrganizationProps = Extract<WhoCanOpenProps, { side?: "organization" }>;

type Asked =
  | { kind: "none" }
  | { kind: "loading" }
  | { kind: "ok"; preview: WhoCanOpenPreview }
  | { kind: "failed"; error: unknown };

/** Asks what a choice would do; a late answer for an earlier pick is dropped. */
function usePreview(signIn: WhoCanOpenClient, tenantId: string, domain: string) {
  const [asked, setAsked] = useState<Asked>({ kind: "none" });
  const latest = useRef(0);
  const ask = useCallback(async (accounts: WhoCanOpenAccounts | "none") => {
    const mine = ++latest.current;
    setAsked({ kind: "loading" });
    try {
      const preview = await signIn.preview(tenantId, domain, accounts);
      if (mine === latest.current) setAsked({ kind: "ok", preview });
    } catch (error) {
      if (mine === latest.current) setAsked({ kind: "failed", error });
    }
  }, [signIn, tenantId, domain]);
  return { asked, ask };
}

/** The new preview already says what refused the save. */
function saidByPreview(asked: Asked, failure: unknown): boolean {
  const reason = reasonOf(failure);
  if (asked.kind === "failed") return !!reason && reasonOf(asked.error) === reason;
  return asked.kind === "ok" && !!asked.preview.locks_you_out && (reason === "locks_you_out" || reason === "sign_in_again");
}

function Choose(props: OrganizationProps & {
  state: WhoCanOpenState; domain: string; names: Names; exceptions: Loaded<WhoCanOpenException>;
  onClose: () => void; onDone: (next: WhoCanOpenState) => void; onChanged: () => void;
}) {
  const { signIn, tenantId, domain, names, state, joiningByDomain } = props;
  const { realm } = useRealm();
  const user = realm.getState().user;
  const me = props.currentUserId ?? user?.id;
  const [accounts, setAccounts] = useState<WhoCanOpenAccounts | null>(null);
  // The names asked for, always for the choice that is picked.
  const [shown, setShown] = useState<"people" | "ways" | "toClear" | null>(null);
  const { asked, ask } = usePreview(signIn, tenantId, domain);
  const radio = useDomId("realmid-signin-choice");
  const w = useWrite(names, domain, props.approvalAllowed, props.enrollHref);
  const pick = (a: WhoCanOpenAccounts) => { w.clear(); setShown(null); setAccounts(a); void ask(a); };
  const again = () => { if (accounts) void ask(accounts); };

  const addMe = me ? (
    <Button
      disabled={w.saving}
      onClick={() => void w.write(() => signIn.addException(tenantId, me), () => { props.onChanged(); setShown(null); again(); })}
    >
      Add me as an exception
    </Button>
  ) : null;

  let body: ReactNode = null;
  let confirm: ReactNode = null;
  if (asked.kind === "loading") body = <p className="realmid-signin__muted" role="status" aria-busy="true">Counting…</p>;
  if (asked.kind === "failed") {
    const lockout = reasonOf(asked.error) === "locks_you_out" || reasonOf(asked.error) === "sign_in_again";
    body = (
      <div role="alert">
        <p className="realmid-signin__error">{refusalText(asked.error, domain, names, props.approvalAllowed ?? false)}</p>
        {lockout && addMe}
        {codeOf(asked.error) !== "directory_not_available" && <Button onClick={again}>Try again</Button>}
      </div>
    );
  }
  if (asked.kind === "ok" && accounts) {
    const p = asked.preview;
    const m = state.members;
    const word = providerWord(accounts);
    const countsOk = counted(p.people, p.ready, p.with_password, p.to_clear, p.shut_out_elsewhere, p.other_ways)
      && !!m && counted(m.outside_address, m.no_address, m.exceptions);
    if (!countsOk) {
      body = (
        <div role="alert">
          <p className="realmid-signin__error">{COUNT_FAILED}</p>
          <Button onClick={() => { props.onChanged(); again(); }}>Try again</Button>
        </div>
      );
    } else {
      const nobodyReady = p.people > 0 && p.ready === 0;
      const myAddressHere = user?.email?.toLowerCase().endsWith(`@${domain}`);
      const excepted = props.exceptions.rows?.some((r) => r.user_id === me);
      const own = ownDomainText(user?.email, domain, state);
      body = (
        <>
          <p>{accounts === "company" ? "Any Google or Microsoft company account." : `Only ${word} accounts of your company.`}</p>
          <p>
            {people(p.people)} {have(p.people)} an address there: {p.ready} {p.ready === 1 ? "is" : "are"} ready, {p.with_password} {p.with_password === 1 ? "uses" : "use"} a password.{" "}
            <Button label={`Show the people at ${domain}`} onClick={() => setShown("people")}>Show</Button>
          </p>
          {shown === "people" && (
            <>
              <p><strong>No fitting account yet</strong></p>
              <NotReady key={accounts} signIn={signIn} tenantId={tenantId} domain={domain} accounts={accounts} />
            </>
          )}
          {nobodyReady && (
            <p className="realmid-signin__warning">
              None of these {people(p.people)} has used {accounts === "company" ? "a company account" : `a ${word} account of your company`} here yet. If your company has none, do not choose: they could not open {names.org} any more.
            </p>
          )}
          <p>Their passwords, codes and passkeys stop opening {names.org} {tokenTime(names, props.accessTokenMinutes)}.</p>
          <p>
            {props.provenElsewhere?.includes(domain) ? provenText(domain, names)
              : joiningByDomain ? `From now on people with such an address can join ${names.org} by themselves.`
              : `Joining by domain is off for ${names.org}.`}
          </p>
          <p>Their other organizations do not change. API keys go on.</p>
          <p>
            {people(p.other_ways!)} can still sign in another way.{" "}
            {m.exceptions === 1 ? "1 exception." : `${m.exceptions} exceptions.`}{" "}
            <Button label="Show who can still sign in another way" onClick={() => setShown("ways")}>Show</Button>
          </p>
          {shown === "ways" && <Ways key={accounts} signIn={signIn} tenantId={tenantId} domain={domain} accounts={accounts} />}
          {p.to_clear! > 0 && (
            <p>
              {p.to_clear === 1 ? "1 old sign-in" : `${p.to_clear} old sign-ins`} must be cleared afterwards.{" "}
              <Button label="Show the old sign-ins to clear afterwards" onClick={() => setShown("toClear")}>Show</Button>
            </p>
          )}
          {shown === "toClear" && <ToClearAfter key={accounts} signIn={signIn} tenantId={tenantId} domain={domain} accounts={accounts} />}
          {myAddressHere && !excepted && (
            <p className="realmid-signin__warning">
              If {accounts === "company" ? "Google or Microsoft" : word} cannot be reached, you are locked out too. Only {names.platform} can then take this away.
            </p>
          )}
          {accounts === "google" && <p>Does your company use more than one domain at Google? Add its main domain too, and choose there first.</p>}
          <ShutOut signIn={signIn} tenantId={tenantId} domain={domain} accounts={accounts} count={p.shut_out_elsewhere} />
          {p.locks_you_out && (
            <div role="alert">
              <p className="realmid-signin__error">{lockoutText(p.reason ?? "locks_you_out", names)}</p>
              {own && <p className="realmid-signin__error">{own}</p>}
              {addMe}
            </div>
          )}
        </>
      );
      if (!p.locks_you_out) {
        confirm = (
          <Button
            primary
            confirm
            danger={nobodyReady}
            disabled={w.saving}
            onClick={() => void w.write(
              () => signIn.setDomain(tenantId, domain, { accounts, directoryId: p.directory_id }),
              props.onDone,
              // Something changed since the preview: ask again, so that the buttons follow.
              (e) => { if (codeOf(e) === "directory_not_available") again(); },
            )}
          >
            {nobodyReady ? `Shut out ${people(p.people)} until they use such an account` : "Yes, choose this"}
          </Button>
        );
      }
    }
  }

  return (
    <Dialog title={`Who may open ${names.org} with an address at ${domain}?`} onClose={props.onClose}>
      <fieldset className="realmid-signin__choices" disabled={w.saving}>
        <legend className="realmid-signin__sr">Accounts</legend>
        {state.available.map((a) => (
          <Fragment key={a}>
            <label>
              <input type="radio" name={radio} value={a} checked={accounts === a} onChange={() => pick(a)} /> {choiceLabel(a, names)}
            </label>
            {a === "company" && state.firebase_sign_in && <p className="realmid-signin__warning">{firebaseText(names, state.available)}</p>}
          </Fragment>
        ))}
      </fieldset>
      {body}
      {saidByPreview(asked, w.failure) ? null : w.message}
      {w.prompt}
      {actions(<Fragment key="c">{confirm}</Fragment>, <Button key="x" onClick={props.onClose}>Cancel</Button>)}
    </Dialog>
  );
}

function TakeAway(props: WhoCanOpenProps & {
  state: WhoCanOpenState; domain: string; names: Names;
  onClose: () => void; onDone: (next: WhoCanOpenState) => void; onChanged: () => void;
}) {
  const { signIn, tenantId, domain, names, state } = props;
  const platform = props.side === "platform";
  const { realm } = useRealm();
  const user = realm.getState().user;
  const me = props.side === "platform" ? undefined : (props.currentUserId ?? user?.id);
  const { asked, ask } = usePreview(signIn, tenantId, domain);
  const w = useWrite(names, domain, false, props.enrollHref);
  // The preview belongs to the organization's side.
  useEffect(() => { if (!platform) void ask("none"); }, [platform, ask]);
  const others = state.domains.filter((d) => d.domain !== domain && d.accounts).map((d) => d.domain);
  const p = asked.kind === "ok" ? asked.preview : undefined;
  const countsOk = !!p && counted(p.people, p.shut_out_elsewhere);
  const ready = platform || (countsOk && !p!.locks_you_out);
  const addMe = me ? (
    <Button disabled={w.saving} onClick={() => void w.write(() => signIn.addException(tenantId, me), () => { props.onChanged(); void ask("none"); })}>
      Add me as an exception
    </Button>
  ) : null;

  return (
    <Dialog title={`Take away the choice for ${domain}`} onClose={props.onClose}>
      {platform ? (
        <>
          <p>Let people with an address at {domain} into {names.org} any way they like again? {names.org}'s owner gets an email, and it is written in {names.org}'s log.</p>
          {others.length > 0 && <p>Whoever also has an address at {anyOf(others)} still needs an account that fits the choice there.</p>}
        </>
      ) : (
        <p>
          Let people with an address at {domain} into {names.org} any way they like again? They can then also use passwords and private accounts that are linked to them. Nobody can join through {domain} until you choose again.
        </p>
      )}
      {asked.kind === "loading" && <p className="realmid-signin__muted" role="status" aria-busy="true">Counting…</p>}
      {asked.kind === "failed" && (
        <div role="alert">
          <p className="realmid-signin__error">{refusalText(asked.error, domain, names, false)}</p>
          <Button onClick={() => void ask("none")}>Try again</Button>
        </div>
      )}
      {p && !countsOk && (
        <div role="alert">
          <p className="realmid-signin__error">{COUNT_FAILED}</p>
          <Button onClick={() => void ask("none")}>Try again</Button>
        </div>
      )}
      {p && countsOk && (
        <>
          <ShutOut signIn={signIn} tenantId={tenantId} domain={domain} accounts="none" count={p.shut_out_elsewhere} />
          {p.locks_you_out && (
            <div role="alert">
              <p className="realmid-signin__error">{lockoutText(p.reason ?? "locks_you_out", names)}</p>
              {ownDomainText(user?.email, domain, state) && <p className="realmid-signin__error">{ownDomainText(user?.email, domain, state)}</p>}
              {addMe}
            </div>
          )}
        </>
      )}
      {saidByPreview(asked, w.failure) ? null : w.message}
      {w.prompt}
      {actions(
        ready ? (
          <Button key="c" primary confirm danger disabled={w.saving} onClick={() => void w.write(
            () => signIn.removeChoice(tenantId, domain),
            props.onDone,
            (e) => { if (!platform && codeOf(e) === "directory_not_available") void ask("none"); },
          )}>
            Take away
          </Button>
        ) : null,
        <Button key="x" onClick={props.onClose}>Cancel</Button>,
      )}
    </Dialog>
  );
}

const providerName = (m: string) => (m === "google" ? "Google" : m === "microsoft" ? "Microsoft" : m);

interface Clearing {
  userId: string;
  contactId: string;
  method: string;
  who: string;
}

/** The yes for one person, with a write and a code of its own: leaving it cancels both. */
function ConfirmClear({ tenantId, domain, names, users, target, enrollHref, onBack, onCleared }: {
  tenantId: string; domain: string; names: Names; users?: WhoCanOpenUsers; target: Clearing;
  enrollHref?: string; onBack: () => void; onCleared: () => void;
}) {
  const w = useWrite(names, domain, false, enrollHref);
  const { who, method } = target;
  return (
    <>
      <p>
        Clear {who}'s old {providerName(method)} sign-in? {who} is signed out of all organizations at {names.platform}. The old account can never be used for this address again. Every other sign-in on this address ends too and must be made again. Passkeys and a password made since then are deleted. <strong>All their personal API keys for {names.org} end.</strong> Then they sign in with their work account.
      </p>
      {w.message}
      {w.prompt}
      {actions(
        <Button
          key="c"
          primary
          confirm
          danger
          disabled={w.saving}
          onClick={() => void w.write(
            () => users!.delinkContact(tenantId, target.userId, target.contactId, { reason: "not_this_person", method }),
            onCleared,
          )}
        >
          Clear old sign-in
        </Button>,
        <Button key="x" onClick={onBack}>Cancel</Button>,
      )}
    </>
  );
}

function ToClear(props: OrganizationProps & { domain: string; names: Names; onClose: () => void; onCleared: () => void }) {
  const { signIn, tenantId, domain, users } = props;
  const [asking, setAsking] = useState<Clearing | null>(null);
  const list = useAll(() => signIn.membersToClear(tenantId, { domain }), domain);

  return (
    <Dialog title={`Old sign-ins at ${domain}`} onClose={props.onClose}>
      {asking ? (
        <ConfirmClear
          key={`${asking.userId}:${asking.contactId}:${asking.method}`}
          {...props}
          target={asking}
          onBack={() => setAsking(null)}
          onCleared={() => { setAsking(null); list.reload(); props.onCleared(); }}
        />
      ) : (
        <>
          <PagedList
            list={list}
            name="old sign-ins"
            textOf={(r) => `${r.name ?? ""} ${r.address}`}
            keyOf={(r) => `${r.user_id}:${r.contact_id}:${r.method}`}
            empty="Nobody. No old sign-in stands in the way."
            failure="We could not load this list."
            row={(r) => {
              const who = r.name ?? r.address;
              return (
                <>
                  <span>{who}, {r.address}, old {providerName(r.method)} sign-in</span>
                  {r.account === "not_known" ? (
                    <span className="realmid-signin__muted">We do not know yet. Wait until they have signed in once.</span>
                  ) : users && (
                    <Button label={`Clear old sign-in of ${who}`} onClick={() => setAsking({ userId: r.user_id, contactId: r.contact_id, method: r.method, who })}>
                      Clear old sign-in
                    </Button>
                  )}
                </>
              );
            }}
          />
          {actions(<Button key="x" onClick={props.onClose}>Close</Button>)}
        </>
      )}
    </Dialog>
  );
}

const WHY = { exception: "exception", no_choice: "nothing chosen for", outside_address: "address outside your domains", no_address: "without an address" };
const wayRow = (r: WhoCanOpenOtherWay) => <span>{r.name ?? r.user_id}: {WHY[r.why] ?? r.why}{r.why === "no_choice" ? ` ${r.domain}` : ""}</span>;

type NamesAfter = { signIn: WhoCanOpenClient; tenantId: string; domain: string; accounts: WhoCanOpenAccounts };

/** The people behind "people" minus "ready" of a domain, as it is or after a choice. */
function NotReady({ signIn, tenantId, domain, accounts }: Omit<NamesAfter, "accounts"> & { accounts?: WhoCanOpenAccounts }) {
  const list = useAll<WhoCanOpenNotReady>(
    () => (accounts ? signIn.membersNotReady(tenantId, domain, { accounts }) : signIn.membersNotReady(tenantId, domain)),
    `${domain}:${accounts}`,
  );
  const said = (r: WhoCanOpenNotReady) =>
    [r.name, r.address, r.exception ? "exception, gets in as before" : r.with_password ? "has a password" : "has not signed in with a company account yet"]
      .filter(Boolean).join(", ");
  return (
    <PagedList list={list} name="people without a fitting account" textOf={(r) => `${r.name ?? ""} ${r.address}`} keyOf={(r) => r.user_id}
      empty="Everybody has a fitting account." failure="We could not load this list." row={(r) => <span>{said(r)}</span>} />
  );
}

function Ways({ signIn, tenantId, domain, accounts }: NamesAfter) {
  const list = useAll(() => signIn.membersWithOtherWays(tenantId, { domain, accounts }), `${domain}:${accounts}`);
  return (
    <PagedList list={list} name="people with another way in" textOf={(r) => `${r.name ?? ""} ${r.domain ?? ""}`} keyOf={(r) => r.user_id}
      empty="Nobody." failure="We could not load this list." row={wayRow} />
  );
}

/** Names only: an old sign-in is cleared once the choice is made. */
function ToClearAfter({ signIn, tenantId, domain, accounts }: NamesAfter) {
  const list = useAll(() => signIn.membersToClear(tenantId, { domain, accounts }), `${domain}:${accounts}`);
  return (
    <PagedList list={list} name="old sign-ins" textOf={(r) => `${r.name ?? ""} ${r.address}`} keyOf={(r) => `${r.user_id}:${r.contact_id}:${r.method}`}
      empty="Nobody. No old sign-in stands in the way." failure="We could not load this list."
      row={(r) => <span>{r.name ?? r.address}, {r.address}, old {providerName(r.method)} sign-in</span>} />
  );
}

function OtherWays({ signIn, tenantId, onClose }: { signIn: WhoCanOpenClient; tenantId: string; onClose: () => void }) {
  const list = useAll(() => signIn.membersWithOtherWays(tenantId), tenantId);
  return (
    <Dialog title="Who can sign in another way" onClose={onClose}>
      <PagedList
        list={list}
        name="people with another way in"
        textOf={(r) => `${r.name ?? ""} ${r.domain ?? ""}`}
        keyOf={(r) => r.user_id}
        empty="Nobody."
        failure="We could not load this list."
        row={wayRow}
      />
      {actions(<Button key="x" onClick={onClose}>Close</Button>)}
    </Dialog>
  );
}

function AddException({ signIn, tenantId, search, names, enrollHref, onClose, onDone }: {
  signIn: WhoCanOpenClient; tenantId: string; names: Names; enrollHref?: string; onClose: () => void; onDone: () => void;
  search: (query: string) => Promise<Array<{ id: string; name?: string; email?: string }>>;
}) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Array<{ id: string; name?: string; email?: string }> | "failed" | null>(null);
  const latest = useRef(0);
  const w = useWrite(names, "", false, enrollHref);
  const ask = async (q: string) => {
    setQuery(q);
    const mine = ++latest.current;
    if (!q.trim()) { setFound(null); return; }
    try {
      const rows = await search(q.trim());
      if (mine === latest.current) setFound(rows);
    } catch {
      if (mine === latest.current) setFound("failed");
    }
  };
  return (
    <Dialog title="Add an exception" onClose={onClose}>
      <p>An exception may open {names.org} in any way that already works for them.</p>
      <input type="search" className="realmid-signin__search" aria-label="Search for a person" placeholder="Name or address" value={query} onChange={(e) => void ask(e.target.value)} />
      {found === "failed" && <p className="realmid-signin__error" role="alert">We could not search. Try again.</p>}
      {Array.isArray(found) && found.length === 0 && <p className="realmid-signin__muted">Nobody matches.</p>}
      {Array.isArray(found) && found.length > 0 && (
        <ul className="realmid-signin__list">
          {found.slice(0, 10).map((r) => {
            const who = r.name ?? r.email ?? r.id;
            return (
              <li key={r.id} className="realmid-signin__row">
                <span>{r.email && r.name ? `${r.name}, ${r.email}` : who}</span>
                <Button label={`Add ${who}`} disabled={w.saving} onClick={() => void w.write(() => signIn.addException(tenantId, r.id), onDone)}>Add</Button>
              </li>
            );
          })}
        </ul>
      )}
      {w.message}
      {w.prompt}
      {actions(<Button key="x" onClick={onClose}>Cancel</Button>)}
    </Dialog>
  );
}

function RemoveException({ signIn, tenantId, row, names, accessTokenMinutes, enrollHref, onClose, onDone }: {
  signIn: WhoCanOpenClient; tenantId: string; row: WhoCanOpenException; names: Names; accessTokenMinutes?: number; enrollHref?: string; onClose: () => void; onDone: () => void;
}) {
  const w = useWrite(names, "", false, enrollHref, OWN_EXCEPTION_NEEDED(names));
  const who = row.name ?? row.user_id;
  const when = tokenTime(names, accessTokenMinutes);
  return (
    <Dialog title={`Remove the exception of ${who}?`} onClose={onClose}>
      <p>{when[0]!.toUpperCase() + when.slice(1)}, {who} opens {names.org} only with an account that meets the choice of their domain.</p>
      {w.message}
      {w.prompt}
      {actions(
        <Button key="c" primary confirm disabled={w.saving} onClick={() => void w.write(() => signIn.removeException(tenantId, row.user_id), onDone)}>Remove</Button>,
        <Button key="x" onClick={onClose}>Cancel</Button>,
      )}
    </Dialog>
  );
}

function OwnerLink({ signIn, tenantId, from, owner, names, enrollHref, onClose }: {
  signIn: WhoCanOpenClient; tenantId: string; from: string; owner?: string; names: Names; enrollHref?: string; onClose: () => void;
}) {
  const [result, setResult] = useState<{ status: string; owner_notified?: boolean } | null>(null);
  const w = useWrite(names, "", false, enrollHref);
  const who = owner ?? "the owner";
  const Who = owner ?? "The owner";
  const provider = from === "company" ? "Google or Microsoft" : providerWord(from);
  return (
    <Dialog title={`Clear ${who}'s old ${provider} sign-in for ${names.org}?`} onClose={onClose}>
      {result ? (
        <div role="status">
          <p>{result.status === "cleared" ? `Cleared. Ask ${who} to sign in with their new account.` : `${Who} has no old ${provider} sign-in at ${names.org}'s domains.`}</p>
          {result.owner_notified === false && <p className="realmid-signin__error">We could not email {names.org}'s owner. Tell them yourself.</p>}
        </div>
      ) : (
        <p>
          Do this only when {names.org} has moved to a new {provider} directory. The old account can never be used for their address again. Every other sign-in on this address ends too{from === "microsoft" ? ", Google for example," : ""} and must be made again. Passkeys and a password made since then are deleted. All their personal API keys for {names.org} end. Then they sign in with their new account. They get an email, and it is written in {names.org}'s log.
        </p>
      )}
      {w.message}
      {w.prompt}
      {actions(
        result ? null : (
          <Button key="c" primary confirm danger disabled={w.saving} onClick={() => void w.write(() => signIn.clearOwnerLink(tenantId), setResult)}>
            Clear the old sign-in
          </Button>
        ),
        <Button key="x" onClick={onClose}>{result ? "Close" : "Cancel"}</Button>,
      )}
    </Dialog>
  );
}
