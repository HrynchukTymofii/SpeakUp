/** The line icons Unmuted's custom blocks draw (24px grid, from apps/funnel components/ui/Icon.tsx). */
const PATHS = {
  check: "M5 12.5l4.5 4.5L19 7.5",
  arrow: "M5 12h14M13 6l6 6-6 6",
  clock: "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2",
  stutter: "M3 12h1M6.5 9v6M10 6v12M13.5 9v6M17 7v10M20.5 11v2",
  trendUp: "M4 17l6-6 4 4 6-7M15 8h5v5",
} as const;

export type LineIconName = keyof typeof PATHS;

/** A decorative line icon in the current text colour. */
export function LineIcon({
  name,
  size = 20,
  stroke = 2,
}: {
  name: LineIconName;
  size?: number;
  stroke?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={stroke}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
