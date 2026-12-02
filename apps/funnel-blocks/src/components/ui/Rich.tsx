import { Fragment, type ReactNode } from "react";
import s from "./ui.module.css";

/**
 * Copy with light markup, so text can live in src/content/ and still carry the design's emphasis:
 *   *cobalt*   → cobalt 600 (the design's "em")
 *   **bold**   → 600 in the current colour
 * Example: "In a study, some people *heard* job pitches. Others **read** the exact same words."
 */
export function Rich({ text }: { text: string }): ReactNode {
  const out: ReactNode[] = [];
  const re = /\*\*(.+?)\*\*|\*(.+?)\*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(<Fragment key={i++}>{text.slice(last, m.index)}</Fragment>);
    out.push(
      m[1] != null ? (
        <strong key={i++} className={s.strong}>
          {m[1]}
        </strong>
      ) : (
        <strong key={i++} className={s.em}>
          {m[2]}
        </strong>
      ),
    );
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(<Fragment key={i++}>{text.slice(last)}</Fragment>);
  return out;
}

/** Fill {placeholders}: fill("That’s {n} short practices", { n: 17 }). */
export function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));
}
