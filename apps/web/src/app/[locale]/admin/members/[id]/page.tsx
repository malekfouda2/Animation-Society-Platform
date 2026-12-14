import { API_BASE_PATH, adminMemberSchema } from "@as/contracts";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import content from "@/components/admin/content.module.css";
import { MemberActions } from "@/components/membership/MemberActions";
import styles from "@/components/membership/membership.module.css";
import shell from "@/components/shell/shell.module.css";
import { getDictionary } from "@/i18n";
import { resolveLocale } from "@/i18n/locale-params";
import { apiFromServer } from "@/lib/server-api";

type Params = Promise<{ locale: string; id: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  return { title: getDictionary(await resolveLocale(params)).members.admin.title };
}

/** Pattern 2, Detail: one member, their periods and history, and the management actions. */
export default async function MemberDetail({ params }: { params: Params }) {
  const locale = await resolveLocale(params);
  const { id } = await params;
  const dict = getDictionary(locale);
  const a = dict.members.admin;
  const res = await apiFromServer(`/admin/members/${encodeURIComponent(id)}`);
  if (res.status === 404 || res.status === 400) notFound();
  if (res.status === 403) {
    return (
      <>
        <h1>{dict.admin.forbidden.title}</h1>
        <p className={shell.lead}>{dict.admin.forbidden.body}</p>
      </>
    );
  }
  if (!res.ok) throw new Error(`member unavailable (${res.status})`);
  const m = adminMemberSchema.parse(await res.json());
  const day = (d: string) => new Intl.DateTimeFormat(locale === "ar" ? "ar-SA-u-nu-latn-ca-gregory" : "en-GB", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));
  const when = new Intl.DateTimeFormat(locale === "ar" ? "ar-SA-u-nu-latn-ca-gregory" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Riyadh" });

  return (
    <>
      <div className={styles.detailHead}>
        <Link href={`/${locale}/admin/members`} className={styles.crumb}>{a.back}</Link>
        <h1><bdi>{m.name[locale]}</bdi></h1>
        <p className={styles.meta}>
          <span className={styles.memberStatus} data-status={m.status}>{dict.members.states[m.status]}</span>
          <span dir="ltr">{m.memberNumber}</span>
          {m.test ? <span className={styles.demo}>{dict.members.testStamp}</span> : null}
        </p>
      </div>

      <div className={styles.detailGrid}>
        <div className={content.editor}>
          <section className={content.group} aria-labelledby="details-title">
            <h2 id="details-title" className={styles.groupTitle}>{a.details}</h2>
            <dl className={styles.answers}>
              <div><dt>{dict.members.portal.nameAr}</dt><dd><bdi>{m.name.ar}</bdi></dd></div>
              <div><dt>{dict.members.portal.nameEn}</dt><dd><bdi>{m.name.en}</bdi></dd></div>
              <div>
                <dt>{a.photo}</dt>
                <dd>
                  {m.photo ? (
                    <span className={styles.photoFrame}>
                      {/* eslint-disable-next-line @next/next/no-img-element -- private, authorised image served by the API. */}
                      <img src={`${API_BASE_PATH}/media/${m.photo.id}`} alt={`${a.photo}: ${m.name[locale]}`} />
                    </span>
                  ) : a.noPhoto}
                </dd>
              </div>
              <div><dt>{a.email}</dt><dd><bdi dir="ltr">{m.email}</bdi></dd></div>
              <div><dt>{a.plan}</dt><dd>{m.plan[locale]}</dd></div>
              <div><dt>{a.from}</dt><dd>{day(m.startsOn)}</dd></div>
              <div><dt>{a.until}</dt><dd>{day(m.endsOn)}</dd></div>
              <div><dt>{a.daysLeft}</dt><dd>{m.daysLeft}</dd></div>
              <div><dt>{a.cardVersion}</dt><dd>{m.cardVersion}</dd></div>
              {m.suspendReason ? <div><dt>{a.suspendedFor}</dt><dd dir="auto">{m.suspendReason}</dd></div> : null}
            </dl>
          </section>

          <section className={content.group} aria-labelledby="periods-title">
            <h2 id="periods-title" className={styles.groupTitle}>{a.periods}</h2>
            <ol className={styles.timeline}>
              {[...m.periods].reverse().map((p, i) => (
                <li key={`${p.startsOn}-${String(i)}`}>
                  <p className={styles.timelineHead}><strong>{a.sources[p.source]}</strong> <time dateTime={p.startsOn}>{day(p.startsOn)}</time> – <time dateTime={p.endsOn}>{day(p.endsOn)}</time></p>
                  {p.reason ? <p className={styles.timelineMessage} dir="auto">{p.reason}</p> : null}
                </li>
              ))}
            </ol>
          </section>

          <section className={styles.history} aria-labelledby="history-title">
            <h2 id="history-title">{a.history}</h2>
            {m.history.length === 0 ? <p className={styles.muted}>{a.noHistory}</p> : (
              <ol className={styles.timeline}>
                {m.history.map((e, i) => (
                  <li key={`${e.at}-${String(i)}`}>
                    <p className={styles.timelineHead}>
                      <strong>{a.actions[e.action]}</strong>
                      <time dateTime={e.at}>{when.format(new Date(e.at))}</time>
                      <span className={styles.timelineWho}>{a.by} <bdi>{e.actorEmail ?? a.server}</bdi></span>
                    </p>
                    {e.reason ? <p className={styles.timelineMessage} dir="auto">{e.reason}</p> : null}
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
        <MemberActions member={m} dict={dict.members} reauth={dict.admin.reauth} />
      </div>
    </>
  );
}
