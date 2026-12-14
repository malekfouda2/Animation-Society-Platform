import { adminMemberListSchema, memberListQuerySchema, type MemberFilter } from "@as/contracts";
import type { Metadata } from "next";
import Link from "next/link";
import content from "@/components/admin/content.module.css";
import { ExportButton } from "@/components/membership/ExportButton";
import styles from "@/components/membership/membership.module.css";
import shell from "@/components/shell/shell.module.css";
import { getDictionary } from "@/i18n";
import { resolveLocale } from "@/i18n/locale-params";
import { apiFromServer } from "@/lib/server-api";

type Params = Promise<{ locale: string }>;
type Search = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  return { title: getDictionary(await resolveLocale(params)).members.admin.title };
}

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

/** Pattern 1, List: member records with status tabs, search and export. */
export default async function MembersList({ params, searchParams }: { params: Params; searchParams: Search }) {
  const locale = await resolveLocale(params);
  const dict = getDictionary(locale);
  const a = dict.members.admin;
  const sp = await searchParams;
  const parsed = memberListQuerySchema.safeParse({ status: one(sp["status"]), q: one(sp["q"]), page: one(sp["page"]) });
  const query = parsed.success ? parsed.data : memberListQuerySchema.parse({});
  const params2 = (over: Partial<{ status: MemberFilter; q: string; page: number }>) => {
    const v = { ...query, ...over };
    const u = new URLSearchParams({ status: v.status });
    if (v.q) u.set("q", v.q);
    if (v.page > 1) u.set("page", String(v.page));
    return u.toString();
  };
  const href = (over: Partial<{ status: MemberFilter; q: string; page: number }>) => `/${locale}/admin/members?${params2(over)}`;

  const res = await apiFromServer(`/admin/members?${new URLSearchParams({ status: query.status, q: query.q, page: String(query.page) }).toString()}`);
  if (res.status === 403) {
    return (
      <>
        <h1>{dict.admin.forbidden.title}</h1>
        <p className={shell.lead}>{dict.admin.forbidden.body}</p>
      </>
    );
  }
  if (!res.ok) throw new Error(`members unavailable (${res.status})`);
  const list = adminMemberListSchema.parse(await res.json());
  const date = new Intl.DateTimeFormat(locale === "ar" ? "ar-SA-u-nu-latn-ca-gregory" : "en-GB", { dateStyle: "medium", timeZone: "UTC" });
  const exportQs = new URLSearchParams({ status: query.status, ...(query.q ? { q: query.q } : {}) }).toString();

  return (
    <>
      <div className={content.head}>
        <div>
          <h1>{a.title}</h1>
          <p className={shell.lead}>{a.lead}</p>
        </div>
        <ExportButton query={exportQs} label={a.export} busyLabel={a.exporting} failed={a.exportFailed} reauth={dict.admin.reauth} />
      </div>

      <nav aria-label={a.filters}>
        <ul className={styles.tabs}>
          {(["all", "active", "expired", "suspended"] as const).map((f) => (
            <li key={f}>
              <Link href={href({ status: f, page: 1 })} className={styles.tab} aria-current={query.status === f ? "page" : undefined}>
                {a.tabs[f]} <span className={styles.count}>{list.counts[f]}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <form className={styles.toolbar} method="get" role="search">
        <input type="hidden" name="status" value={query.status} />
        <div className={`${styles.toolbarField} ${styles.search}`}>
          <label htmlFor="q" className={content.label}>{a.search}</label>
          <input id="q" name="q" type="search" className={content.input} defaultValue={query.q} maxLength={80} placeholder={a.searchHint} />
        </div>
        <button type="submit" className="btn btn-secondary">{a.searchButton}</button>
        {query.q ? <Link href={href({ q: "", page: 1 })}>{a.clear}</Link> : null}
      </form>

      <div className={styles.tableFrame}>
        <div className={shell.tableWrap}>
          <table className={shell.table}>
            <thead>
              <tr>
                <th scope="col">{a.name}</th>
                <th scope="col">{a.number}</th>
                <th scope="col">{a.plan}</th>
                <th scope="col">{a.status}</th>
                <th scope="col">{a.until}</th>
              </tr>
            </thead>
            <tbody>
              {list.items.length === 0 ? (
                <tr className={styles.emptyRow}>
                  <td colSpan={5}>
                    <p><strong>{query.q ? a.noMatch.title : a.empty.title}</strong></p>
                    <p>{query.q ? a.noMatch.body : a.empty.body}</p>
                  </td>
                </tr>
              ) : list.items.map((r) => (
                <tr key={r.id} className={content.row}>
                  <td>
                    <span className={content.titleCell}>
                      <Link href={`/${locale}/admin/members/${r.id}`} className={styles.rowLink}><bdi>{r.name[locale]}</bdi></Link>
                      <span className={content.slug} dir="ltr">{r.email}</span>
                      {r.test ? <span className={styles.demo}>{dict.members.testStamp}</span> : null}
                    </span>
                  </td>
                  <td><bdi dir="ltr">{r.memberNumber}</bdi></td>
                  <td>{r.plan[locale]}</td>
                  <td><span className={styles.memberStatus} data-status={r.status}>{dict.members.states[r.status]}</span></td>
                  <td>{date.format(new Date(`${r.endsOn}T00:00:00Z`))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className={styles.pager}>
          <span className={styles.meta}>
            <span>{a.total.replace("{n}", String(list.total))}</span>
            <span>{a.page.replace("{page}", String(list.page)).replace("{pages}", String(list.pages))}</span>
          </span>
          <span className={styles.pagerLinks}>
            <Link href={href({ page: Math.max(1, list.page - 1) })} className="btn btn-secondary" aria-disabled={list.page <= 1 ? true : undefined} tabIndex={list.page <= 1 ? -1 : undefined}>{a.previous}</Link>
            <Link href={href({ page: Math.min(list.pages, list.page + 1) })} className="btn btn-secondary" aria-disabled={list.page >= list.pages ? true : undefined} tabIndex={list.page >= list.pages ? -1 : undefined}>{a.next}</Link>
          </span>
        </div>
      </div>
    </>
  );
}
