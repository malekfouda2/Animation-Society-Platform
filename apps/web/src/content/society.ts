import type { Localized } from "./types";

export const SOCIETY = {
  name: { ar: "جمعية الرسوم المتحركة", en: "Animation Society" } as Localized,
  website: "https://animation.org.sa/",
  /** Society mailbox, from the 2026 profile's closing slide. */
  email: "info@animation.org.sa" as string | null,
  /** The Society's link page, from the same slide. */
  links: "https://linktr.ee/animksa",
  /**
   * Official registration line, as printed on every slide of the 2026 profile and on the letterhead.
   * All three official numbers are shown (Malek, 24 Nov 2026). English approved by the Society.
   */
  registration: {
    ar: "جمعية الرسوم المتحركة | رقم التسجيل 2189 | رقم القرار 74915 | تاريخ القرار 1443/04/10هـ | ترخيص وزارة العمل والتنمية الاجتماعية رقم 73739 | منطقة الرياض",
    en: "Animation Society | Registration no. 2189 | Decision no. 74915 | Decision date 10/04/1443 AH | Ministry of Labour and Social Development licence no. 73739 | Riyadh Region",
  } as Localized,
  /** The same official facts, one by one, for the home About section's title block. */
  facts: [
    { key: "founded", value: { ar: "1443هـ", en: "1443 AH" } },
    { key: "licence", value: { ar: "73739", en: "73739" } },
    { key: "registration", value: { ar: "2189", en: "2189" } },
    { key: "region", value: { ar: "الرياض", en: "Riyadh" } },
  ] as readonly { key: "founded" | "licence" | "registration" | "region"; value: Localized }[],
  phone: null as string | null,
  address: null as Localized | null,
  social: [] as readonly { label: string; url: string }[],
};

// The hero, About, vision, goals, board and General Assembly texts are page sections edited in the
// staff area (seeded from this file's earlier contents by `npm run content -w @as/api -- seed`).
