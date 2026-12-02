/** Inline line icons (24px grid), from the design sources. Decorative unless a label is passed. */

const P = {
  back: "M15 5l-7 7 7 7",
  check: "M5 12.5l4.5 4.5L19 7.5",
  arrow: "M5 12h14M13 6l6 6-6 6",
  chevron: "M9 6l6 6-6 6",
  chevronDown: "M6 9l6 6 6-6",
  close: "M6 6l12 12M18 6L6 18",
  minus: "M6 12h12",
  clock: "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2",
  lock: "M7 10.5h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2zM8 10.5V7a4 4 0 0 1 8 0v3.5",
  search: "M11 4.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM20 20l-4.4-4.4",
  calendar:
    "M5.5 5h13a2 2 0 0 1 2 2v11.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3.5 10h17M8 3v4M16 3v4M12 13v5M9.5 15.5h5",
  mail: "M5 5.5h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2zM3.5 7l8.5 6 8.5-6",
  copy: "M10 8h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2zM16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8",
  compass: "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM15.5 8.5l-2 5-5 2 2-5z",
  shield: "M12 3l7.5 3v5.5c0 4.6-3.2 8.3-7.5 9.5-4.3-1.2-7.5-4.9-7.5-9.5V6z",
  alert: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7.5v5.5M12 16.5h.01",
  replay: "M4 12a8 8 0 1 0 2.3-5.7M4 4v4h4",
  play: "M8 5.5v13l10.5-6.5z",
  ear: "M7 9a5 5 0 0 1 10 0c0 3-3 4-3 7a3 3 0 0 1-6 0",
  eye: "M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  eyeOff:
    "M4 4l16 16M10.6 6.1A9.8 9.8 0 0 1 12 6c6 0 9.5 6 9.5 6a16 16 0 0 1-2.8 3.4M6.5 7.6A16 16 0 0 0 2.5 12s3.5 6 9.5 6a9.6 9.6 0 0 0 4.4-1M9.9 10a3 3 0 0 0 4.1 4.1",
  stutter: "M3 12h1M6.5 9v6M10 6v12M13.5 9v6M17 7v10M20.5 11v2",
  gift: "M4.5 11h15v9h-15zM3.5 7.5h17V11h-17zM12 7.5V20M12 7.5C10.5 4.5 7 4 7 6.3 7 7.5 9 7.5 12 7.5zM12 7.5c1.5-3 5-3.5 5-1.2 0 1.2-2 1.2-5 1.2z",
  thumbUp:
    "M7 10v11M15 5.9 14 10h5.8a2 2 0 0 1 1.9 2.6l-2.3 8a2 2 0 0 1-1.9 1.4H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.8a2 2 0 0 0 1.8-1.1L12 2a3.1 3.1 0 0 1 3 3.9z",
  thumbDown:
    "M17 14V3M9 18.1 10 14H4.2a2 2 0 0 1-1.9-2.6l2.3-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.8a2 2 0 0 0-1.8 1.1L12 22a3.1 3.1 0 0 1-3-3.9z",
  mic: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21",
  /* Q16 habit icons */
  palm: "M7 12V6.5a1.5 1.5 0 0 1 3 0V11M10 11V4.5a1.5 1.5 0 0 1 3 0V11M13 11V5.5a1.5 1.5 0 0 1 3 0V12M16 10a1.5 1.5 0 0 1 3 0v3.5A7.5 7.5 0 0 1 11.5 21 6.5 6.5 0 0 1 5 14.5V12a1.5 1.5 0 0 1 3 0",
  question:
    "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01",
  dots: "M6 12h.01M12 12h.01M18 12h.01",
  ff: "M3 6.5v11l8-5.5zM12 6.5v11l8-5.5z",
  trend: "M3 7l6 6 4-4 8 8M15 17h6v-6",
  trendUp: "M4 17l6-6 4 4 6-7M15 8h5v5",
  eyeSlash:
    "M4 4l16 16M10.6 6.1A9.8 9.8 0 0 1 12 6c6 0 9.5 6 9.5 6a16 16 0 0 1-2.8 3.4M6.5 7.6A16 16 0 0 0 2.5 12s3.5 6 9.5 6a9.6 9.6 0 0 0 4.4-1M9.9 10a3 3 0 0 0 4.1 4.1",
  loop: "M20 12a8 8 0 0 1-14.3 4.9M4 12a8 8 0 0 1 14.3-4.9M18.5 3v4h-4M5.5 21v-4h4",
  dashed:
    "M12 3a9 9 0 0 1 3 .5M19.4 6.2a9 9 0 0 1 1.5 3.3M21 14a9 9 0 0 1-1.6 3.6M15.2 20.4A9 9 0 0 1 12 21M8.4 20.3a9 9 0 0 1-3-2M3.3 15.2A9 9 0 0 1 3 12M3.6 8.4a9 9 0 0 1 2-3M8.6 3.6A9 9 0 0 1 12 3",
} as const;

export type IconName = keyof typeof P;

export function Icon({
  name,
  size = 20,
  stroke = 2,
  color = "currentColor",
  label,
  style,
}: {
  name: IconName;
  size?: number;
  stroke?: number;
  color?: string;
  label?: string;
  style?: React.CSSProperties;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={stroke}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      style={style}
    >
      <path d={P[name]} />
    </svg>
  );
}

/** The "Is this you?" quote marks. Colour from --quote-mark (themes set it); Cobalt Glow's blue otherwise. */
export function QuoteMarks() {
  return (
    <svg
      width="40"
      height="30"
      viewBox="0 0 34 26"
      fill="var(--quote-mark, #1F4FD8)"
      aria-hidden="true"
    >
      <path d="M0 26V15.6C0 6.9 4.6 1.6 12.2 0l1.6 3.4C9.4 4.9 7.3 7.8 7.1 12H13v14zm20 0V15.6C20 6.9 24.6 1.6 32.2 0l1.6 3.4c-4.4 1.5-6.5 4.4-6.7 8.6H33v14z" />
    </svg>
  );
}
