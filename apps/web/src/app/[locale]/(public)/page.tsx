import Image from "next/image";
import Link from "next/link";
import { Balls, SaudiPlanet, Contours, Cube, MotionArc, Planet, SquashStretch } from "@/components/art/Shapes";
import { IntroFilm } from "@/components/media/IntroFilm";
import { Journey } from "@/components/sections/Journey";
import { AboutSheet } from "@/components/sections/AboutSheet";
import { PartnerReel } from "@/components/sections/PartnerReel";
import { MembershipDeck } from "@/components/sections/MembershipDeck";
import { Art } from "@/components/ui/Art";
import { BrandIcon } from "@/components/ui/BrandIcon";
import { EmptyState } from "@/components/ui/EmptyState";
import { MediaImage } from "@/components/ui/MediaImage";
import { StatusNote } from "@/components/ui/StatusNote";
import { ARTWORK, VIDEOS } from "@/config/artwork";
import { FIELDS } from "@/content/fields";
import { MEMBERSHIP_INTRO } from "@/content/membership";
import { getDictionary } from "@/i18n";
import { resolveLocale } from "@/i18n/locale-params";
import { coverKey, publishedList } from "@/lib/public-content";
import { siteSections } from "@/lib/site-sections";
import styles from "./home.module.css";

/*
 * Home: one continuous night-studio journey. Brand shapes float on parallax layers
 * (data-speed / data-depth, driven by components/motion/MotionEngine) and sections scrub with
 * scroll through --p (data-progress). Without JS or under reduced motion every layer is static and
 * every scrubbed section shows its finished state.
 */
export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  const dict = getDictionary(locale);
  const h = dict.home;
  // Published content from the API; if it can't be reached the sections show their empty state.
  const [projects, partnerList, postList, { ABOUT, BOARD, GENERAL_ASSEMBLY, HERO, OBJECTIVES, OBJECTIVES_META, VISION_MISSION }] = await Promise.all([
    publishedList("project"),
    publishedList("partner"),
    publishedList("post"),
    siteSections(),
  ]);
  const featured = projects.ok ? projects.items[0] : undefined;
  const partners = partnerList.ok ? partnerList.items : [];
  const posts = postList.ok ? postList.items.slice(0, 3) : [];
  const dateFmt = new Intl.DateTimeFormat(locale === "ar" ? "ar-SA-u-ca-gregory-nu-latn" : "en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const fieldName = (slug: string) => FIELDS.find((f) => f.slug === slug)?.name[locale] ?? slug;
  const digits = new Intl.NumberFormat(locale === "ar" ? "ar-SA" : "en");
  const countdown = [3, 2, 1].map((n) => digits.format(n));
  const film = VIDEOS.intro[locale];

  return (
    <>
      {/* 1. Hero: the logo's ball as a planet inside the brand's contour rings (restored 14 Dec 2026) */}
      <section className={styles.hero} aria-labelledby="home-title">
        <div className={styles.heroArt} aria-hidden="true">
          <div className={styles.heroGlow} />
          <Contours className={styles.heroRings} rings={11} speed={0.12} depth={14} />
          <SaudiPlanet className={styles.heroPlanet} speed={0.28} depth={26} />
          <span className={styles.orbit}>
            <span className={styles.orbitBall} />
          </span>
          <span className={`${styles.orbit} ${styles.orbitWide}`}>
            <span className={`${styles.orbitBall} ${styles.orbitBallGreen}`} />
          </span>
          <SquashStretch className={styles.heroBlobA} speed={-0.2} depth={-36} />
          <Cube className={styles.heroBlobB} speed={0.35} depth={44} />
          <MotionArc className={styles.heroArc} speed={0.18} depth={-18} />
          <Balls className={styles.heroBallsA} speed={0.45} depth={60} />
          <Balls className={styles.heroBallsB} warm={false} speed={-0.3} depth={-50} />
        </div>
        <div className={`container ${styles.heroCopy}`}>
          <h1 id="home-title" className={styles.heroTitle}>{HERO.title[locale]}</h1>
          <p className={styles.heroBody}>{HERO.body[locale]}</p>
          <div className={styles.actions}>
            <Link href={`/${locale}/membership`} className="btn btn-primary">
              {dict.actions.exploreMembership}
            </Link>
            <Link href={`/${locale}/about`} className="btn btn-secondary">
              {dict.actions.aboutSociety}
            </Link>
          </div>
        </div>
        <a href="#video-title" className={styles.scrollCue}>
          <span className={styles.scrollBall} aria-hidden="true" />
          {h.hero.scroll}
        </a>
      </section>

      {/* 2. Video: a cinema screen. The film countdown leader runs 3-2-1 over the poster as you scroll,
          then the Society's introduction film (Arabic on /ar, English on /en) is ready to play. */}
      <section className={styles.video} aria-labelledby="video-title" data-progress="">
        <div className={styles.beam} aria-hidden="true" data-enter="beam">
          <span className={styles.beamDust} data-speed="-0.12" />
        </div>
        <div className="container">
          <h2 id="video-title" className={styles.videoTitle} data-enter="rise">{h.video.heading}</h2>
          <div className={styles.screen} data-enter="power" style={{ ["--enter-i" as string]: 2 }}>
            <IntroFilm
              src={film.src}
              poster={film.poster}
              width={VIDEOS.intro.width}
              height={VIDEOS.intro.height}
              label={h.video.label}
              playLabel={h.video.play}
              caption={h.video.caption}
            />
            <div className={styles.leader} aria-hidden="true">
              <span className={styles.leaderSweep} />
              <span className={styles.leaderRing} />
              <span className={`${styles.leaderRing} ${styles.leaderRingInner}`} />
              <span className={styles.leaderCross} />
              {countdown.map((n, k) => (
                <span key={n} className={styles.leaderNum} style={{ ["--k" as string]: k }}>{n}</span>
              ))}
            </div>

          </div>
        </div>
      </section>

      {/* 3. About and governance as one model sheet: vision, official facts, the mission as a timing
          chart, and the General Assembly's chamber around the Board of Directors. */}
      <AboutSheet
        locale={locale}
        dict={dict}
        intro={ABOUT.intro[locale]}
        vision={VISION_MISSION.vision?.[locale] ?? null}
        mission={VISION_MISSION.mission?.[locale] ?? []}
        assembly={{ body: GENERAL_ASSEMBLY.body[locale], votingNote: GENERAL_ASSEMBLY.votingNote[locale], members: GENERAL_ASSEMBLY.members }}
        board={BOARD.members}
        notes={{ about: ABOUT.status, vision: VISION_MISSION.status, assembly: GENERAL_ASSEMBLY.status, board: BOARD.status }}
      />

      {/* 4. Objectives: a zoetrope. On wide screens the section pins and scrolling spins the drum
          until each objective faces you; elsewhere the strip is laid out flat. */}
      <section
        className={styles.objectives}
        aria-labelledby="objectives-title"
        data-progress="pin"
        style={{ ["--count" as string]: OBJECTIVES.length }}
      >
        <div className={styles.objectivesStage}>
          <div className={`container ${styles.objectivesHead}`} data-enter="rise">
            <h2 id="objectives-title" className={styles.objectivesTitle}>{h.objectives.heading}</h2>
            <p className={styles.objectivesLead}>{h.objectives.lead}</p>
          </div>
          <div className={styles.zoetrope} data-enter="zoetrope" style={{ ["--enter-i" as string]: 1 }}>
            <span className={styles.drumRim} aria-hidden="true" />
            <ul className={styles.drum}>
              {OBJECTIVES.map((o, i) => (
                <li key={o.key} className={styles.slot} style={{ ["--k" as string]: i }}>
                  <span className={styles.slits} aria-hidden="true" />
                  <div className={styles.slotFace}>
                    <BrandIcon name={o.icon} size={64} className={styles.slotIcon} />
                    <h3 className={styles.slotTitle}>{o.title[locale]}</h3>
                  </div>
                  <span className={`${styles.slits} ${styles.slitsLow}`} aria-hidden="true" />
                </li>
              ))}
            </ul>
            <span className={styles.drumShadow} aria-hidden="true" />
          </div>
          <div className={`container ${styles.objectivesFoot}`}>
            <span className={styles.ticks} aria-hidden="true">
              {OBJECTIVES.map((o, i) => (
                <span key={o.key} style={{ ["--k" as string]: i }} />
              ))}
            </span>
            <StatusNote status={OBJECTIVES_META.status} dict={dict} />
          </div>
        </div>
      </section>

      {/* 5. Fields: four techniques as one big list. Each name moves the way its technique moves
          (line boil, extrusion, stop-motion hops, half drawn/half modelled) and the light table
          shows its drawing. */}
      <section className={styles.fields} aria-labelledby="fields-title">
        <div className={`container ${styles.fieldsGrid}`}>
          <div className={styles.fieldsHead} data-enter="rise">
            <h2 id="fields-title" className={styles.fieldsTitle}>{h.fields.heading}</h2>
            <p className={styles.fieldsLead}>{h.fields.lead}</p>
          </div>
          <ul className={styles.techList}>
            {FIELDS.map((field, i) => {
              const art = ARTWORK[field.art];
              return (
                <li key={field.slug} className={styles.tech} data-tech={field.slug} data-enter="slide" style={{ ["--enter-i" as string]: i }}>
                  <Link href={`/${locale}/fields#${field.slug}`} className={styles.techLink}>
                    <span className={styles.techName}>{field.name[locale]}</span>
                    <span className={styles.techSummary}>{field.summary[locale]}</span>
                    <span className={styles.techThumb} aria-hidden="true">
                      <Image src={art.src} width={art.width} height={art.height} alt="" unoptimized />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          <div className={styles.lightTable} aria-hidden="true" data-enter="drop" style={{ ["--enter-i" as string]: 2 }}>
            <div className={styles.sheet}>
              <span className={styles.pegs}><span /><span /><span /></span>
              <span className={styles.sheetArts}>
                {FIELDS.map((field) => {
                  const art = ARTWORK[field.art];
                  return <Image key={field.slug} src={art.src} width={art.width} height={art.height} alt="" unoptimized className={styles.sheetArt} />;
                })}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 6. Membership: the bouncing-ball journey, then the membership cards on the table. */}
      <section className={styles.membership} aria-labelledby="membership-title">
        <Planet className={styles.membershipPlanet} speed={0.3} depth={24} />
        <div className="container">
          <h2 id="membership-title" className={styles.membershipTitle} data-enter="rise">{h.membership.heading}</h2>
          <p className={styles.membershipLead} data-enter="rise" style={{ ["--enter-i" as string]: 1 }}>{MEMBERSHIP_INTRO.why[locale]}</p>
          <h3 className={styles.subhead} data-enter="rise">{h.membership.journey}</h3>
          <Journey locale={locale} />
          <h3 className={styles.subhead} data-enter="rise">{h.membership.types}</h3>
          <MembershipDeck locale={locale} grantedLabel={h.membership.granted} labels={h.membership.flip} />
          <div className={styles.membershipFoot} data-enter="rise">
            <p>{h.membership.plansNote}</p>
            <Link href={`/${locale}/membership`} className="btn btn-primary">
              {dict.actions.exploreMembership}
            </Link>
          </div>
        </div>
      </section>

      {/* 7. Projects: the featured initiative as a lit cinema poster in a marquee frame. */}
      <section className={styles.projects} aria-labelledby="projects-title">
        <div className={`container ${styles.projectsGrid}`}>
          <div className={styles.projectsText} data-enter="rise">
            <h2 id="projects-title" className={styles.projectsTitle}>{h.projects.heading}</h2>
            <p className={styles.projectsLead}>{h.projects.lead}</p>
            <p className={styles.sectionLink}>
              <Link href={`/${locale}/projects`}>{dict.actions.allProjects}</Link>
            </p>
          </div>
          {featured ? (
            <div className={styles.posterSlot} data-enter="drop" style={{ ["--enter-i" as string]: 1 }}>
            <article className={styles.marquee}>
              <Link href={`/${locale}/projects/${featured.slug}`} className={styles.poster}>
                <span className={styles.posterArt}>
                  {featured.data.image.id ? (
                    <MediaImage media={featured.data.image} locale={locale} className={styles.posterImg} />
                  ) : (
                    <Art name={coverKey(featured.data.cover)} locale={locale} className={styles.posterImg} sizes="(min-width: 64rem) 30rem, 100vw" />
                  )}
                </span>
                <span className={styles.posterBody}>
                  <span className={styles.posterTitle}>{featured.data.title[locale]}</span>
                  <span className={styles.posterSummary}>{featured.data.summary[locale]}</span>
                  <span className={styles.billing}>
                    {featured.data.field ? <span>{dict.projectsPage.field}: {fieldName(featured.data.field)}</span> : null}
                    <span>{dict.projectsPage.progress}: {featured.data.progressLabel[locale]}</span>
                  </span>
                  <span className={styles.posterMore}>{dict.actions.viewDetails}</span>
                </span>
              </Link>
            </article>
            </div>
          ) : (
            <EmptyState title={h.projects.empty.title} body={h.projects.empty.body} icon="flag" />
          )}
        </div>
      </section>

      {/* 10. Partners on two strips of film crossing the frame. */}
      {partners.length > 0 ? (
        <PartnerReel
          locale={locale}
          partners={partners.map(({ slug, data }) => ({ slug, title: data.title, url: data.url, logo: data.logo, origin: data.origin }))}
          labels={{ heading: h.partners.heading, lead: h.partners.lead, all: h.partners.all, pause: h.partners.pause, play: h.partners.play, saudi: h.partners.saudi, international: h.partners.international }}
        />
      ) : (
        <section className={styles.credits} aria-labelledby="partners-empty-title">
          <div className={`container ${styles.roll}`}>
            <div className={styles.creditBlock} data-enter="roll">
              <h2 id="partners-empty-title" className={styles.creditRole}>{h.partners.heading}</h2>
              <p className={styles.creditName}>{h.partners.empty.title}</p>
              <p className={styles.creditNote}>{h.partners.empty.body}</p>
              <Link href={`/${locale}/contact`} className="btn btn-secondary">{dict.actions.contact}</Link>
            </div>
          </div>
        </section>
      )}

      {/* 11. News and events as the film's end credits, rolling into the footer's closing line. */}
      <section className={styles.credits} aria-label={h.news.heading}>
        <div className={`container ${styles.roll}`}>
          <div className={styles.creditBlock} data-enter="roll">
            <h2 className={styles.creditRole}>{h.news.heading}</h2>
            {posts.length === 0 ? (
              <>
                <p className={styles.creditName}>{h.news.empty.title}</p>
                <p className={styles.creditNote}>{h.news.empty.body}</p>
                <Link href={`/${locale}/projects`} className="btn btn-secondary">{dict.actions.allProjects}</Link>
              </>
            ) : (
              <>
                <ul className={styles.creditList}>
                  {posts.map(({ slug, data }) => (
                    <li key={slug}>
                      <time dateTime={data.date} className={styles.creditNote}>{dateFmt.format(new Date(`${data.date}T12:00:00Z`))}</time>
                      <Link href={`/${locale}/news/${slug}`} className={styles.creditName}>{data.title[locale]}</Link>
                    </li>
                  ))}
                </ul>
                <Link href={`/${locale}/news`} className="btn btn-secondary">{h.news.all}</Link>
              </>
            )}
          </div>
        </div>
      </section>
      {/* 12. The closing invitation is the footer's statement ("Let's make it move"). */}
    </>
  );
}
