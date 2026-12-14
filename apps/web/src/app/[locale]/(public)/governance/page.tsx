import type { Metadata } from "next";
import { PageHero } from "@/components/sections/PageHero";
import { GOVERNANCE_DOCUMENTS } from "@/content/governance";
import { getDictionary } from "@/i18n";
import { resolveLocale } from "@/i18n/locale-params";
import { pageMetadata } from "@/i18n/metadata";
import styles from "./governance.module.css";

type Params = Promise<{ locale: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const d = getDictionary(locale);
  return pageMetadata(locale, "/governance", d.governancePage.title, d.governancePage.lead);
}

/*
 * Governance: the Society's documents as a shelf of bound stacks. Each stack shows as many paper
 * edges as its length suggests (up to four), so the 38-page bylaws visibly outweigh a 3-page policy.
 * Every item opens the Society's own PDF unchanged.
 */
export default async function GovernancePage({ params }: { params: Params }) {
  const locale = await resolveLocale(params);
  const dict = getDictionary(locale);
  const g = dict.governancePage;
  const digits = new Intl.NumberFormat(locale === "ar" ? "ar-SA" : "en");
  return (
    <>
      <PageHero title={g.title} lead={g.lead} tone="green" />
      <section className={styles.shelf} aria-label={g.title}>
        <div className="container">
          <ul className={styles.docs}>
            {GOVERNANCE_DOCUMENTS.map((doc, i) => (
              <li
                key={doc.key}
                className={styles.doc}
                style={{ ["--k" as string]: i, ["--edges" as string]: Math.min(4, Math.ceil(doc.pages / 8)) }}
                data-edges={Math.min(4, Math.ceil(doc.pages / 8))}
                data-enter="sheet"
              >
                <span className={styles.holes} aria-hidden="true"><i /><i /><i /></span>
                <h2 className={styles.title} lang="ar">{doc.title.ar}</h2>
                {locale === "en" ? <p className={styles.translation}>{doc.title.en}</p> : null}
                <p className={styles.meta}>{g.meta.replace("{n}", digits.format(doc.pages))}</p>
                <a href={doc.href} target="_blank" rel="noopener" hrefLang="ar" type="application/pdf" className={styles.open}>
                  {g.open}
                  <span className="visually-hidden">: {doc.title[locale]}</span>
                </a>
              </li>
            ))}
          </ul>
          <p className={styles.note}>{g.missing}</p>
        </div>
      </section>
    </>
  );
}
