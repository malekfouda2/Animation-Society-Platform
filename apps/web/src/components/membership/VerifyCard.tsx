"use client";

import { verificationSchema, type Locale, type Verification } from "@as/contracts";
import { useCallback, useEffect, useState } from "react";
import type { MembersDict } from "@/i18n/types";
import { callApi } from "@/lib/client-api";
import styles from "./verify.module.css";

type State = { kind: "loading" } | { kind: "ok"; data: Verification } | { kind: "not_found" } | { kind: "limited" } | { kind: "failed" };

/** Shows a card's live status: approved fields only, with the state in words as well as colour. */
export function VerifyCard({ locale, dict, token }: { locale: Locale; dict: MembersDict; token: string }) {
  const v = dict.verify;
  const [state, setState] = useState<State>({ kind: "loading" });

  const lookup = useCallback(async (): Promise<State> => {
    const res = await callApi("GET", `/verify/${encodeURIComponent(token)}`);
    if (res.ok) {
      const parsed = verificationSchema.safeParse(res.data);
      return parsed.success ? { kind: "ok", data: parsed.data } : { kind: "failed" };
    }
    if (res.status === 404) return { kind: "not_found" };
    return res.status === 429 ? { kind: "limited" } : { kind: "failed" };
  }, [token]);

  useEffect(() => {
    let live = true;
    void lookup().then((next) => { if (live) setState(next); });
    return () => { live = false; };
  }, [lookup]);

  const date = (d: string) => new Intl.DateTimeFormat(locale === "ar" ? "ar-SA-u-ca-gregory-nu-latn" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));

  return (
    <main className={styles.page}>
      <div className={styles.sheet}>
        {/* eslint-disable-next-line @next/next/no-img-element -- static brand vector. */}
        <img className={styles.logo} src="/brand/logo/logo-color.svg" alt="" width={120} height={110} />
        <h1>{v.title}</h1>
        <div aria-live="polite">
          {state.kind === "loading" ? <p>{v.checking}</p> : null}
          {state.kind === "not_found" ? <div className={styles.result} data-status="unknown"><h2>{v.notFound.title}</h2><p>{v.notFound.body}</p></div> : null}
          {state.kind === "limited" ? <div className={styles.result} data-status="unknown"><h2>{v.limited.title}</h2><p>{v.limited.body}</p></div> : null}
          {state.kind === "failed" ? (
            <div className={styles.result} data-status="unknown">
              <h2>{v.failed.title}</h2>
              <p>{v.failed.body}</p>
              <button type="button" className="btn btn-primary" onClick={() => { setState({ kind: "loading" }); void lookup().then(setState); }}>{v.failed.retry}</button>
            </div>
          ) : null}
          {state.kind === "ok" ? (
            <div className={styles.result} data-status={state.data.status}>
              <h2><span className={styles.lamp} aria-hidden="true" />{dict.states[state.data.status]}</h2>
              <p>{v.statusBody[state.data.status]}</p>
              {state.data.test ? <p className={styles.test}><strong>{dict.testStamp}.</strong> {dict.testNote}</p> : null}
              <dl className={styles.facts}>
                <div><dt>{v.name}</dt><dd><bdi>{state.data.name[locale]}</bdi></dd></div>
                <div><dt>{v.number}</dt><dd><bdi dir="ltr">{state.data.memberNumber}</bdi></dd></div>
                <div><dt>{v.plan}</dt><dd>{state.data.plan[locale]}</dd></div>
                <div><dt>{v.until}</dt><dd>{date(state.data.endsOn)}</dd></div>
              </dl>
            </div>
          ) : null}
        </div>
        <p className={styles.note}>{v.note}</p>
      </div>
    </main>
  );
}
