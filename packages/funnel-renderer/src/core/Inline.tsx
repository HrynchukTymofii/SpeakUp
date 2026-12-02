import { Fragment, useMemo, type ReactNode } from "react";
import { parseInline, type InlineNode } from "./markup";

export interface InlineProps {
  /** The definition's copy (template text with inline markup). */
  text: string;
  /** Fills placeholders in one plain-text piece (usually `fillText` with the visitor's context). */
  fill?: (text: string) => string;
  /** Headings take no links: false leaves `[x](/y)` as text. */
  links?: boolean;
  /** Class names for the marked-up pieces (the block's CSS module). */
  classNames?: { bold?: string; accent?: string; link?: string };
}

const same = (text: string) => text;

/**
 * Copy with `**bold**`, `*accent*` and `[links](/path)`. The markup is parsed from the
 * definition's text first and each plain piece is filled afterwards, so an answer is always
 * plain text, whatever it contains.
 */
export function Inline({ text, fill = same, links = true, classNames = {} }: InlineProps) {
  const nodes = useMemo(() => parseInline(text, { links }), [text, links]);
  const draw = (list: InlineNode[]): ReactNode =>
    list.map((node, i) => {
      switch (node.kind) {
        case "text":
          return <Fragment key={i}>{fill(node.text)}</Fragment>;
        case "bold":
          return (
            <strong key={i} className={classNames.bold}>
              {draw(node.children)}
            </strong>
          );
        case "accent":
          return (
            <em key={i} className={classNames.accent}>
              {draw(node.children)}
            </em>
          );
        case "link":
          return (
            <a key={i} href={node.href} className={classNames.link}>
              {draw(node.children)}
            </a>
          );
      }
    });
  return <>{draw(nodes)}</>;
}
