import type { FunnelTemplateContent } from "@speakup/shared";
import type { CSSProperties, ReactNode } from "react";

type Art = NonNullable<FunnelTemplateContent<"reflection">["art"]>;

/**
 * Reflections' built-in pictures: flat, friendly figures that wave, nod and talk, drawn in the
 * screen's own colours (tokens), so they sit on the blue or navy page. Light stand-ins until the
 * owner uploads short looping videos (the `video` slot wins over the art). The motion is CSS
 * (`.ra-*` in globals.css) and stops under reduced motion.
 */
export function ReflectionArt({ art }: { art: Art }) {
  return (
    <svg viewBox="0 0 320 200" className="mx-auto w-full max-w-[320px]" aria-hidden>
      {ARTS[art]}
    </svg>
  );
}

/** Where a part turns: its own box's point, as a fraction (`transform-box: fill-box`). */
const pivot = (x: string, y: string, delay = 0): CSSProperties => ({
  transformOrigin: `${x} ${y}`,
  animationDelay: `${delay}ms`,
});

/** One figure standing at `x` (its feet at y 190). `wave`: its right arm waves; else it nods. */
function Figure({
  x,
  scale = 1,
  wave = false,
  delay = 0,
  tone = "var(--ink)",
}: {
  x: number;
  scale?: number;
  wave?: boolean;
  delay?: number;
  tone?: string;
}) {
  return (
    <g transform={`translate(${x} 190) scale(${scale})`}>
      <g className="ra-bob" style={pivot("50%", "100%", delay)}>
        {/* body */}
        <path d="M-30 0 C-30 -48 -22 -70 0 -70 C22 -70 30 -48 30 0 Z" fill={tone} opacity="0.9" />
        {/* left arm, resting */}
        <path
          d="M-24 -58 Q-38 -36 -32 -14"
          stroke={tone}
          strokeWidth="10"
          strokeLinecap="round"
          fill="none"
          opacity="0.9"
        />
        {/* right arm: waves from the shoulder */}
        <g className={wave ? "ra-wave" : undefined} style={pivot("0%", "100%", delay)}>
          <path
            d={wave ? "M24 -58 Q40 -80 34 -104" : "M24 -58 Q38 -36 32 -14"}
            stroke={tone}
            strokeWidth="10"
            strokeLinecap="round"
            fill="none"
            opacity="0.9"
          />
          {wave && <circle cx="34" cy="-108" r="7" fill="var(--card-2)" />}
        </g>
        {/* head: nods */}
        <g className="ra-nod" style={pivot("50%", "100%", delay + 200)}>
          <circle cx="0" cy="-92" r="20" fill="var(--card-2)" />
          <path d="M-20 -96 Q-18 -116 0 -116 Q18 -116 20 -96 Q10 -106 -20 -96 Z" fill={tone} />
        </g>
      </g>
    </g>
  );
}

/** Sound bars that pulse; `x` is the first bar, `heights` each bar's full height. */
function Bars({
  x,
  y,
  heights,
  gap = 12,
}: {
  x: number;
  y: number;
  heights: number[];
  gap?: number;
}) {
  return (
    <g>
      {heights.map((h, i) => (
        <rect
          key={i}
          className="ra-bar"
          style={pivot("50%", "50%", i * 120)}
          x={x + i * gap}
          y={y - h / 2}
          width="6"
          height={h}
          rx="3"
          fill="var(--brand)"
        />
      ))}
    </g>
  );
}

function SpeechBubble({ x, y, children }: { x: number; y: number; children?: ReactNode }) {
  return (
    <g className="ra-pulse" style={pivot("50%", "50%")}>
      <rect x={x} y={y} width="70" height="40" rx="14" fill="var(--card)" />
      <path d={`M${x + 14} ${y + 38} l-6 14 l18 -14 Z`} fill="var(--card)" />
      {children ?? <Bars x={x + 17} y={y + 20} heights={[10, 20, 14, 22]} />}
    </g>
  );
}

const ARTS: Record<Art, ReactNode> = {
  people: (
    <>
      <Figure x={90} scale={0.85} delay={300} />
      <Figure x={230} scale={0.85} delay={600} />
      <Figure x={160} wave />
    </>
  ),
  person: (
    <>
      <Figure x={130} wave />
      <SpeechBubble x={190} y={40} />
    </>
  ),
  speaker: (
    <>
      <Figure x={110} />
      <path
        d="M150 120 q14 -16 0 -32"
        stroke="var(--brand)"
        strokeWidth="5"
        fill="none"
        strokeLinecap="round"
        className="ra-pulse"
        style={pivot("0%", "50%")}
      />
      <path
        d="M166 132 q26 -28 0 -56"
        stroke="var(--brand)"
        strokeWidth="5"
        fill="none"
        strokeLinecap="round"
        className="ra-pulse"
        style={pivot("0%", "50%", 250)}
      />
      <path
        d="M182 144 q38 -40 0 -80"
        stroke="var(--brand)"
        strokeWidth="5"
        fill="none"
        strokeLinecap="round"
        className="ra-pulse"
        style={pivot("0%", "50%", 500)}
      />
      <Bars x={214} y={104} heights={[18, 40, 28, 56, 34, 22]} />
    </>
  ),
  "read-vs-heard": (
    <>
      {/* "read it": a page of text */}
      <rect x="40" y="40" width="100" height="130" rx="12" fill="var(--card)" />
      {[60, 76, 92, 108, 124, 140].map((y) => (
        <rect
          key={y}
          x="56"
          y={y}
          width={y === 140 ? 40 : 68}
          height="6"
          rx="3"
          fill="var(--line-2)"
        />
      ))}
      {/* "heard it": a voice, louder */}
      <Bars x={190} y={105} heights={[30, 70, 50, 110, 80, 46, 26]} gap={14} />
    </>
  ),
  soundwave: (
    <Bars
      x={22}
      y={100}
      heights={[
        16, 34, 58, 90, 120, 90, 140, 104, 70, 120, 80, 52, 96, 60, 38, 24, 12, 30, 18, 10, 6, 14,
        8,
      ]}
      gap={12.5}
    />
  ),
};
