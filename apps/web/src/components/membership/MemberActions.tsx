"use client";

import { MEMBER_REASON_MAX, type AdminMember } from "@as/contracts";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import content from "@/components/admin/content.module.css";
import type { MembersDict } from "@/i18n/types";
import { callApi } from "@/lib/client-api";
import styles from "./membership.module.css";

type Action = "suspend" | "reinstate" | "extend" | "reissue";
type ErrorKey = keyof MembersDict["errors"];

/**
 * Suspend, reinstate, extend and reissue. Each opens an inline form with its consequence and a
 * required reason, and names the version it was made from, so a stale page can't overwrite a change.
 */
export function MemberActions({ member, dict }: { member: AdminMember; dict: MembersDict }) {
  const a = dict.admin;
  const router = useRouter();
  const [mode, setMode] = useState<Action | null>(null);
  const [reason, setReason] = useState("");
  const [until, setUntil] = useState("");
  const [error, setError] = useState<{ field: "reason" | "until" | "form"; key: ErrorKey } | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const reasonId = useId();
  const untilId = useId();
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const untilRef = useRef<HTMLInputElement>(null);
  const openerRef = useRef<HTMLButtonElement | null>(null);

  function open(next: Action, opener: HTMLButtonElement) {
    openerRef.current = opener;
    setMode(next);
    setReason("");
    setUntil("");
    setError(null);
    setDone(null);
    requestAnimationFrame(() => { (next === "extend" ? untilRef.current : reasonRef.current)?.focus(); });
  }
  function cancel() {
    setMode(null);
    setError(null);
    requestAnimationFrame(() => openerRef.current?.focus());
  }

  async function submit(action: Action) {
    setError(null);
    if (action === "extend" && until === "") {
      setError({ field: "until", key: "date" });
      untilRef.current?.focus();
      return;
    }
    if (reason.trim() === "") {
      setError({ field: "reason", key: "required" });
      reasonRef.current?.focus();
      return;
    }
    setBusy(true);
    const res = await callApi("POST", `/admin/members/${member.id}/${action}`, { version: member.version, reason, ...(action === "extend" ? { until } : {}) });
    setBusy(false);
    if (!res.ok) {
      if (res.fields["until"]?.[0] === "extend_after") { setError({ field: "until", key: "extend_after" }); untilRef.current?.focus(); return; }
      const key: ErrorKey = res.code === "conflict" ? "conflict" : res.code === "network" ? "network" : res.code === "forbidden" ? "forbidden" : res.code === "rate_limited" ? "rate_limited" : res.code === "unauthenticated" || res.code === "mfa_required" ? "session_ended" : "failed";
      setError({ field: "form", key });
      return;
    }
    setDone(a.done[action]);
    setMode(null);
    router.refresh();
  }

  const danger = mode === "suspend" || mode === "reissue";
  return (
    <section className={styles.decision} aria-labelledby="manage-title">
      <h2 id="manage-title">{a.manage}</h2>
      <p className={content.hint}>{a.manageLead}</p>
      {done ? <p role="status" className={content.message} data-tone="ok">{done}</p> : null}
      {mode === null ? (
        <div className={styles.decisionActions}>
          {member.status === "suspended"
            ? <button type="button" className="btn btn-primary" onClick={(e) => { open("reinstate", e.currentTarget); }}>{a.reinstate}</button>
            : null}
          <button type="button" className="btn btn-secondary" onClick={(e) => { open("extend", e.currentTarget); }}>{a.extend}</button>
          <button type="button" className="btn btn-secondary" onClick={(e) => { open("reissue", e.currentTarget); }}>{a.reissue}</button>
          {member.status !== "suspended"
            ? <button type="button" className={`btn btn-secondary ${content.danger}`} onClick={(e) => { open("suspend", e.currentTarget); }}>{a.suspend}</button>
            : null}
        </div>
      ) : (
        <form className={danger ? content.confirm : styles.decisionActions} noValidate onSubmit={(e) => { e.preventDefault(); void submit(mode); }}>
          <p>{a.warn[mode]}</p>
          {mode === "extend" ? (
            <div className={content.field}>
              <label htmlFor={untilId} className={content.label}>{a.untilLabel}</label>
              <input ref={untilRef} id={untilId} type="date" className={content.input} value={until} min={member.endsOn} dir="ltr" aria-invalid={error?.field === "until" ? true : undefined} aria-describedby={`${untilId}-msg`} onKeyDown={(e) => { if (e.key === "Escape") cancel(); }} onChange={(e) => { setUntil(e.currentTarget.value); if (error?.field === "until") setError(null); }} />
              <p id={`${untilId}-msg`} className={error?.field === "until" ? content.error : content.hint} aria-live="polite">{error?.field === "until" ? dict.errors[error.key] : a.untilHint}</p>
            </div>
          ) : null}
          <div className={content.field}>
            <label htmlFor={reasonId} className={content.label}>{a.reason}</label>
            <textarea ref={reasonRef} id={reasonId} className={content.input} value={reason} maxLength={MEMBER_REASON_MAX} dir="auto" aria-invalid={error?.field === "reason" ? true : undefined} aria-describedby={`${reasonId}-msg`} onKeyDown={(e) => { if (e.key === "Escape") cancel(); }} onChange={(e) => { setReason(e.currentTarget.value); if (error?.field === "reason") setError(null); }} />
            <p id={`${reasonId}-msg`} className={error?.field === "reason" ? content.error : content.hint} aria-live="polite">{error?.field === "reason" ? dict.errors[error.key] : a.reasonHint}</p>
          </div>
          <div className={content.confirmRow}>
            <button type="submit" className={danger ? `btn btn-secondary ${content.danger}` : "btn btn-primary"} aria-busy={busy || undefined}>{busy ? a.working : a.confirm[mode]}</button>
            <button type="button" className="btn btn-secondary" onClick={cancel}>{a.cancel}</button>
          </div>
        </form>
      )}
      {error?.field === "form" ? <p role="alert" className={content.message} data-tone="error">{dict.errors[error.key]}</p> : null}
    </section>
  );
}
