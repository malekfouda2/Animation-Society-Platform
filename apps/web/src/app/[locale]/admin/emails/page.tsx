import { adminEmailListSchema, emailListQuerySchema } from "@as/contracts";
import type { Metadata } from "next";
import Link from "next/link";
import content from "@/components/admin/content.module.css";
import { RetryEmailButton } from "@/components/admin/RetryEmailButton";
import styles from "@/components/membership/membership.module.css";
import shell from "@/components/shell/shell.module.css";
import { getDictionary } from "@/i18n";
import { resolveLocale } from "@/i18n/locale-params";
import { apiFromServer } from "@/lib/server-api";

type Params = Promise<{ locale: string }>;
type Search = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  return { title: getDictionary(await resolveLocale(params)).admin.emails.title };
}

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

/** Pattern 1, List: emails that failed or are still waiting, for administrators to investigate. */
export default async function EmailsPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const locale = await resolveLocale(params);
  const dict = getDictionary(locale);
  const e = dict.admin.emails;
  const sp = await searchParams;
  const parsed = emailListQuerySchema.safeParse({ status: one(sp["status"]), page: one(sp["page"]) });
  const query = parsed.success ? parsed.data : emailListQuerySchema.parse({});
  const href = (over: Partial<{ status: "failed" | "pending"; page: number }>) => {
    const v = { ...query, ...over };
    return `/${locale}/admin/emails?status=${v.status}${v.page > 1 ? `&page=${String(v.page)}` : ""}`;
  };
  const res = await apiFromServer(`/admin/emails?status=${query.status}&page=${String(query.page)}`);
  if (res.status === 403) {
    return (
      <>
        <h1>{dict.admin.forbidden.title}</h1>
        <p className={shell.lead}>{dict.admin.forbidden.body}</p>
      </>
    );
  }
  if (!res.ok) throw new Error(`emails unavailable (${res.status})`);
  const list = adminEmailListSchema.parse(await res.json());
  const when = new Intl.DateTimeFormat(locale === "ar" ? "ar-SA-u-nu-latn-ca-gregory" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Riyadh" });

  return (
    <>
      <div className={content.head}>
        <div>
          <h1>{e.title}</h1>
          <p className={shell.lead}>{e.lead}</p>
        </div>
      </div>
      <nav aria-label={e.filters}>
        <ul className={styles.tabs}>
          {(["failed", "pending"] as const).map((s) => (
            <li key={s}>
              <Link href={href({ status: s, page: 1 })} className={styles.tab} aria-current={query.status === s ? "page" : undefined}>
                {e.tabs[s]} <span className={styles.count}>{list.counts[s]}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className={styles.tableFrame}>
        <div className={shell.tableWrap}>
          <table className={shell.table}>
            <thead>
              <tr>
                <th scope="col">{e.to}</th>
                <th scope="col">{e.subject}</th>
                <th scope="col">{e.attempts}</th>
                <th scope="col">{e.error}</th>
                <th scope="col">{e.created}</th>
                {query.status === "failed" ? <th scope="col">{e.retry}</th> : null}
              </tr>
            </thead>
            <tbody>
              {list.items.length === 0 ? (
                <tr className={styles.emptyRow}>
                  <td colSpan={query.status === "failed" ? 6 : 5}>
                    <p><strong>{e.empty[query.status].title}</strong></p>
                    <p>{e.empty[query.status].body}</p>
                  </td>
                </tr>
              ) : list.items.map((m) => (
                <tr key={m.id}>
                  <td><bdi dir="ltr">{m.to}</bdi></td>
                  <td><bdi>{m.subject}</bdi></td>
                  <td>{m.attempts}</td>
                  <td>{m.lastError ? <bdi dir="ltr">{m.lastError}</bdi> : <span className={styles.muted}>—</span>}</td>
                  <td><time dateTime={m.createdAt}>{when.format(new Date(m.createdAt))}</time></td>
                  {query.status === "failed" ? <td><RetryEmailButton id={m.id} labels={e} /></td> : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className={styles.pager}>
          <span className={styles.meta}><span>{e.page.replace("{page}", String(list.page)).replace("{pages}", String(list.pages))}</span></span>
          <span className={styles.pagerLinks}>
            <Link href={href({ page: Math.max(1, list.page - 1) })} className="btn btn-secondary" aria-disabled={list.page <= 1 ? true : undefined} tabIndex={list.page <= 1 ? -1 : undefined}>{e.previous}</Link>
            <Link href={href({ page: Math.min(list.pages, list.page + 1) })} className="btn btn-secondary" aria-disabled={list.page >= list.pages ? true : undefined} tabIndex={list.page >= list.pages ? -1 : undefined}>{e.next}</Link>
          </span>
        </div>
      </div>
    </>
  );
}
