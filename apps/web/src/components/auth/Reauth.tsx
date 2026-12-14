"use client";

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import content from "@/components/admin/content.module.css";
import type { ReauthDict } from "@/i18n/types";
import { callApi } from "@/lib/client-api";

/** True when the API refused only because the session needs a fresh authenticator code. */
export function needsReauth(res: { ok: boolean; status: number; fields?: Record<string, string[]> }): boolean {
  return !res.ok && res.status === 403 && res.fields?.["reauth"]?.[0] === "reauth_required";
}

/**
 * Sensitive admin actions need an authenticator code from the last 10 minutes. `guard` runs the
 * action; if the API asks for re-confirmation it opens this prompt, then runs the action once more.
 */
export function useReauth(labels: ReauthDict): { guard: <T extends { ok: boolean; status: number; fields?: Record<string, string[]> }>(run: () => Promise<T>) => Promise<T | null>; prompt: ReactNode } {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const resolverRef = useRef<((confirmed: boolean) => void) | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const id = useId();

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      inputRef.current?.focus();
    } else if (!open && d.open) d.close();
  }, [open]);

  const finish = (confirmed: boolean) => {
    setOpen(false);
    resolverRef.current?.(confirmed);
    resolverRef.current = null;
  };

  const guard = useCallback(async <T extends { ok: boolean; status: number; fields?: Record<string, string[]> }>(run: () => Promise<T>): Promise<T | null> => {
    const first = await run();
    if (!needsReauth(first)) return first;
    setCode("");
    setError(null);
    setOpen(true);
    const confirmed = await new Promise<boolean>((resolve) => { resolverRef.current = resolve; });
    return confirmed ? run() : null;
  }, []);

  async function confirm() {
    if (!/^\d{6}$/.test(code.trim())) {
      setError(labels.wrong);
      inputRef.current?.focus();
      return;
    }
    setBusy(true);
    const res = await callApi("POST", "/auth/reauth", { code: code.trim() });
    setBusy(false);
    if (res.ok) { finish(true); return; }
    setError(res.code === "unauthenticated" ? labels.sessionEnded : res.fields["code"] ? labels.wrong : labels.failed);
    setCode("");
    inputRef.current?.focus();
  }

  const prompt = (
    <dialog ref={dialogRef} aria-labelledby={`${id}-title`} onCancel={(e) => { e.preventDefault(); finish(false); }} className={content.dialog}>
      <form method="dialog" noValidate onSubmit={(e) => { e.preventDefault(); void confirm(); }} className={content.editor}>
        <h2 id={`${id}-title`}>{labels.title}</h2>
        <p className={content.hint}>{labels.lead}</p>
        <div className={content.field}>
          <label htmlFor={`${id}-code`} className={content.label}>{labels.code}</label>
          <input ref={inputRef} id={`${id}-code`} className={content.input} value={code} inputMode="numeric" autoComplete="one-time-code" maxLength={6} dir="ltr" aria-invalid={error ? true : undefined} aria-describedby={`${id}-msg`} onChange={(e) => { setCode(e.currentTarget.value.replace(/\D/g, "")); setError(null); }} />
          <p id={`${id}-msg`} className={error ? content.error : content.hint} aria-live="polite">{error ?? ""}</p>
        </div>
        <div className={content.confirmRow}>
          <button type="submit" className="btn btn-primary" aria-busy={busy || undefined}>{busy ? labels.confirming : labels.confirm}</button>
          <button type="button" className="btn btn-secondary" onClick={() => { finish(false); }}>{labels.cancel}</button>
        </div>
      </form>
    </dialog>
  );
  return { guard, prompt };
}
