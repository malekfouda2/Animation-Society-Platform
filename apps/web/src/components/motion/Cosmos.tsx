"use client";

import { useEffect, useRef } from "react";
import styles from "./cosmos.module.css";

/**
 * The public site's sky: a fixed layer behind every public page, so no stretch of the page is a
 * flat black void. Back to front:
 * - nebula: four blurred clouds in the logo's colours (green, light green, yellow, red) that drift
 *   slowly and swing round as the page scrolls, so each part of a page sits in a different light;
 * - two star fields that scroll slower than the page (parallax), the near one twinkling;
 * - planets: balls in the logo-ball gradients at several depths. Far ones are small, dim and soft
 *   focus; near ones are large and partly off-screen at the edges. Each floats on its own loop and
 *   drifts past at its own scroll speed, wrapping round so the sky never runs out;
 * - two balls at the viewport edges that bounce now and then (three decaying bounces, then rest),
 *   and an occasional brand-coloured shooting star.
 *
 * Decorative (aria-hidden, no pointer events). One passive scroll listener writes transforms in a
 * rAF and does nothing while scroll is still; no DOM reads in the frame. Under reduced motion
 * everything stays still in its starting position.
 */

type Tone = "ball" | "green" | "lime" | "dusk";
interface Body {
  /** Inline position (logical: start edge in LTR, end edge mirrored in RTL via CSS). */
  x: string;
  /** Starting height as a fraction of the viewport. */
  y: number;
  /** Diameter. */
  size: string;
  /** Scroll speed relative to the page (0 = fixed, 1 = moves with the page). */
  depth: number;
  tone: Tone;
  ring?: boolean;
  /** Far bodies: soft focus and dimmer. */
  far?: boolean;
  /** Float loop length (s) and delay, so no two bodies move in step. */
  loop: number;
  delay: number;
  /** Hidden on narrow screens to keep reading space clear. */
  wide?: boolean;
}

const BODIES: readonly Body[] = [
  { x: "88%", y: 0.16, size: "clamp(5.5rem, 4rem + 6vw, 11rem)", depth: 0.18, tone: "ball", ring: true, loop: 14, delay: 0 },
  { x: "-4%", y: 0.62, size: "clamp(7rem, 5rem + 9vw, 15rem)", depth: 0.32, tone: "green", loop: 18, delay: -6 },
  { x: "12%", y: 0.22, size: "clamp(1.4rem, 1rem + 1vw, 2.2rem)", depth: 0.08, tone: "lime", far: true, loop: 11, delay: -3 },
  { x: "3%", y: 0.3, size: "clamp(1.8rem, 1.4rem + 1.4vw, 3rem)", depth: 0.12, tone: "dusk", far: true, loop: 13, delay: -8 },
  { x: "46%", y: 0.04, size: "clamp(1rem, 0.8rem + 0.6vw, 1.5rem)", depth: 0.05, tone: "ball", far: true, loop: 9, delay: -2, wide: true },
  { x: "94%", y: 0.5, size: "clamp(1.6rem, 1.2rem + 1.4vw, 2.6rem)", depth: 0.22, tone: "lime", loop: 12, delay: -5, wide: true },
  { x: "97%", y: 0.88, size: "clamp(3rem, 2rem + 3.5vw, 6rem)", depth: 0.45, tone: "ball", ring: true, loop: 16, delay: -10, wide: true },
  { x: "60%", y: 0.36, size: "clamp(0.8rem, 0.6rem + 0.5vw, 1.2rem)", depth: 0.03, tone: "green", far: true, loop: 10, delay: -4, wide: true },
];

/** Star tiles: the layers are one tile taller than the viewport and wrap by one tile. */
const TILE_FAR = 320;
const TILE_NEAR = 460;

export function Cosmos() {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const nebula = root.querySelector<HTMLElement>("[data-nebula]");
    const far = root.querySelector<HTMLElement>("[data-stars='far']");
    const near = root.querySelector<HTMLElement>("[data-stars='near']");
    const bodies = Array.from(root.querySelectorAll<HTMLElement>("[data-body]"));
    let vh = window.innerHeight;
    let span = 1;
    let frame = 0;
    let last = -1;

    const measure = () => {
      vh = window.innerHeight;
      span = Math.max(1, document.documentElement.scrollHeight - vh);
      last = -1;
    };
    const mod = (n: number, m: number) => ((n % m) + m) % m;

    const draw = () => {
      frame = 0;
      const sy = window.scrollY;
      if (sy === last) return;
      last = sy;
      const t = Math.min(1, sy / span);
      if (nebula) nebula.style.transform = `rotate(${(t * 140 - 20).toFixed(2)}deg) scale(${(1 + t * 0.25).toFixed(3)})`;
      if (far) far.style.transform = `translate3d(0, ${(-mod(sy * 0.04, TILE_FAR)).toFixed(1)}px, 0)`;
      if (near) near.style.transform = `translate3d(0, ${(-mod(sy * 0.1, TILE_NEAR)).toFixed(1)}px, 0)`;
      for (let i = 0; i < bodies.length; i++) {
        const el = bodies[i];
        const b = BODIES[i];
        if (!el || !b) continue;
        // The body travels a loop one viewport plus margin tall, re-entering from below.
        const loop = vh * 1.6;
        const y = mod(b.y * vh - sy * b.depth + vh * 0.3, loop) - vh * 0.3;
        el.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0)`;
      }
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(draw); };
    const onResize = () => { measure(); onScroll(); };

    measure();
    draw();
    root.dataset.live = "";
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize);
    // Page height changes as images and fonts load.
    const ro = new ResizeObserver(onResize);
    ro.observe(document.body);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      ro.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div ref={rootRef} className={styles.cosmos} aria-hidden="true">
      <div className={styles.nebula} data-nebula="">
        <i data-c="green" />
        <i data-c="yellow" />
        <i data-c="red" />
        <i data-c="lime" />
      </div>
      <div className={styles.stars} data-stars="far" />
      <div className={styles.stars} data-stars="near" />
      <span className={styles.comet} />
      {BODIES.map((b, i) => (
        <span
          key={`${b.tone}-${String(i)}`}
          className={styles.body}
          data-body=""
          data-wide={b.wide ? "" : undefined}
          style={{ insetInlineStart: b.x, insetBlockStart: 0, transform: `translate3d(0, ${String(b.y * 100)}vh, 0)` }}
        >
          <span
            className={styles.planet}
            data-tone={b.tone}
            data-ring={b.ring ? "" : undefined}
            data-far={b.far ? "" : undefined}
            style={{ ["--size" as string]: b.size, ["--loop" as string]: `${String(b.loop)}s`, ["--delay" as string]: `${String(b.delay)}s` }}
          />
        </span>
      ))}
      <span className={styles.bouncer} data-side="start"><i /></span>
      <span className={styles.bouncer} data-side="end"><i /></span>
    </div>
  );
}
