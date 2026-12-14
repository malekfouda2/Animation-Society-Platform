"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Dictionary } from "@/i18n/types";
import { callApi } from "@/lib/client-api";
import content from "./content.module.css";

/** Puts one failed email back in the queue for the worker's next pass. */
export function RetryEmailButton({ id, labels }: { id: string; labels: Dictionary["admin"]["emails"] }) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  async function retry() {
    setState("busy");
    const res = await callApi("POST", `/admin/emails/${id}/retry`);
    setState(res.ok ? "done" : "error");
    if (res.ok) router.refresh();
  }
  if (state === "done") return <span role="status">{labels.queued}</span>;
  return (
    <>
      <button type="button" className="btn btn-secondary" aria-busy={state === "busy" || undefined} onClick={() => { void retry(); }}>{state === "busy" ? labels.retrying : labels.retry}</button>
      {state === "error" ? <span role="alert" className={content.error}> {labels.retryFailed}</span> : null}
    </>
  );
}
