import { renderToStaticMarkup } from "react-dom/server";
import { BrandMark } from "../../components/brand-logo";
import type { CssTokens } from "./tokens";

/** Size of the committed `public/icons/icon.svg` snapshot (the master the PNGs are drawn from). */
export const ICON_SVG_SIZE = 512;

/** The brand mark's viewBox is 100×100, centred on 50,50; its rims stay within r 42. */
const VIEWBOX = 100;

/**
 * Share of the icon the mark's 100×100 box takes. Maskable icons get cropped to a circle (or
 * squircle) by the launcher, so the mark must fit the safe zone: a centred circle with a radius
 * of 40% of the icon (42/100 × 0.72 ≈ 0.30 ≤ 0.4). The regular icons fill more of the square so
 * the mark still reads as a favicon.
 */
const SCALE_ANY = 0.86;
const SCALE_MASKABLE = 0.72;

const round = (n: number) => Number(n.toFixed(2));

/**
 * The app icon as a standalone SVG: the brand mark in `--ink` on a full-bleed `--page` square, with every
 * `var(--x)` replaced by its value so a rasterizer (which knows no CSS variables) can draw it.
 */
export function buildIconSvg({
  size,
  maskable,
  tokens,
}: {
  size: number;
  maskable: boolean;
  tokens: CssTokens;
}): string {
  const box = size * (maskable ? SCALE_MASKABLE : SCALE_ANY);
  const at = round((size - box) / 2);

  const markup = renderToStaticMarkup(<BrandMark size={round(box)} color="var(--ink)" />);
  const rootTag = /^<svg viewBox="0 0 100 100" width="[\d.]+" height="[\d.]+"/;
  if (!rootTag.test(markup))
    throw new Error("The brand mark's root <svg> changed; update icon-svg.tsx");

  const mark = markup
    // Centre the mark's own <svg> in the icon.
    .replace(
      rootTag,
      `<svg x="${at}" y="${at}" width="${round(box)}" height="${round(box)}" viewBox="0 0 ${VIEWBOX} ${VIEWBOX}"`,
    )
    .replace(/ aria-hidden="true"/g, "");

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">` +
    `<rect width="${size}" height="${size}" fill="${resolve("page", tokens)}"/>` +
    mark +
    // No trailing newline: a one-line file has no line endings for git's autocrlf to rewrite on
    // Windows checkouts, so the drift test compares the same bytes everywhere.
    `</svg>`;

  return svg.replace(/var\(--([\w-]+)\)/g, (_, name: string) => resolve(name, tokens));
}

function resolve(name: string, tokens: CssTokens): string {
  const value = tokens[name];
  if (!value) throw new Error(`Icon uses --${name}, which is missing from :root in globals.css`);
  return value;
}
