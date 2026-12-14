"use client";

import { useState } from "react";
import type { Locale } from "@as/contracts";
import { MEMBERSHIP_TYPES, type MembershipType } from "@/content/membership";
import { SOCIETY } from "@/content/society";
import styles from "./sections.module.css";

export interface FlipLabels {
  show: string;
  hide: string;
  hint: string;
  requirements: string;
  rights: string;
  benefits: string;
}

/** Student and participant turn over together: they are the two entry-level, non-Assembly memberships. */
const groupOf = (key: MembershipType["key"]) => (key === "student" || key === "participant" ? "entry" : key);

/**
 * Home: the membership types as a hand of membership cards laid on the table. Hovering a card
 * (or tapping it, or pressing its button) turns it over to show the fee, requirements, rights and
 * benefits. The first two cards are one group and turn together. Card colours are the guideline
 * primaries with black ink (contrast ≥5.3:1). Both faces share one grid cell, so the card is always
 * tall enough for its back and nothing overflows onto the next card.
 */
export function MembershipDeck({ locale, grantedLabel, labels }: { locale: Locale; grantedLabel: string; labels: FlipLabels }) {
  const [turned, setTurned] = useState<ReadonlySet<string>>(() => new Set());
  const toggle = (group: string) => {
    setTurned((prev) => {
      const next = new Set(prev);
      if (next.has(group)) next.delete(group);
      else next.add(group);
      return next;
    });
  };
  const sep = locale === "ar" ? "، " : ", ";

  return (
    <ul className={styles.deck}>
      {MEMBERSHIP_TYPES.map((t, i) => {
        const group = groupOf(t.key);
        const isTurned = turned.has(group);
        const backId = `membership-back-${t.key}`;
        // Rights use the profile's one-line summary: item titles alone would mislead (the honorary
        // card's rights include "Voting", whose body says it has no vote).
        const sections = [
          { label: labels.requirements, text: t.requirements.items.map((it) => it.title[locale]).join(sep) },
          { label: labels.rights, text: t.rights.heading[locale] },
          { label: labels.benefits, text: t.benefits.items.map((it) => it.title[locale]).join(sep) },
        ];
        return (
          <li
            key={t.key}
            className={styles.card}
            data-type={t.key}
            data-group={group}
            data-turned={isTurned || undefined}
            style={{ ["--k" as string]: i, ["--enter-i" as string]: i, ["--deal-r" as string]: `${(i - (MEMBERSHIP_TYPES.length - 1) / 2) * 12}deg` }}
            data-enter="deal"
          >
            <div className={styles.cardFlip}>
              <div className={`${styles.cardFace} ${styles.cardFront}`}>
                <span className={styles.cardSociety}>
                  {SOCIETY.name[locale]}
                  <svg className={styles.cardTurnIcon} viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3" />
                    <path d="M18 3v4h-4M6 21v-4h4" />
                  </svg>
                </span>
                <span className={styles.cardName}>{t.name[locale]}</span>
                <span className={styles.cardWho}>{t.who[locale]}</span>
                {t.granted ? <span className={styles.cardGranted}>{grantedLabel}</span> : null}
              </div>
              <div id={backId} className={`${styles.cardFace} ${styles.cardBack}`}>
                <span className={styles.backName}>{t.name[locale]}</span>
                <span className={styles.backFee}>{t.fee[locale]}</span>
                <dl className={styles.backList}>
                  {sections.map((s) => (
                    <div key={s.label}>
                      <dt>{s.label}</dt>
                      <dd>{s.text}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </div>
            <button
              type="button"
              className={styles.cardTurn}
              aria-expanded={isTurned}
              aria-controls={backId}
              aria-label={`${isTurned ? labels.hide : labels.show} ${t.name[locale]}`}
              title={labels.hint}
              onClick={() => {
                toggle(group);
              }}
            />
          </li>
        );
      })}
    </ul>
  );
}
