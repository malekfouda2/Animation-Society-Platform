"use client";

import { API_BASE_PATH, apiErrorSchema } from "@as/contracts";
import { useState } from "react";
import content from "@/components/admin/content.module.css";
import { useReauth } from "@/components/auth/Reauth";
import type { ReauthDict } from "@/i18n/types";

type CsvResult = { ok: boolean; status: number; fields?: Record<string, string[]>; blob?: Blob };

/** Downloads the member CSV. Exports need a fresh authenticator code, asked for when due. */
export function ExportButton({ query, label, busyLabel, failed, reauth }: { query: string; label: string; busyLabel: string; failed: string; reauth: ReauthDict }) {
  const { guard, prompt } = useReauth(reauth);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function fetchCsv(): Promise<CsvResult> {
    try {
      const res = await fetch(`${API_BASE_PATH}/admin/members/export.csv?${query}`, { credentials: "same-origin" });
      if (res.ok) return { ok: true, status: res.status, blob: await res.blob() };
      const body = apiErrorSchema.safeParse(await res.json().catch(() => null));
      return { ok: false, status: res.status, fields: body.success ? body.data.error.fields ?? {} : {} };
    } catch {
      return { ok: false, status: 0, fields: {} };
    }
  }

  async function run() {
    setBusy(true);
    setError(false);
    const res = await guard(fetchCsv);
    setBusy(false);
    if (!res) return;
    if (!res.ok || !res.blob) { setError(true); return; }
    const url = URL.createObjectURL(res.blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "animation-society-members.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      <button type="button" className="btn btn-secondary" aria-busy={busy || undefined} onClick={() => { void run(); }}>{busy ? busyLabel : label}</button>
      {error ? <p role="alert" className={content.message} data-tone="error">{failed}</p> : null}
      {prompt}
    </>
  );
}
