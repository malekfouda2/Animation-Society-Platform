import { API_BASE_PATH, formatPrice, memberMembershipResponseSchema, riyadhDate, type MemberPayment } from "@as/contracts";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import styles from "@/components/membership/membership.module.css";
import shell from "@/components/shell/shell.module.css";
import { getDictionary } from "@/i18n";
import { resolveLocale } from "@/i18n/locale-params";
import { apiFromServer } from "@/lib/server-api";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  return { title: getDictionary(await resolveLocale(params)).members.portal.title };
}

/** Pattern 2, Detail: the member's own membership, card and payment history. */
export default async function MyMembership({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  const dict = getDictionary(locale);
  const p = dict.members.portal;
  const res = await apiFromServer("/account/membership");
  if (res.status === 401) redirect(`/${locale}/sign-in?next=${encodeURIComponent(`/${locale}/member/membership`)}`);
  if (res.status === 403) {
    return (
      <>
        <h1>{p.title}</h1>
        <p className={shell.lead}>{dict.members.errors.forbidden}</p>
      </>
    );
  }
  if (!res.ok) throw new Error(`membership unavailable (${res.status})`);
  const { membership: m, payments } = memberMembershipResponseSchema.parse(await res.json());
  const date = (d: string) => new Intl.DateTimeFormat(locale === "ar" ? "ar-SA-u-ca-gregory-nu-latn" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));

  const history = (items: MemberPayment[]) => (
    <section className={styles.stub} aria-labelledby="payments-title">
      <h2 id="payments-title">{p.paymentsTitle}</h2>
      {items.length === 0 ? <p className={styles.muted}>{p.paymentsEmpty}</p> : (
        <dl className={styles.answers}>
          {items.map((o) => (
            <div key={o.paidAt}>
              <dt><time dateTime={o.paidAt}>{date(riyadhDate(new Date(o.paidAt)))}</time></dt>
              <dd>{p.paymentLine.replace("{amount}", formatPrice(o.amountMinor, o.currency, locale)).replace("{months}", String(o.months))}{o.simulated ? <> <span className={styles.demo}>{p.simulated}</span></> : null}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );

  if (!m) {
    return (
      <div className={styles.portal}>
        <h1>{p.title}</h1>
        <section className={styles.stub} aria-labelledby="none-title">
          <h2 id="none-title">{p.none.title}</h2>
          <p>{p.none.body}</p>
          <p><Link href={`/${locale}/member/application`} className="btn btn-primary">{p.none.action}</Link></p>
        </section>
        {history(payments)}
      </div>
    );
  }

  return (
    <div className={styles.portal}>
      <div>
        <h1>{p.title}</h1>
        <p className={shell.lead}>{p.lead}</p>
      </div>
      {m.test ? <p className={styles.due}><span className={styles.demo}>{dict.members.testStamp}</span> {dict.members.testNote}</p> : null}

      <section className={styles.stub} data-status={m.status} aria-labelledby="status-title">
        <h2 id="status-title"><span className={styles.memberStatus} data-status={m.status}>{dict.members.states[m.status]}</span></h2>
        <p>{p.statusBody[m.status]}{m.status === "active" ? ` ${p.daysLeft.replace("{n}", String(m.daysLeft))}.` : ""}</p>
        <dl className={styles.answers}>
          <div><dt>{p.number}</dt><dd className={styles.stubNumber}><bdi dir="ltr">{m.memberNumber}</bdi></dd></div>
          <div><dt>{p.plan}</dt><dd>{m.plan[locale]}</dd></div>
          <div><dt>{p.nameAr}</dt><dd><bdi>{m.name.ar}</bdi></dd></div>
          <div><dt>{p.nameEn}</dt><dd><bdi>{m.name.en}</bdi></dd></div>
          <div><dt>{p.from}</dt><dd>{date(m.startsOn)}</dd></div>
          <div><dt>{p.until}</dt><dd>{date(m.endsOn)}</dd></div>
        </dl>
      </section>

      <section className={styles.stub} aria-labelledby="card-title">
        <h2 id="card-title">{p.cardTitle}</h2>
        <p>{p.cardLead}</p>
        {m.canDownload ? <p><a href={`${API_BASE_PATH}/account/membership/card.pdf`} className="btn btn-primary" download>{p.download}</a></p> : <p className={styles.muted}>{p.cardBlocked}</p>}
      </section>

      {history(payments)}
    </div>
  );
}
