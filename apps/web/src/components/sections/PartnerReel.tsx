"use client";

import type { Locale, MediaRef, PartnerOrigin } from "@as/contracts";
import Link from "next/link";
import { useState } from "react";
import { MediaImage } from "@/components/ui/MediaImage";
import styles from "./partnerReel.module.css";

export interface ReelPartner {
  slug: string;
  title: Record<Locale, string>;
  url: string;
  logo: MediaRef;
  origin: PartnerOrigin;
}

interface Props {
  locale: Locale;
  partners: ReelPartner[];
  labels: { heading: string; lead: string; all: string; pause: string; play: string; saudi: string; international: string };
}

/*
 * Partners as two strips of film crossing the frame. Each frame is a lit cell holding one
 * partner's logo; the partner's name runs along the film edge like edge print. The strips run in
 * opposite directions; hover or keyboard focus holds them, and the pause button stops them for
 * good (WCAG 2.2.2). Under reduced motion they stand still and scroll sideways instead.
 * Each strip holds its frames twice so the loop is seamless; the second copy is hidden from
 * assistive tech and the keyboard. The upper strip carries the Saudi partners and the lower one the
 * international partners; each is named by a slate taped to the film's leading end.
 */
/** Frames per pass: at 15rem a frame, 14 frames outrun a strip on a 2400px-wide screen with room to spare. */
const MIN_FRAMES = 14;

export function PartnerReel({ locale, partners, labels }: Props) {
  const [paused, setPaused] = useState(false);
  const rows = (["saudi", "international"] as const)
    .map((origin) => ({ origin, items: partners.filter((p) => p.origin === origin) }))
    .filter((row) => row.items.length > 0);

  // One pass must be wider than the widest strip, so a short row is repeated within the pass.
  const pass = (row: ReelPartner[]) => {
    const times = Math.max(1, Math.ceil(MIN_FRAMES / Math.max(1, row.length)));
    return Array.from({ length: times }, (_, t) => row.map((p) => ({ p, t }))).flat();
  };

  const frame = (p: ReelPartner, copy: number) => {
    const face = (
      <>
        <span className={styles.cell}>
          {p.logo.id ? (
            <MediaImage media={p.logo} locale={locale} className={styles.logo} fit="contain" />
          ) : (
            <span className={styles.nameplate}>{p.title[locale]}</span>
          )}
        </span>
        <span className={styles.edge} aria-hidden="true">{p.title[locale]}</span>
      </>
    );
    return (
      <li key={`${p.slug}-${copy}`} className={copy ? `${styles.frame} ${styles.repeat}` : styles.frame} aria-hidden={copy ? true : undefined}>
        {p.url ? (
          <a
            href={p.url}
            rel="noopener noreferrer"
            target="_blank"
            className={styles.frameLink}
            tabIndex={copy ? -1 : undefined}
            aria-label={copy ? undefined : p.title[locale]}
          >
            {face}
          </a>
        ) : (
          <div className={styles.frameLink}>{face}</div>
        )}
      </li>
    );
  };

  return (
    <section className={styles.section} aria-labelledby="partners-title" data-paused={paused ? "" : undefined}>
      <div className={`container ${styles.head}`}>
        <div>
          <h2 id="partners-title" className={styles.heading}>{labels.heading}</h2>
          <p className={styles.lead}>{labels.lead}</p>
        </div>
        <div className={styles.actions}>
          <button
            type="button"
            className={`btn btn-secondary ${styles.pause}`}
            aria-pressed={paused}
            onClick={() => { setPaused((v) => !v); }}
          >
            <span className={styles.pauseIcon} data-paused={paused ? "" : undefined} aria-hidden="true" />
            {paused ? labels.play : labels.pause}
          </button>
          <Link href={`/${locale}/partners`} className="btn btn-secondary">{labels.all}</Link>
        </div>
      </div>

      <div className={styles.cross}>
        {rows.map((row, r) => (
          <div key={row.origin} className={styles.strip} data-row={r} data-origin={row.origin}>
            <div className={styles.slate}>
              <p id={`partners-${row.origin}`} className={styles.tape}>{labels[row.origin]}</p>
            </div>
            <div className={styles.track}>
              <ul className={styles.frames} aria-labelledby={`partners-${row.origin}`}>{pass(row.items).map(({ p, t }) => frame(p, t))}</ul>
              <ul className={`${styles.frames} ${styles.copy}`} aria-hidden="true">{pass(row.items).map(({ p, t }) => frame(p, t + 1000))}</ul>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
