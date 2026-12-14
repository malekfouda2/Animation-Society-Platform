import { useId, type CSSProperties } from "react";

/*
 * Decorative vectors in the guideline palette, built only from exact geometry (circles, ellipses,
 * circular arcs, polygons) and drawn from the animator's toolkit: construction lines, squash and
 * stretch, motion arcs with spacing ticks, orbits as timing charts, the isometric cube.
 * Organic blob shapes were retired at Malek's request (12 Dec 2026). All decorative: aria-hidden,
 * no meaning carried. Provenance: docs/ARTWORK_REPLACEMENT.md, "Night studio vectors".
 */

interface ShapeProps {
  className?: string;
  style?: CSSProperties;
  /** Scroll parallax factor for components/motion/MotionEngine (e.g. 0.15). */
  speed?: number;
  /** Pointer depth in px for MotionEngine. */
  depth?: number;
}

const motionAttrs = (speed?: number, depth?: number) => ({
  ...(speed !== undefined ? { "data-speed": String(speed) } : {}),
  ...(depth !== undefined ? { "data-depth": String(depth) } : {}),
});

/**
 * The logo's ball as a lit planet: yellow-to-red sphere crossed by construction lines (equator,
 * meridian and a latitude), the way animators build a sphere before drawing over it.
 */
export function Planet({ className, style, speed, depth }: ShapeProps) {
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 400 400" className={className} style={style} aria-hidden="true" focusable="false" {...motionAttrs(speed, depth)}>
      <defs>
        <radialGradient id={`${id}-glow`} cx="50%" cy="50%" r="50%">
          <stop offset="55%" stopColor="#ecd85d" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#e44345" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}-ball`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ecd85d" />
          <stop offset="100%" stopColor="#e44345" />
        </linearGradient>
        <radialGradient id={`${id}-shade`} cx="35%" cy="28%" r="80%">
          <stop offset="0%" stopColor="#fff" stopOpacity="0.35" />
          <stop offset="45%" stopColor="#fff" stopOpacity="0" />
          <stop offset="100%" stopColor="#000" stopOpacity="0.35" />
        </radialGradient>
        <clipPath id={`${id}-clip`}>
          <circle cx="200" cy="200" r="120" />
        </clipPath>
      </defs>
      <circle cx="200" cy="200" r="200" fill={`url(#${id}-glow)`} />
      <circle cx="200" cy="200" r="120" fill={`url(#${id}-ball)`} />
      <g clipPath={`url(#${id}-clip)`} fill="none" stroke="#fff" strokeWidth="2" transform="rotate(-16 200 200)">
        <ellipse cx="200" cy="200" rx="120" ry="34" strokeOpacity="0.55" />
        <ellipse cx="200" cy="200" rx="44" ry="120" strokeOpacity="0.4" />
        <ellipse cx="200" cy="138" rx="98" ry="24" strokeOpacity="0.25" strokeDasharray="6 8" />
        <ellipse cx="200" cy="262" rx="98" ry="24" strokeOpacity="0.25" strokeDasharray="6 8" />
      </g>
      <circle cx="200" cy="200" r="120" fill={`url(#${id}-shade)`} />
    </svg>
  );
}

/**
 * Squash and stretch: one ball drawn four times falling along its arc, stretching as it speeds up
 * and squashing flat on the floor line.
 */
export function SquashStretch({ className, style, speed, depth }: ShapeProps) {
  const id = useId().replace(/:/g, "");
  // [cx, cy, rx, ry]: rest, falling, fast, contact.
  const keys: [number, number, number, number][] = [[40, 46, 22, 22], [108, 84, 20, 24], [166, 160, 18, 28], [206, 226, 30, 13]];
  return (
    <svg viewBox="0 0 250 260" className={className} style={style} aria-hidden="true" focusable="false" {...motionAttrs(speed, depth)}>
      <defs>
        <linearGradient id={`${id}-g`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ecd85d" />
          <stop offset="100%" stopColor="#e44345" />
        </linearGradient>
      </defs>
      <path d="M40 46 Q150 40 206 224" fill="none" stroke="#ecd85d" strokeOpacity="0.45" strokeWidth="1.5" strokeDasharray="3 6" />
      <line x1="150" y1="239" x2="250" y2="239" stroke="#fff" strokeOpacity="0.35" strokeWidth="1.5" />
      {keys.map(([cx, cy, rx, ry], i) => (
        <ellipse
          key={cx}
          cx={cx}
          cy={cy}
          rx={rx}
          ry={ry}
          fill={`url(#${id}-g)`}
          fillOpacity={0.35 + i * 0.2}
          transform={i === 1 || i === 2 ? `rotate(${i === 1 ? -24 : -12} ${cx} ${cy})` : undefined}
        />
      ))}
    </svg>
  );
}

/** An isometric cube: the 3D animator's first primitive, faces lit in the brand greens, edges inked. */
export function Cube({ className, style, speed, depth }: ShapeProps) {
  const id = useId().replace(/:/g, "");
  // Isometric cube centred in 250x260: top vertex (125,30), edge 100.
  const t = "125,30 212,80 125,130 38,80";
  const l = "38,80 125,130 125,230 38,180";
  const r = "125,130 212,80 212,180 125,230";
  return (
    <svg viewBox="0 0 250 260" className={className} style={style} aria-hidden="true" focusable="false" {...motionAttrs(speed, depth)}>
      <defs>
        <linearGradient id={`${id}-t`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ecd85d" />
          <stop offset="100%" stopColor="#89c16d" />
        </linearGradient>
        <linearGradient id={`${id}-l`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#89c16d" />
          <stop offset="100%" stopColor="#5eab64" />
        </linearGradient>
        <linearGradient id={`${id}-r`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#5eab64" />
          <stop offset="100%" stopColor="#2f6b3a" />
        </linearGradient>
      </defs>
      <polygon points={t} fill={`url(#${id}-t)`} />
      <polygon points={l} fill={`url(#${id}-l)`} />
      <polygon points={r} fill={`url(#${id}-r)`} />
      <g fill="none" stroke="#fff" strokeOpacity="0.6" strokeWidth="1.4" strokeLinejoin="round">
        <polygon points={t} />
        <polygon points={l} />
        <polygon points={r} />
      </g>
    </svg>
  );
}

/**
 * A motion arc: a true circular path in the green-to-yellow gradient, with spacing ticks that
 * crowd at both ends (ease in, ease out) and the ball on its key.
 */
export function MotionArc({ className, style, speed, depth, warm = false }: ShapeProps & { warm?: boolean }) {
  const id = useId().replace(/:/g, "");
  // Arc centred on the box's bottom-right corner, radius 520: from the bottom edge round to the right edge.
  const C = 600;
  const R = 520;
  const at = (a: number, r = R) => [C - Math.cos(a) * r, C - Math.sin(a) * r] as const;
  const ticks = Array.from({ length: 13 }, (_, i) => {
    const u = i / 12;
    const eased = u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2; // ease in-out spacing
    return eased * (Math.PI / 2);
  });
  const [bx, by] = at(ticks[7] ?? 0);
  return (
    <svg viewBox="0 0 600 600" className={className} style={style} aria-hidden="true" focusable="false" {...motionAttrs(speed, depth)}>
      <defs>
        <linearGradient id={`${id}-g`} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0%" stopColor={warm ? "#e44345" : "#89c16d"} />
          <stop offset="100%" stopColor="#ecd85d" />
        </linearGradient>
        <linearGradient id={`${id}-b`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ecd85d" />
          <stop offset="100%" stopColor="#e44345" />
        </linearGradient>
      </defs>
      <path d={`M${C - R} ${C} A${R} ${R} 0 0 1 ${C} ${C - R}`} fill="none" stroke={`url(#${id}-g)`} strokeWidth="10" strokeLinecap="round" />
      <path d={`M${C - R + 60} ${C} A${R - 60} ${R - 60} 0 0 1 ${C} ${C - R + 60}`} fill="none" stroke={`url(#${id}-g)`} strokeOpacity="0.4" strokeWidth="1.5" strokeDasharray="2 10" />
      <g stroke="#fff" strokeOpacity="0.7" strokeWidth="2" strokeLinecap="round">
        {ticks.map((a) => {
          const [x1, y1] = at(a, R + 14);
          const [x2, y2] = at(a, R + 34);
          return <line key={a.toFixed(4)} x1={x1.toFixed(1)} y1={y1.toFixed(1)} x2={x2.toFixed(1)} y2={y2.toFixed(1)} />;
        })}
      </g>
      <circle cx={bx.toFixed(1)} cy={by.toFixed(1)} r="22" fill={`url(#${id}-b)`} />
    </svg>
  );
}

/**
 * Orbits: concentric true ellipses on a common tilt, alternating solid and dashed, with keyframe
 * diamonds set on some rings, like a planet's paths drawn as a timing chart.
 */
export function Orbits({ className, style, speed, depth, rings = 9, tone = "green" }: ShapeProps & { rings?: number; tone?: "green" | "warm" }) {
  const id = useId().replace(/:/g, "");
  const stroke = tone === "green" ? `url(#${id}-g)` : `url(#${id}-w)`;
  return (
    <svg viewBox="-300 -300 600 600" className={className} style={style} aria-hidden="true" focusable="false" {...motionAttrs(speed, depth)}>
      <defs>
        <linearGradient id={`${id}-g`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#89c16d" />
          <stop offset="100%" stopColor="#ecd85d" />
        </linearGradient>
        <linearGradient id={`${id}-w`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#e44345" />
          <stop offset="100%" stopColor="#ecd85d" />
        </linearGradient>
      </defs>
      <g fill="none" stroke={stroke} strokeWidth="1.4" transform="rotate(-14)">
        {Array.from({ length: rings }, (_, i) => {
          const rx = 70 + i * (220 / rings);
          const ry = rx * 0.42;
          const a = 0.6 + i * 0.9; // keyframe position on this ring
          return (
            <g key={rx} opacity={1 - i / (rings + 3)}>
              <ellipse rx={rx} ry={ry} strokeDasharray={i % 2 ? "3 7" : undefined} />
              {i % 3 === 1 ? (
                <rect
                  x={-4}
                  y={-4}
                  width="8"
                  height="8"
                  fill="#ecd85d"
                  stroke="none"
                  transform={`translate(${(Math.cos(a) * rx).toFixed(1)} ${(Math.sin(a) * ry).toFixed(1)}) rotate(45)`}
                />
              ) : null}
            </g>
          );
        })}
      </g>
    </svg>
  );
}

/** Home hero only (restored at Malek's request, 14 Dec 2026). The logo's ball as a lit planet: yellow-to-red sphere with Saudi Arabia in green, in place of the original continents (Malek, 14 Dec 2026). */
export function SaudiPlanet({ className, style, speed, depth, continents = true }: ShapeProps & { continents?: boolean }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 400 400" className={className} style={style} aria-hidden="true" focusable="false" {...motionAttrs(speed, depth)}>
      <defs>
        <radialGradient id={`${id}-glow`} cx="50%" cy="50%" r="50%">
          <stop offset="55%" stopColor="#ecd85d" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#e44345" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}-ball`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ecd85d" />
          <stop offset="100%" stopColor="#e44345" />
        </linearGradient>
        <radialGradient id={`${id}-shade`} cx="35%" cy="28%" r="80%">
          <stop offset="0%" stopColor="#fff" stopOpacity="0.35" />
          <stop offset="45%" stopColor="#fff" stopOpacity="0" />
          <stop offset="100%" stopColor="#000" stopOpacity="0.35" />
        </radialGradient>
        <clipPath id={`${id}-clip`}>
          <circle cx="200" cy="200" r="120" />
        </clipPath>
      </defs>
      <circle cx="200" cy="200" r="200" fill={`url(#${id}-glow)`} />
      <circle cx="200" cy="200" r="120" fill={`url(#${id}-ball)`} />
      {continents ? (
        <g clipPath={`url(#${id}-clip)`}>
          {/* Saudi Arabia, simplified from its borders (equirectangular, x scaled by cos 24°). */}
          <path
            fill="#89c16d"
            stroke="#89c16d"
            strokeWidth="3"
            strokeLinejoin="round"
            d="M120.1 152.1 L128.9 153.6 L132.3 150.9 L141.4 143.7 L136.2 133.7 L153.4 128.0 L162.9 129.8 L175.4 137.1 L196.6 153.6 L211.3 154.3 L220.1 159.2 L225.6 159.1 L228.7 166.4 L232.7 173.3 L238.9 175.0 L239.7 181.0 L239.3 184.4 L244.4 191.7 L250.6 196.0 L253.9 206.8 L277.4 209.4 L282.6 215.4 L277.4 232.6 L253.9 241.2 L231.1 244.6 L224.0 248.3 L214.6 258.8 L212.3 255.8 L202.1 255.6 L191.6 254.9 L186.2 253.4 L184.0 261.2 L181.5 264.0 L180.1 260.1 L173.8 251.5 L169.1 243.8 L166.8 236.9 L161.3 230.9 L158.2 230.0 L152.7 221.4 L151.9 210.2 L148.0 200.8 L140.1 195.6 L137.8 190.5 L133.8 182.7 L129.9 175.8 L125.2 169.0 L121.3 162.9 L117.4 162.9 L119.2 155.5Z"
          />
        </g>
      ) : null}
      <circle cx="200" cy="200" r="120" fill={`url(#${id}-shade)`} />
    </svg>
  );
}

/** Home hero only (restored at Malek's request, 14 Dec 2026). Wobbly concentric contours (Visual Elements 2-1 and 4-1), stroked in brand colours. */
export function Contours({ className, style, speed, depth, rings = 9, tone = "green" }: ShapeProps & { rings?: number; tone?: "green" | "warm" }) {
  const id = useId().replace(/:/g, "");
  const stroke = tone === "green" ? `url(#${id}-g)` : `url(#${id}-w)`;
  return (
    <svg viewBox="-300 -300 600 600" className={className} style={style} aria-hidden="true" focusable="false" {...motionAttrs(speed, depth)}>
      <defs>
        <linearGradient id={`${id}-g`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#89c16d" />
          <stop offset="100%" stopColor="#ecd85d" />
        </linearGradient>
        <linearGradient id={`${id}-w`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#e44345" />
          <stop offset="100%" stopColor="#ecd85d" />
        </linearGradient>
      </defs>
      <g fill="none" stroke={stroke} strokeWidth="1.4">
        {Array.from({ length: rings }, (_, i) => {
          const r = 60 + i * (230 / rings);
          const k = 0.08 + i * 0.012;
          // A closed blob path: radius modulated by two low-frequency waves.
          const pts = Array.from({ length: 48 }, (__, j) => {
            const a = (j / 48) * Math.PI * 2;
            const rr = r * (1 + k * Math.sin(a * 3 + i * 0.6) + k * 0.6 * Math.cos(a * 2 - i));
            return `${(Math.cos(a) * rr).toFixed(1)},${(Math.sin(a) * rr * 0.86).toFixed(1)}`;
          });
          return <polygon key={r} points={pts.join(" ")} strokeLinejoin="round" opacity={1 - i / (rings + 3)} />;
        })}
      </g>
    </svg>
  );
}

/** A loose cluster of small gradient balls (Visual Elements 1/3 dots). */
export function Balls({ className, style, speed, depth, warm = true }: ShapeProps & { warm?: boolean }) {
  const id = useId().replace(/:/g, "");
  const dots: [number, number, number][] = [
    [40, 60, 14], [150, 30, 6], [220, 120, 22], [90, 170, 8], [280, 40, 10], [300, 200, 5], [20, 240, 9],
  ];
  return (
    <svg viewBox="0 0 320 260" className={className} style={style} aria-hidden="true" focusable="false" {...motionAttrs(speed, depth)}>
      <defs>
        <linearGradient id={`${id}-g`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ecd85d" />
          <stop offset="100%" stopColor={warm ? "#e44345" : "#5eab64"} />
        </linearGradient>
      </defs>
      {dots.map(([x, y, r]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r={r} fill={`url(#${id}-g)`} />
      ))}
    </svg>
  );
}
