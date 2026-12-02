import type { CSSProperties } from "react";
import type { CustomBlockProps } from "../index";
import { COPY } from "./content";
import s from "./custom.module.css";

/** A smooth hump of bar heights, as v1 draws the voice inside your head. */
const INNER = Array.from({ length: 10 }, (_, i) =>
  Math.round(14 + 22 * Math.pow(Math.sin(Math.PI * (0.08 + (0.84 * i) / 9)), 1.4)),
);

/** v1's speech-like wave (ui.tsx speechWave(16, 44, 4, 4, 0.6, 0.4)): a jittered envelope. */
function speechWave(n: number, max: number, seed: number, min: number, pow: number, lo: number) {
  const jit = (i: number) => lo + (1 - lo) * Math.abs(Math.sin((i + seed) * 12.9898));
  return Array.from({ length: n }, (_, i) => {
    const env = Math.pow(Math.sin(Math.PI * (0.05 + (0.9 * i) / (n - 1))), pow);
    return Math.max(min, Math.round(min + (max - min) * env * jit(i)));
  });
}
const OUTER = speechWave(16, 44, 4, 4, 0.6, 0.4);

function Wave({
  heights,
  width,
  gap,
  delay,
  step,
  className,
}: {
  heights: number[];
  width: number;
  gap: number;
  delay: number;
  step: number;
  className: string | undefined;
}) {
  return (
    <span className={`${s.wave} ${className ?? ""}`} style={{ gap }} aria-hidden="true">
      {heights.map((h, i) => (
        <span
          key={i}
          style={{ width, height: h, animationDelay: `${delay + i * step}ms` } as CSSProperties}
        />
      ))}
    </span>
  );
}

/**
 * "You've never really heard your own voice" (v1 screen 12): what you hear inside your head next
 * to what others hear through the air. One picture with one description for screen readers.
 */
export function OwnVoiceFigure(_: CustomBlockProps<"own_voice_figure">) {
  const O = COPY.ownVoice;
  return (
    <figure className={s.hearGrid} role="img" aria-label={O.figure}>
      <div className={`${s.hearCard} ${s.hearInner}`}>
        <span className={`${s.hearPill} ${s.pillInner}`}>
          <i />
          {O.inner.pill}
        </span>
        <img src="/img/objects/larynx.webp" alt="" className={s.larynx} />
        <span className={`${s.hearCap} ${s.capInner}`}>{O.inner.cap}</span>
        <div className={s.waveSlot}>
          <Wave heights={INNER} width={6} gap={4} delay={200} step={40} className={s.waveInner} />
        </div>
        <span className={`${s.hearFoot} ${s.footInner}`}>{O.inner.foot}</span>
      </div>
      <div className={`${s.hearCard} ${s.hearOuter}`}>
        <span className={`${s.hearPill} ${s.pillOuter}`}>
          <i />
          {O.outer.pill}
        </span>
        <img src="/img/objects/mouth-waves.webp" alt="" className={s.mouth} />
        <span className={s.travelSlot} aria-hidden="true">
          <span className={s.travel} />
        </span>
        <img src="/img/objects/ear-waves.webp" alt="" className={s.ear} />
        <span className={`${s.hearCap} ${s.capOuter}`}>{O.outer.cap}</span>
        <div className={s.waveSlot}>
          <Wave heights={OUTER} width={3} gap={3} delay={300} step={30} className={s.waveOuter} />
        </div>
        <span className={`${s.hearFoot} ${s.footOuter}`}>{O.outer.foot}</span>
      </div>
    </figure>
  );
}
