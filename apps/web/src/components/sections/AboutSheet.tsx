import type { Locale, MediaRef } from "@as/contracts";
import Link from "next/link";
import { MediaImage } from "@/components/ui/MediaImage";
import { StatusNote } from "@/components/ui/StatusNote";
import { SOCIETY } from "@/content/society";
import type { Localized } from "@/content/types";
import type { Dictionary } from "@/i18n/types";
import type { Note } from "@/lib/site-sections";
import styles from "./aboutSheet.module.css";

type Person = { name: Localized; role: Localized; portrait: MediaRef };

/** First letter of the name itself, skipping a title such as "د." or "Dr.". */
const initial = (name: string) => name.trim().replace(/^(?:د|أ|Dr|Mr|Mrs|Ms)\.\s*/u, "").charAt(0);

/*
 * Chamber drawing, in the 800×420 box of its SVG. The General Assembly is the logo's film-strip arch:
 * a green band with sprocket holes vaulting over the Board, its members set into the band like frames
 * on film. The logo's ball rides an outer track as the arch draws in.
 */
const CX = 400;
const CY = 400;
const ARCH_R = 300;
const BAND = 46;
const BALL_R = 352;
const arc = (r: number) => `M ${CX - r} ${CY} A ${r} ${r} 0 0 1 ${CX + r} ${CY}`;
/** Places on the arch from 168° to 12°, so the lowest frames clear the Board's floor. */
const facePlaces = (count: number, rtl: boolean) =>
  Array.from({ length: count }, (_, n) => {
    const t = count === 1 ? 0.5 : n / (count - 1);
    const a = ((168 - t * 156) * Math.PI) / 180;
    const x = CX + ARCH_R * Math.cos(a);
    return {
      left: `${(((rtl ? 800 - x : x) / 800) * 100).toFixed(2)}%`,
      top: `${(((CY - ARCH_R * Math.sin(a)) / 420) * 100).toFixed(2)}%`,
      order: +(0.04 + t * 0.92).toFixed(3),
    };
  });

/**
 * The homepage About section as an animator's model sheet: the vision as the headline, the official
 * facts in the sheet's title block, the mission as a timing chart (each aim a key, eased in-betweens
 * between them), and the Society's governance as the cast: General Assembly members in the front
 * frames of the logo's film-strip arch over the Board of Directors, who stand on red-pencil
 * construction lines. Scroll draws the arch and lights the keys through --p (finished state without JS).
 */
export function AboutSheet({
  locale,
  dict,
  intro,
  vision,
  mission,
  assembly,
  board,
  notes,
}: {
  locale: Locale;
  dict: Dictionary;
  intro: string;
  vision: string | null;
  mission: readonly string[];
  assembly: { body: string; votingNote: string; members: readonly Person[] };
  board: readonly Person[];
  notes: { about: Note; vision: Note; assembly: Note; board: Note };
}) {
  const h = dict.home;
  const faces = facePlaces(assembly.members.length, locale === "ar");
  const digits = new Intl.NumberFormat(locale === "ar" ? "ar-SA-u-nu-latn" : "en");
  const statuses = [notes.about, notes.vision, notes.assembly, notes.board];
  const note = statuses.find((s) => s !== null) ?? null;

  return (
    <section className={styles.about} aria-labelledby="about-title" data-progress="">
      <div className={`container ${styles.sheet}`}>
        <span className={styles.fieldMarks} aria-hidden="true"><span /><span /><span /><span /></span>

        <div className={styles.head}>
          <div className={styles.headText}>
            <h2 id="about-title" className={styles.title}>{h.about.heading}</h2>
            {vision ? (
              <figure className={styles.vision}>
                <blockquote className={styles.visionText}><p>{vision}</p></blockquote>
                <figcaption className={styles.visionCaption}>{h.about.vision}</figcaption>
              </figure>
            ) : null}
            <p className={styles.intro}>{intro}</p>
          </div>
          <dl className={styles.titleBlock}>
            {SOCIETY.facts.map((f) => (
              <div key={f.key} className={styles.titleCell}>
                <dt>{h.about.facts[f.key]}</dt>
                <dd>{f.value[locale]}</dd>
              </div>
            ))}
          </dl>
        </div>

        {mission.length > 0 ? (
          <div className={styles.mission}>
            <h3 className={styles.subTitle}>{h.about.mission}</h3>
            <ul className={styles.chart} style={{ ["--count" as string]: mission.length }}>
              {mission.map((aim, i) => (
                <li key={aim} className={styles.key} style={{ ["--k" as string]: i }}>
                  <span className={styles.keyMark} aria-hidden="true" />
                  <span className={styles.inbetweens} aria-hidden="true"><span /><span /><span /><span /></span>
                  <span className={styles.aim}>{aim}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className={styles.governance}>
          <h3 className={styles.subTitle}>{h.governance.heading}</h3>
          <div className={styles.chamber}>
            <svg className={styles.arch} viewBox="0 0 800 420" aria-hidden="true" focusable="false">
              <defs>
                <linearGradient id="arch-band" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#5eab64" />
                  <stop offset="55%" stopColor="#89c16d" />
                  <stop offset="100%" stopColor="#c9d466" />
                </linearGradient>
                <radialGradient id="arch-ball" cx="35%" cy="30%" r="75%">
                  <stop offset="0%" stopColor="#ecd85d" />
                  <stop offset="100%" stopColor="#e44345" />
                </radialGradient>
                <mask id="arch-draw" maskUnits="userSpaceOnUse" x="0" y="0" width="800" height="420">
                  <path className={styles.drawMask} d={arc(ARCH_R)} pathLength={1} />
                </mask>
              </defs>
              {/* Construction: the inner floor line and the ball's track, in red pencil. */}
              <path className={styles.guide} d={arc(ARCH_R - BAND / 2 - 22)} />
              <path className={styles.track} d={arc(BALL_R)} />
              <line className={styles.floor} x1={CX - BALL_R - 30} y1={CY + 1} x2={CX + BALL_R + 30} y2={CY + 1} />
              <g mask="url(#arch-draw)">
                <path className={styles.band} d={arc(ARCH_R)} style={{ strokeWidth: BAND }} />
                <path className={styles.perfs} d={arc(ARCH_R - 13)} />
                <path className={styles.perfs} d={arc(ARCH_R + 13)} />
              </g>
              <g className={styles.rider}>
                <circle cx={CX + BALL_R} cy={CY} r="13" fill="url(#arch-ball)" />
              </g>
            </svg>

            {assembly.members.length > 0 ? (
              <ul className={styles.faces} aria-label={h.governance.assembly}>
                {assembly.members.map((m, i) => (
                  <li key={`${m.name.en}-${m.portrait.id}`} className={styles.face} style={{ ["--x" as string]: faces[i]?.left, ["--y" as string]: faces[i]?.top, ["--o" as string]: faces[i]?.order }}>
                    {m.portrait.id ? (
                      <MediaImage media={m.portrait} locale={locale} className={styles.faceImg} sizes="56px" />
                    ) : (
                      <span className={styles.faceInitial} aria-hidden="true">{initial(m.name[locale])}</span>
                    )}
                    <span className="visually-hidden">{m.name[locale]}</span>
                  </li>
                ))}
              </ul>
            ) : null}

            <div className={styles.stage}>
              <p className={styles.stageLabel}>{h.governance.board}</p>
              {board.length > 0 ? (
                <ul className={styles.cast}>
                  {board.map((m) => (
                    <li key={`${m.name.en}-${m.role.en}`} className={styles.lead}>
                      <span className={styles.construction}>
                        {m.portrait.id ? (
                          <MediaImage media={m.portrait} locale={locale} className={styles.leadImg} sizes="112px" />
                        ) : (
                          <span className={styles.leadInitial} aria-hidden="true">{initial(m.name[locale])}</span>
                        )}
                      </span>
                      <span className={styles.leadName}>{m.name[locale]}</span>
                      <span className={styles.leadRole}>{m.role[locale]}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={styles.stageEmpty}>{h.governance.boardEmpty.title}</p>
              )}
            </div>
          </div>

          <div className={styles.assemblyText}>
            <h4 className={styles.assemblyTitle}>
              {h.governance.assembly}
              {assembly.members.length > 0 ? (
                <span className={styles.count}>{h.about.assemblyCount.replace("{n}", digits.format(assembly.members.length))}</span>
              ) : null}
            </h4>
            <p className={styles.body}>{assembly.body}</p>
            {assembly.votingNote ? <p className={styles.vote}>{assembly.votingNote}</p> : null}
          </div>
        </div>

        <div className={styles.actions}>
          <Link href={`/${locale}/about`} className="btn btn-secondary">{dict.actions.aboutSociety}</Link>
          <StatusNote status={note} dict={dict} />
        </div>
      </div>
    </section>
  );
}
