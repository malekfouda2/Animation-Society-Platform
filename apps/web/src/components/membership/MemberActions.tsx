"use client";

import { API_BASE_PATH, MEDIA_MAX_BYTES, MEDIA_TYPES, MEMBER_REASON_MAX, apiErrorSchema, isArabicName, isLatinName, type AdminMember } from "@as/contracts";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import content from "@/components/admin/content.module.css";
import { useReauth } from "@/components/auth/Reauth";
import type { MembersDict, ReauthDict } from "@/i18n/types";
import { callApi } from "@/lib/client-api";
import styles from "./membership.module.css";

type Action = "suspend" | "reinstate" | "extend" | "reissue" | "details";
type ErrorKey = keyof MembersDict["errors"];
type Field = "reason" | "until" | "nameAr" | "nameEn" | "photo" | "form";

/**
 * Suspend, reinstate, extend, reissue and correct card details. Each opens an inline form with its
 * consequence and a required reason, and names the version it was made from, so a stale page can't
 * overwrite a change. The API asks for a fresh authenticator code; the prompt appears when due.
 */
export function MemberActions({ member, dict, reauth }: { member: AdminMember; dict: MembersDict; reauth: ReauthDict }) {
  const a = dict.admin;
  const router = useRouter();
  const { guard, prompt } = useReauth(reauth);
  const [mode, setMode] = useState<Action | null>(null);
  const [reason, setReason] = useState("");
  const [until, setUntil] = useState("");
  const [nameAr, setNameAr] = useState(member.name.ar);
  const [nameEn, setNameEn] = useState(member.name.en);
  const [photo, setPhoto] = useState<{ id: string } | null>(null);
  const [error, setError] = useState<{ field: Field; key: ErrorKey } | null>(null);
  const [busy, setBusy] = useState<"save" | "photo" | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const reasonId = useId();
  const untilId = useId();
  const arId = useId();
  const enId = useId();
  const photoId = useId();
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const untilRef = useRef<HTMLInputElement>(null);
  const arRef = useRef<HTMLInputElement>(null);
  const enRef = useRef<HTMLInputElement>(null);
  const openerRef = useRef<HTMLButtonElement | null>(null);

  function open(next: Action, opener: HTMLButtonElement) {
    openerRef.current = opener;
    setMode(next);
    setReason("");
    setUntil("");
    setNameAr(member.name.ar);
    setNameEn(member.name.en);
    setPhoto(null);
    setError(null);
    setDone(null);
    requestAnimationFrame(() => { (next === "extend" ? untilRef.current : next === "details" ? arRef.current : reasonRef.current)?.focus(); });
  }
  function cancel() {
    setMode(null);
    setError(null);
    requestAnimationFrame(() => openerRef.current?.focus());
  }
  const fail = (field: Field, key: ErrorKey, el?: HTMLElement | null): null => { setError({ field, key }); el?.focus(); return null; };
  const failure = (res: { code: string }): ErrorKey => (res.code === "conflict" ? "conflict" : res.code === "network" ? "network" : res.code === "forbidden" ? "forbidden" : res.code === "rate_limited" ? "rate_limited" : res.code === "unauthenticated" || res.code === "mfa_required" ? "session_ended" : "failed");

  async function uploadPhoto(file: File) {
    setError(null);
    if (!(MEDIA_TYPES as readonly string[]).includes(file.type)) { fail("photo", "media_type"); return; }
    if (file.size > MEDIA_MAX_BYTES) { fail("photo", "media_too_large"); return; }
    setBusy("photo");
    const res = await guard(async () => {
      try {
        const r = await fetch(`${API_BASE_PATH}/admin/members/${member.id}/photo`, { method: "POST", credentials: "same-origin", headers: { "Content-Type": file.type }, body: file });
        const json: unknown = await r.json().catch(() => null);
        if (r.ok) return { ok: true, status: r.status, id: (json as { id?: string } | null)?.id ?? "" };
        const body = apiErrorSchema.safeParse(json);
        return { ok: false, status: r.status, fields: body.success ? body.data.error.fields ?? {} : {} };
      } catch {
        return { ok: false, status: 0, fields: {} };
      }
    });
    setBusy(null);
    if (!res) return;
    if (res.ok && "id" in res && res.id) setPhoto({ id: res.id });
    else fail("photo", "media_type");
  }

  async function submit(action: Action) {
    setError(null);
    if (action === "extend" && until === "") return fail("until", "date", untilRef.current);
    if (action === "details") {
      if (!isArabicName(nameAr)) return fail("nameAr", nameAr.trim() ? "name_ar" : "required", arRef.current);
      if (!isLatinName(nameEn)) return fail("nameEn", nameEn.trim() ? "name_en" : "required", enRef.current);
    }
    if (reason.trim() === "") return fail("reason", "required", reasonRef.current);
    setBusy("save");
    const body = { version: member.version, reason, ...(action === "extend" ? { until } : {}), ...(action === "details" ? { name: { ar: nameAr.trim(), en: nameEn.trim() }, photoId: photo?.id ?? "" } : {}) };
    const res = await guard(() => callApi("POST", `/admin/members/${member.id}/${action}`, body));
    setBusy(null);
    if (!res) return;
    if (!res.ok) {
      if (res.fields["until"]?.[0] === "extend_after") return fail("until", "extend_after", untilRef.current);
      if (res.fields["name.ar"]) return fail("nameAr", "name_ar", arRef.current);
      if (res.fields["name.en"]) return fail("nameEn", "name_en", enRef.current);
      if (res.fields["photoId"]) return fail("photo", "media_type");
      return fail("form", failure(res));
    }
    setDone(a.done[action]);
    setMode(null);
    router.refresh();
  }

  const msg = (field: Field, id: string, hint: string) => (
    <p id={`${id}-msg`} className={error?.field === field ? content.error : content.hint} aria-live="polite">{error?.field === field ? dict.errors[error.key] : hint}</p>
  );
  const escape = (e: React.KeyboardEvent) => { if (e.key === "Escape") cancel(); };
  const danger = mode === "suspend" || mode === "reissue";
  return (
    <section className={styles.decision} aria-labelledby="manage-title">
      <h2 id="manage-title">{a.manage}</h2>
      <p className={content.hint}>{a.manageLead}</p>
      {done ? <p role="status" className={content.message} data-tone="ok">{done}</p> : null}
      {mode === null ? (
        <div className={styles.decisionActions}>
          {member.status === "suspended" ? <button type="button" className="btn btn-primary" onClick={(e) => { open("reinstate", e.currentTarget); }}>{a.reinstate}</button> : null}
          <button type="button" className="btn btn-secondary" onClick={(e) => { open("extend", e.currentTarget); }}>{a.extend}</button>
          <button type="button" className="btn btn-secondary" onClick={(e) => { open("details", e.currentTarget); }}>{a.details_edit}</button>
          <button type="button" className="btn btn-secondary" onClick={(e) => { open("reissue", e.currentTarget); }}>{a.reissue}</button>
          {member.status !== "suspended" ? <button type="button" className={`btn btn-secondary ${content.danger}`} onClick={(e) => { open("suspend", e.currentTarget); }}>{a.suspend}</button> : null}
        </div>
      ) : (
        <form className={danger ? content.confirm : styles.decisionActions} noValidate onSubmit={(e) => { e.preventDefault(); void submit(mode); }}>
          <p>{a.warn[mode]}</p>
          {mode === "extend" ? (
            <div className={content.field}>
              <label htmlFor={untilId} className={content.label}>{a.untilLabel}</label>
              <input ref={untilRef} id={untilId} type="date" className={content.input} value={until} min={member.endsOn} dir="ltr" aria-invalid={error?.field === "until" ? true : undefined} aria-describedby={`${untilId}-msg`} onKeyDown={escape} onChange={(e) => { setUntil(e.currentTarget.value); if (error?.field === "until") setError(null); }} />
              {msg("until", untilId, a.untilHint)}
            </div>
          ) : null}
          {mode === "details" ? (
            <>
              <div className={content.field}>
                <label htmlFor={arId} className={content.label}>{dict.portal.nameAr}</label>
                <input ref={arRef} id={arId} className={content.input} value={nameAr} maxLength={120} lang="ar" dir="rtl" aria-invalid={error?.field === "nameAr" ? true : undefined} aria-describedby={`${arId}-msg`} onKeyDown={escape} onChange={(e) => { setNameAr(e.currentTarget.value); if (error?.field === "nameAr") setError(null); }} />
                {msg("nameAr", arId, "")}
              </div>
              <div className={content.field}>
                <label htmlFor={enId} className={content.label}>{dict.portal.nameEn}</label>
                <input ref={enRef} id={enId} className={content.input} value={nameEn} maxLength={120} lang="en" dir="ltr" aria-invalid={error?.field === "nameEn" ? true : undefined} aria-describedby={`${enId}-msg`} onKeyDown={escape} onChange={(e) => { setNameEn(e.currentTarget.value); if (error?.field === "nameEn") setError(null); }} />
                {msg("nameEn", enId, "")}
              </div>
              <div className={content.media}>
                <span className={content.label} id={`${photoId}-label`}>{a.photo}</span>
                <div className={content.mediaRow}>
                  <div className={styles.photoFrame}>
                    {photo ?? member.photo ? (
                      // eslint-disable-next-line @next/next/no-img-element -- private, authorised image served by the API.
                      <img src={`${API_BASE_PATH}/media/${(photo ?? member.photo)?.id ?? ""}`} alt={a.photo} />
                    ) : <span>{a.noPhoto}</span>}
                  </div>
                  <div className={content.mediaActions}>
                    <input id={photoId} type="file" accept={MEDIA_TYPES.join(",")} className={content.fileInput} aria-labelledby={`${photoId}-label ${photoId}-button`} aria-describedby={`${photoId}-msg`} onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ""; if (f) void uploadPhoto(f); }} />
                    <label id={`${photoId}-button`} htmlFor={photoId} className={`btn btn-secondary ${content.fileButton}`} aria-busy={busy === "photo" || undefined}>{busy === "photo" ? a.working : a.replacePhoto}</label>
                  </div>
                </div>
                {msg("photo", photoId, photo ? a.photoReady : a.photoHint)}
              </div>
            </>
          ) : null}
          <div className={content.field}>
            <label htmlFor={reasonId} className={content.label}>{a.reason}</label>
            <textarea ref={reasonRef} id={reasonId} className={content.input} value={reason} maxLength={MEMBER_REASON_MAX} dir="auto" aria-invalid={error?.field === "reason" ? true : undefined} aria-describedby={`${reasonId}-msg`} onKeyDown={escape} onChange={(e) => { setReason(e.currentTarget.value); if (error?.field === "reason") setError(null); }} />
            {msg("reason", reasonId, a.reasonHint)}
          </div>
          <div className={content.confirmRow}>
            <button type="submit" className={danger ? `btn btn-secondary ${content.danger}` : "btn btn-primary"} aria-busy={busy === "save" || undefined}>{busy === "save" ? a.working : a.confirm[mode]}</button>
            <button type="button" className="btn btn-secondary" onClick={cancel}>{a.cancel}</button>
          </div>
        </form>
      )}
      {error?.field === "form" ? <p role="alert" className={content.message} data-tone="error">{dict.errors[error.key]}</p> : null}
      {prompt}
    </section>
  );
}
