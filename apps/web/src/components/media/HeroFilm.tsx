"use client";

import { useEffect, useRef, useState } from "react";

interface Props {
  src: string;
  poster: string;
  className?: string;
}

/** Seconds before the end at which the film fades out, so the loop restarts from black, not with a cut. */
const FADE_OUT_AT = 1.2;

/**
 * A page hero's background film: muted, no controls, decorative (hidden from assistive tech; the
 * same film with its own controls and caption is on the homepage). It plays only while on screen,
 * never under reduced motion or Save-Data, and without JavaScript the poster shows as a still.
 * Each loop fades out near the end and back in from the start, so the restart reads as a dissolve.
 * State goes out on data-state: "still" (poster), "idle" (waiting to play), "playing", "fading".
 */
export function HeroFilm({ src, poster, className }: Props) {
  const ref = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<"still" | "idle" | "playing" | "fading">("still");

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
    let visible = false;

    const allowed = () => !reduce.matches && !saveData;
    const sync = () => {
      if (allowed() && visible) {
        setState((s) => (s === "still" ? "idle" : s));
        void video.play().catch(() => { setState("still"); });
      } else {
        video.pause();
        if (!allowed()) setState("still");
      }
    };
    const onPlaying = () => { setState("playing"); };
    const onTime = () => {
      if (video.duration && video.duration - video.currentTime < FADE_OUT_AT) setState("fading");
    };
    const onEnded = () => {
      video.currentTime = 0;
      void video.play().catch(() => { setState("still"); });
    };

    const io = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? false;
      sync();
    }, { threshold: 0.05 });
    io.observe(video);
    reduce.addEventListener("change", sync);
    video.addEventListener("playing", onPlaying);
    video.addEventListener("timeupdate", onTime);
    video.addEventListener("ended", onEnded);
    return () => {
      io.disconnect();
      reduce.removeEventListener("change", sync);
      video.removeEventListener("playing", onPlaying);
      video.removeEventListener("timeupdate", onTime);
      video.removeEventListener("ended", onEnded);
    };
  }, []);

  return (
    <video
      ref={ref}
      className={className}
      data-state={state}
      src={src}
      poster={poster}
      muted
      playsInline
      preload="metadata"
      disablePictureInPicture
      disableRemotePlayback
      aria-hidden="true"
      tabIndex={-1}
    />
  );
}
