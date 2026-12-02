import { RelativeHrefSchema } from "@speakup/shared";

/**
 * Inline markup in a block's copy: `[label](/path)` links, `**bold**` and `*accent*`, nothing
 * else (no HTML, autolinks or reference links). Parsed from the definition's text BEFORE any
 * answer is filled in (Inline.tsx fills each text piece afterwards), so a visitor's answer can
 * never become a link or markup (docs/funnel-blocks.md, "Links stay on the site").
 */
export type InlineNode =
  | { kind: "text"; text: string }
  | { kind: "bold"; children: InlineNode[] }
  | { kind: "accent"; children: InlineNode[] }
  | { kind: "link"; href: string; children: InlineNode[] };

// The exact `[label](href)` form the schema checks. A link whose href isn't a path on this site
// (javascript:, https://, //host, /\host, spaces…) stays text.
const LINK = /\[([^\]]*)\]\(([^)]*)\)/g;
// Markers hug their words ("**bold**", not "** bold **"), so "5 * 3" is never accent. A closing
// "**" isn't followed by another "*", so "***both***" is bold around accent.
const BOLD = /\*\*(?!\s)(.+?)(?<!\s)\*\*(?!\*)/g;
const ACCENT = /\*(?!\s)([^*]+?)(?<!\s)\*/g;

// Placeholders ({{q:key|fallback}}) are swapped for these while parsing, so markup characters in
// a fallback never split one. Private-use characters, removed from the source text first.
const OPEN = "";
const CLOSE = "";
const PLACEHOLDER = /\{\{.*?\}\}/g;
const HELD = new RegExp(`${OPEN}(\\d+)${CLOSE}`, "g");

type Leaf = (text: string) => InlineNode[];

/** Splits `source` on `pattern`: matches through `match` (null: leave as text), the rest through `rest`. */
function splitOn(
  source: string,
  pattern: RegExp,
  match: (groups: RegExpExecArray) => InlineNode | null,
  rest: Leaf,
): InlineNode[] {
  const out: InlineNode[] = [];
  let plain = "";
  let last = 0;
  for (const found of source.matchAll(pattern)) {
    const node = match(found);
    plain += source.slice(last, found.index);
    last = found.index + found[0].length;
    if (node) {
      out.push(...rest(plain), node);
      plain = "";
    } else {
      plain += found[0];
    }
  }
  plain += source.slice(last);
  out.push(...rest(plain));
  return out;
}

/** Parses `text` into inline nodes. `links: false` (headings) leaves every link as text. */
export function parseInline(text: string, options: { links?: boolean } = {}): InlineNode[] {
  const held: string[] = [];
  const source = text
    .replaceAll(OPEN, "")
    .replaceAll(CLOSE, "")
    .replace(PLACEHOLDER, (placeholder) => `${OPEN}${held.push(placeholder) - 1}${CLOSE}`);

  const leaf: Leaf = (plain) => {
    const restored = plain.replace(HELD, (_m, i: string) => held[Number(i)] ?? "");
    return restored === "" ? [] : [{ kind: "text", text: restored }];
  };
  const accent: Leaf = (plain) =>
    splitOn(plain, ACCENT, ([, inner = ""]) => ({ kind: "accent", children: leaf(inner) }), leaf);
  const emphasis: Leaf = (plain) =>
    splitOn(plain, BOLD, ([, inner = ""]) => ({ kind: "bold", children: accent(inner) }), accent);

  if (options.links === false) return emphasis(source);
  return splitOn(
    source,
    LINK,
    ([, label = "", href = ""]) =>
      RelativeHrefSchema.safeParse(href).success
        ? { kind: "link", href, children: emphasis(label) }
        : null,
    emphasis,
  );
}
