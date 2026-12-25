/** The dialog, the paged list and the fresh-code prompt of `<WhoCanOpen/>`. */

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { useRealm } from "./index.js";
import { codeOf, reasonOf } from "./whoCanOpenText.js";

let ids = 0;
export function useDomId(prefix: string): string {
  const ref = useRef("");
  if (!ref.current) ref.current = `${prefix}-${++ids}`;
  return ref.current;
}

export function Button(props: {
  children: ReactNode;
  onClick?: () => void;
  label?: string;
  primary?: boolean;
  disabled?: boolean;
  confirm?: boolean;
  /** Takes something away or shuts people out: the main button in the danger colour. */
  danger?: boolean;
  type?: "button" | "submit";
}) {
  return (
    <button
      type={props.type ?? "button"}
      className={`realmid-signin__button${props.primary ? " realmid-signin__button--primary" : ""}${props.danger ? " realmid-signin__button--danger" : ""}`}
      aria-label={props.label}
      aria-busy={props.disabled && props.confirm ? "true" : undefined}
      data-confirm={props.confirm ? "true" : undefined}
      disabled={props.disabled}
      onClick={props.onClick}
    >
      {props.children}
    </button>
  );
}

const FOCUSABLE = "button:not([disabled]), input:not([disabled]), a[href]";

const isRadio = (e: Element | null): e is HTMLInputElement => !!e && (e as HTMLInputElement).type === "radio";

/** What Tab stops at, as a browser does it: nothing in a locked group, one stop per radio group. */
function tabStops(root: HTMLElement): HTMLElement[] {
  const all = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((e) => !e.closest("fieldset[disabled]"));
  return all.filter((e) => {
    if (!isRadio(e)) return true;
    const group = all.filter((o): o is HTMLInputElement => isRadio(o) && o.name === e.name);
    return e === (group.find((o) => o.checked) ?? group[0]);
  });
}

/** A modal dialog: named by its title, takes the focus, keeps Tab inside, closes on Escape, gives the focus back. */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const id = useDomId("realmid-signin-title");
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const card = ref.current?.closest("section");
    ref.current?.focus();
    // A write may have taken the opener away; the card's heading is where the person then is.
    return () => { (opener?.isConnected ? opener : card?.querySelector<HTMLElement>("h2"))?.focus(); };
  }, []);
  // What had the focus may be gone after a render; keys must still reach the dialog.
  useEffect(() => {
    if (ref.current && !ref.current.contains(document.activeElement)) ref.current.focus();
  });
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") { e.stopPropagation(); onClose(); return; }
    if (e.key !== "Tab") return;
    const items = ref.current ? tabStops(ref.current) : [];
    const edge = e.shiftKey ? items[0] : items[items.length - 1];
    if (document.activeElement === edge || document.activeElement === ref.current) {
      e.preventDefault();
      (e.shiftKey ? items[items.length - 1] : items[0])?.focus();
    }
  };
  return (
    <div className="realmid-signin__overlay">
      <div ref={ref} className="realmid-signin__dialog" role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1} onKeyDown={onKeyDown}>
        <h3 id={id} className="realmid-signin__dialog-title">{title}</h3>
        {children}
      </div>
    </div>
  );
}

export interface Loaded<T> {
  rows?: T[];
  failed: boolean;
  reload: () => void;
}

/** Reads a whole list, so that the search looks at everybody. A page that fails fails the list. */
export function useAll<T>(source: (() => AsyncIterable<T>) | null, key: string): Loaded<T> {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{ key: string; rows?: T[]; failed: boolean }>({ key, failed: false });
  const ref = useRef(source);
  ref.current = source;
  useEffect(() => {
    let gone = false;
    const read = ref.current;
    if (!read) return;
    (async () => {
      const rows: T[] = [];
      for await (const row of read()) rows.push(row);
      if (!gone) setResult({ key, rows, failed: false });
    })().catch(() => { if (!gone) setResult({ key, failed: true }); });
    return () => { gone = true; };
  }, [key, version]);
  const current = result.key === key ? result : { rows: undefined, failed: false };
  return {
    rows: current.rows,
    failed: current.failed,
    reload: () => { setResult({ key, failed: false }); setVersion((v) => v + 1); },
  };
}

const rowsFor = (height: number) => Math.max(4, Math.min(10, Math.floor((height - 360) / 44)));

/** 4 to 10 rows as the window allows, "1–10 of 120", Previous and Next, a search over every row. */
export function PagedList<T>({ list, name, textOf, keyOf, row, empty, failure }: {
  list: Loaded<T>;
  name: string;
  textOf: (r: T) => string;
  keyOf: (r: T, i: number) => string;
  row: (r: T) => ReactNode;
  empty: string;
  failure: string;
}) {
  const [query, setQuery] = useState("");
  const [start, setStart] = useState(0);
  const [size, setSize] = useState(() => rowsFor(window.innerHeight));
  useEffect(() => {
    const resize = () => setSize(rowsFor(window.innerHeight));
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  if (list.failed) {
    return (
      <div role="alert">
        <p className="realmid-signin__error">{failure}</p>
        <Button onClick={list.reload}>Try again</Button>
      </div>
    );
  }
  if (!list.rows) return <p className="realmid-signin__muted" aria-busy="true">Loading…</p>;
  if (list.rows.length === 0) return <p className="realmid-signin__muted">{empty}</p>;
  const needle = query.trim().toLowerCase();
  const found = needle ? list.rows.filter((r) => textOf(r).toLowerCase().includes(needle)) : list.rows;
  const from = Math.min(start, Math.max(0, found.length - 1));
  const shown = found.slice(from, from + size);
  return (
    <div>
      <input
        type="search"
        className="realmid-signin__search"
        aria-label={`Search ${name}`}
        placeholder="Search"
        value={query}
        onChange={(e) => { setQuery(e.target.value); setStart(0); }}
      />
      {found.length === 0 ? <p className="realmid-signin__muted">Nobody matches.</p> : (
        <>
          <ul className="realmid-signin__list" aria-label={name}>
            {shown.map((r, i) => <li key={keyOf(r, from + i)} className="realmid-signin__row">{row(r)}</li>)}
          </ul>
          <div className="realmid-signin__pager">
            <span role="status">{`${from + 1}–${from + shown.length} of ${found.length}`}</span>
            <Button disabled={from === 0} onClick={() => setStart(Math.max(0, from - size))}>Previous</Button>
            <Button disabled={from + size >= found.length} onClick={() => setStart(from + size)}>Next</Button>
          </div>
        </>
      )}
    </div>
  );
}

interface Pending {
  token: string;
  methods: string[];
  answer: (verified: boolean) => void;
}

/**
 * Runs a write. When it asks for a fresh second factor, `prompt` collects the code, verifies it, and the
 * same write is sent once more. Resolves `undefined` when the person cancels.
 */
export function useFreshCode() {
  const { realm } = useRealm();
  const [pending, setPending] = useState<Pending | null>(null);
  const [code, setCode] = useState("");
  const [wrong, setWrong] = useState<"code" | "other" | null>(null);
  const [verifying, setVerifying] = useState(false);
  const challengeReason = useRef("");
  // Closing what asked for the code cancels the write: nothing is sent again after that.
  const gone = useRef(false);
  const open = useRef<Pending["answer"] | null>(null);
  useEffect(() => {
    gone.current = false;
    return () => { gone.current = true; open.current?.(false); };
  }, []);

  async function run<T>(write: () => Promise<T>): Promise<{ value: T } | undefined> {
    try {
      return { value: await write() };
    } catch (e) {
      const details = (e as { details?: Record<string, unknown> }).details ?? {};
      const token = details["mfa_challenge_token"];
      if (codeOf(e) !== "mfa_required" || typeof token !== "string" || !token) throw e;
      const methods = Array.isArray(details["methods"]) ? (details["methods"] as string[]) : ["totp"];
      if (gone.current) return undefined;
      const verified = await new Promise<boolean>((answer) => {
        open.current = answer;
        setCode("");
        setWrong(null);
        setPending({ token, methods, answer });
        challengeReason.current = reasonOf(e);
      });
      setPending(null);
      return verified ? { value: await write() } : undefined;
    }
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!pending || verifying || !code.trim()) return;
    setVerifying(true);
    setWrong(null);
    try {
      await realm.device.completeStepUp(
        { kind: "verify", challengeToken: pending.token, methods: pending.methods, reason: challengeReason.current, maxAgeSeconds: 0 },
        code.trim(),
      );
      pending.answer(true);
    } catch (e) {
      setWrong(codeOf(e) === "mfa_failed" ? "code" : "other");
    } finally {
      setVerifying(false);
    }
  };

  const prompt = !pending ? null : (
    <form className="realmid-signin__code" aria-label="Confirm it's you" onSubmit={submit}>
      {pending.methods.includes("totp") ? (
        <>
          <label>
            Enter the code from your authenticator app{" "}
            <input type="text" inputMode="numeric" autoComplete="one-time-code" autoFocus value={code} onChange={(e) => setCode(e.target.value)} />
          </label>
          {wrong && (
            <p className="realmid-signin__error" role="alert">
              {wrong === "code" ? "That code didn't work. Try again." : "Something went wrong. Try again."}
            </p>
          )}
          <Button type="submit" primary disabled={verifying || !code.trim()}>Confirm code</Button>
        </>
      ) : (
        <p className="realmid-signin__error" role="alert">This needs your passkey, which this page cannot ask for.</p>
      )}
      <Button onClick={() => pending.answer(false)}>Cancel code</Button>
    </form>
  );

  return { run, prompt };
}
