# Design system (web)

How the SpeakUp web app (`apps/web`) looks and why, and how to build new UI that matches.

One theme, **Glow**, for the whole web app: the marketing site (landing, legal pages) and the
product (funnel, sign-in, `/app`, results, pricing). A near-white page with one soft lavender
glow, white cards with a little depth, black for anything you press, headlines in Manrope, line
icons instead of emoji. Light only. See [ADR 0009](./adr/0009-marketing-site-glow-theme.md)
(site) and [ADR 0010](./adr/0010-app-glow-theme.md) (app).

Both hosts carry the one-colour Unmuted logo in the header and use SpeakUp's own mascot for
emotional beats. The `(product)` layout still renders `.app-theme`, a hook
for app-only rules; it no longer changes any token.

- Glow source (outside this repo): `SpeakUp Project/mobile/designs/11-glow-final.html` and the
  landing mockup `SpeakUp Project/website/landing.html`
- Mascot reference (outside this repo): `Genesis/Funnel/index.html` (the `blob()` mascot)

---

## 1. Principles

1. **Tokens, not hex.** Every color is a CSS variable in `apps/web/app/globals.css`, exposed to
   Tailwind through `@theme`. Components write `bg-card`, `text-muted`, `border-line`, never `#141414`.
2. **Neutral canvas, few accents.** Surfaces are near-white; personality comes from one
   lavender glow, a single black card per screen and the blue mascot. The soft pastels (sage,
   rose, butter, sky) only carry meaning: good, fix, highlight, info.
3. **No emoji, no glyph icons.** Use the line icons in `components/icons.tsx` (or an image). A
   test (`lib/no-emoji.test.ts`) fails if an emoji appears in the UI source. Text glyphs used as
   icons count too: a check or refresh mark is `<Icon name="check" />` / `<Icon name="refresh" />`,
   never ✓ or ↻, and `lib/no-glyph-icons.test.ts` fails if either glyph appears in the UI source
   (copy included). × and arrows inside copy remain allowed typography.
4. **Pastel surfaces keep dark ink.** Text on any pastel background uses `text-on-pastel`
   (and `text-on-pastel-muted` for secondary text) — never cream text on a pastel.
5. **Big and soft.** Large Manrope headlines, pill buttons, generously rounded cards (20–28 px),
   the layered "depth" shadow.
6. **Mobile first.** Every screen is designed and checked at **375 px** wide first.
7. **Motion is optional.** All animation switches off under `prefers-reduced-motion: reduce`.

---

## 2. Color tokens

Defined in `:root` in
`apps/web/app/globals.css`; the Tailwind name is the variable name with
the `--` dropped (e.g. `--card-2` → `bg-card-2`, `text-card-2`, `border-card-2`).

| Group     | Token                              | Value                             | Use                                               |
| --------- | ---------------------------------- | --------------------------------- | ------------------------------------------------- |
| Surfaces  | `page` / `bg`                      | `#f7f7fa`                         | page background (`html`, `body`, header)          |
|           | `card` / `card-2`                  | `#ffffff` / `#f1f1f5`             | cards; chips, number badges, progress tracks      |
|           | `line` / `line-2`                  | `#e8e8ee` / `#dcdce4`             | dividers, footer border; stronger borders         |
| Text      | `ink`                              | `#0e0e12`                         | main text; also the black buttons and card        |
|           | `muted`                            | `#6b6b77`                         | secondary text (5:1 on the page)                  |
|           | `dim`                              | `#9a9aa6`                         | decorative only — fails contrast for text         |
| Accent    | `brand`                            | `#6a4df0`                         | the one lavender: links, focus, dots, small pills |
|           | `glow`                             | `#e4ddff`                         | the soft radial glow behind the hero and cards    |
|           | `peach` / `peach-2`                | `#e4ddff` / `#d6ccff`             | lavender wash surfaces (lesson art)               |
|           | `lav`                              | `#f1edff`                         | icon tiles, "Try this next" notes                 |
|           | `butter` / `sage` / `sky` / `rose` | app pastels                       | rarely used on the site                           |
| On pastel | `on-pastel` / `on-pastel-muted`    | `#0e0e12` / `#4a4a55`             | text on any pastel                                |
| Status    | `danger`                           | `#b4233f`                         | inline error text                                 |
| Charts    | `chart-good` / `-warn` / `-bad`    | `#1f8f6b` / `#d99a00` / `#e5484d` | good / so-so / bad bars; always with a legend     |
| Mascot    | `mascot-light` / `-mid` / `-deep`  | `#f4fcff` / `#aeddf7` / `#5ba6df` | mascot body gradient only                         |

Shadows: `shadow-soft` (cards: the layered "depth" shadow with a light top edge),
`shadow-soft-sm` (small cards), `shadow-peach` (accent pills), `shadow-ink` (the black card).

Also: `brand` (accent for text, links and focus rings: pastels are surfaces, too light for text),
`grid` / `dot` (graph-paper lines, path dots: transparent in Glow, so `paper` and `dots` draw
nothing) and `edge` (the ledge under raised buttons).

**Adding a token:** add the variable to `:root`, then map it in `@theme inline`
(`--color-<name>: var(--<name>);`). Keep values in one place — the `@theme` entry only points at the variable.

---

## 3. Typography

| Role                  | Font        | How                                                 |
| --------------------- | ----------- | --------------------------------------------------- |
| Body, UI              | **Manrope** | default (`font-sans`)                               |
| Headings, big numbers | **Manrope** | `font-display` (all `h1`–`h3` get it automatically) |

One family, loaded through `next/font/google` in `app/layout.tsx` (self-hosted at build time, no
layout shift). Outfit was dropped with Glow. **No serif fonts.**

Common sizes: page titles `text-[40px]`, funnel step titles `text-[28px]`, card titles
`text-xl`, scores `text-7xl`. Headline line-height is tight (`leading-[1.05]`–`leading-tight`).

**Big headlines** (landing, the greeting on the home screen's Library fallback): `font-light` with tight negative tracking
(`tracking-[-0.035em]`) and the key words in `<b className="font-bold">` ("Let’s **speak up.**").
Big numbers are `font-light` too. Card and step titles are `font-bold` with slight negative
tracking.

---

## 4. Component classes

Plain CSS classes in the `@layer components` block of `globals.css`. Tailwind utilities on the
same element override them (utilities come later in the cascade).

| Class           | What it is                                                                                                                                                |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `btn`           | base pill button (height ≥ 52 px, extra-bold, press-scale, disabled state). Always combine with a variant:                                                |
| `btn-primary`   | black pill with a gentle gradient — the main call to action (same look as `btn-ink`)                                                                      |
| `btn-peach`     | the lavender (`brand`) pill — upgrade/checkout only                                                                                                       |
| `btn-secondary` | white pill with a little depth                                                                                                                            |
| `btn-sm`        | smaller size modifier                                                                                                                                     |
| `card`          | rounded 28 px white card with a slight gradient and the depth shadow (no border)                                                                          |
| `eyebrow`       | small uppercase label (`HOW IT WORKS`)                                                                                                                    |
| `pill`          | small rounded badge; add a `bg-*` and text color                                                                                                          |
| `link`          | muted text link that brightens on hover                                                                                                                   |
| `paper`         | graph-paper texture; draws nothing in Glow (`--grid` is transparent)                                                                                      |
| `dots`          | dotted canvas (behind the lesson path)                                                                                                                    |
| `raised`        | pressable "3D" button with a solid ledge underneath (path nodes)                                                                                          |
| `surface`       | Glow: white card with a slight top-to-bottom gradient; pair with `shadow-soft` for depth                                                                  |
| `surface-ink`   | Glow: the one raised black card (gradient, light top edge, own shadow, white text)                                                                        |
| `btn-ink`       | Glow: black pill with a gentle gradient and top highlight                                                                                                 |
| `surface-glow`  | Glow: white fading into the lavender glow — the one "continue" card on a screen                                                                           |
| `range`         | styled native slider: 44 px touch target, 8 px track (`brand` fill via `--range-fill`, `line-2` unfilled), 28 px thumb; native slider under forced colors |

Landing building blocks: `app/(marketing)/landing-visuals.tsx` (the hero phone with its floating
cards, the step pictures, the lesson art, the feedback icons).

App building blocks: `Icon` (line icons, `components/icons.tsx`), `IconTile` (a lavender square
with an icon) and `PlayCircle` (the black play button in white "Continue" pills) in
`components/icon-tile.tsx`; `BackLink` (`components/back-link.tsx`), the "back" text link at the
top of a screen with the `arrowLeft` icon and a 44 px tap area; the tab bar `components/app-tab-bar.tsx` (white, rounded top, icons
with labels, the active tab in ink with a dot; the first tab, Path, uses the `route` icon); the lesson path with its START
bubble and mascot in `app/(product)/app/course-path.tsx`.

The admin app (`apps/admin`) copies these tokens, the component classes and `Icon`, `Mascot`,
`Dialog` and `BackLink`, so its pages look the same. Its funnel editor has `DeviceFrame`
(`apps/admin/app/funnels/[slug]/device-frame.tsx`), the chrome around a funnel preview — a
phone with a 390 px screen or a desktop browser window with an address pill (`phone` and `monitor`
icons) — that goes full-bleed below `sm`. The test run uses it; from `sm` up the browser window
fills its parent's height and the phone is always 390 × 844 plus its bezel (`FRAME_SIZE`), which the
test run scales evenly to fit the window; either screen scrolls without a scrollbar, like a phone.
The `framed` variant draws the chrome at every window width, for previews inside a page: the browser
window fills its parent and the phone stays 390 × 844 plus its bezel (`FRAME_SIZE`), for the caller
to scale; the editor's preview (`ScreenPreview`) uses it, and scales the phone, or a browser window
1280 px wide and as tall as fits, to its panel. `DeviceSwitch` (`device-switch.tsx`) is the Phone /
Desktop toggle both of them show, and `useFunnelPreviewDevice` (`preview-device.ts`) keeps the
choice in this browser, shared between them. The frame's screen is the `funnel` width container
(`@container/funnel`), as the window is in the live funnel (`start/layout.tsx`): a funnel screen that
changes with width uses container variants (`@5xl/funnel:`, 1024 px), never `lg:` or `vw`, so a
funnel drawn in the phone frame on a laptop still shows the phone layout. The previews draw no site
header, as the live funnel has none.

The Path, the guided daily route through the units, is built from four presentational components
in `app/(product)/app/path/`. They take props only (the shapes come from `buildPathView` in
`@speakup/shared`) and fetch nothing.

- `PathTopBar` (`streakDays`, `minutes`, `goalMinutes`, `className`): one strip with the `flame`
  icon and the streak in days, then "6 / 10 min" over a `brand` progress bar that turns
  `chart-good` with a check once the goal is met. The whole strip is one link to
  `/app/profile#daily-goal`. The caller places it (sticky, say) through `className`.
- `UnitSection` (`unit`): a header card with the unit's picture from `UNIT_ILLUSTRATION` on a
  `lav` tile, the "Unit n" eyebrow, the name and an "x of 6" bar; `surface-glow` while the unit is
  in progress, a sage "Complete" pill once it is passed, and a greyed picture with "Pass the Unit n
  big exercise to open it." while it is closed. Under it the six nodes wind down an `<ol>`: each
  `<li>` is shifted by `translateX`, at most 80 px either way, odd units leaning right and even
  units left. 80 px is what still fits a 320 px screen with the mascot beside the node.
- `PathNode` (`node`, `mascotSide`): the button face from `components/illustrations` with the
  lesson title under it. Done is the sage check and opens the lesson again. The node whose turn it
  is (`current`) is larger (80 px against 64), carries a floating "Start" label, a breathing
  `brand` halo (`path-ring`) and the happy `Mascot` on the free side. `pro` is the same turn on a
  lesson the plan lacks: the lock face under a `brand` "Pro" label, linking to `/pricing`. Locked
  nodes are not links (`aria-disabled`, muted title). A unit's big exercise is the hexagon, bigger
  than the lessons, with a "Big exercise" eyebrow; it keeps its shape in every state and shows
  the state with a small lock or check badge (greyed while closed). The faces draw their own
  ledge, so they are never wrapped in `raised`. Names read "3. Find your pace (done)", "Start, 3.
  Find your pace (up next)", "Big exercise: Introduce yourself (locked)". The node whose turn it
  is has the id `path-current` (`PATH_CURRENT_ID`), for the screen to scroll to.
- `ContinueBar` (`current`): the screen's one main button, fixed just above the tab bar and
  padded for the home indicator. `btn btn-primary` "Continue: <lesson>, <n> min"; `btn btn-peach`
  "Unlock Unit n with Pro" to `/pricing` when the turn is a Pro lesson; "Practice a topic" to
  `/app/practice` when the Path is finished. A page-coloured fade behind it lets nodes scroll away
  under the button, and it brings its own spacer so the last node is never covered.

The halo and the floating label are the `path-ring` and `path-float` rules in `globals.css`; under
reduced motion the label is still and the halo stays as a quiet ring.

`PathView` (`app/(product)/app/path-view.tsx`) puts them together as the home screen, in the
page's usual `gap-5` column:

- `PathTopBar` is sticky half a rem under the site header
  (`top-[calc(4rem+env(safe-area-inset-top))]`, `z-10`, below the header's `z-20`), with a
  page-coloured strip filling the gap so nothing scrolls past in it.
- The shortcuts row is a `nav` ("More practice"): the warm-up card takes the width, the Library
  link (`book` icon in `brand`, a `surface` card like its neighbour) is as wide as its label.
- The units follow, and `ContinueBar` comes last inside `<main>`. With the page's tab-bar padding
  and the bar's own spacer the last node ends about 90 px above the button at 375 × 667.
- On opening, the screen scrolls the `path-current` node to the middle (`scrollIntoView`, `smooth`
  unless reduced motion is on, then `auto`), once per visit.
- Loading is a skeleton of the same blocks (`role="status"`, "Loading your path…" for screen
  readers; `animate-pulse` on `card`, still under reduced motion), never a spinner or other content.

`InstallCard` (`components/pwa/install-card.tsx`) is the "Get SpeakUp on your home screen" card:
the happy mascot, then what this browser can do: one `btn btn-primary` "Install the app" (Chrome,
Edge: the browser's own dialog), numbered Share → Add to Home Screen steps with the `share` and
`plusSquare` icons (iPhone, iPad), "open in Safari or Chrome" (Instagram, Facebook, TikTok
webviews) or a pointer to the browser menu. It renders nothing inside the installed app. The
`download` icon marks "Download the app" links, and `upload` the funnel editor's Upload buttons.

`Dialog` (`components/dialog.tsx`) is the one modal: a `card` on the native `<dialog>` opened with
`showModal()`, over an `ink` backdrop at 40 %, `min(100% - 2rem, 28rem)` wide, with an optional
decorative `Mascot` above a `text-xl` bold title and a `muted` description. The caller passes the
buttons (`btn` + variant, the main one first) and `initialFocusRef` for the safe action; focus goes
back to the opener on close. Escape only calls `onClose`, so the caller's `open` state decides. It
fades up as it opens (the `funnel-pop` keyframes), not under reduced motion.
Use it when a step must stop for a decision or an explanation before it can go on (e.g. publish
checks); show anything that can wait inline instead, and never open one on page load.

> Tailwind v4 cannot `@apply` a custom class, so variants are composed in markup
> (`className="btn btn-primary"`), not inside CSS.

### Funnel building blocks — `apps/web/funnel/ui.tsx`

- `StepHeading` — title + optional subtitle for a step.
- `OptionButton` — big tappable answer; peach when selected; `multi` adds a checkbox.
- `ContinueButton` — full-width primary button, sticky to the bottom on phones.
- `Card` — rounded card. Passing your own `bg-*` class (e.g. `bg-butter`) **replaces** the default
  surface and border, because two `bg-*` utilities on one element fight over CSS order.
- `Tick` — round check-mark bullet for feature lists.

---

## 5. The mascot — `apps/web/components/mascot.tsx`

An original character: a soft, sky-blue **blob** that slowly morphs, with a glow, blushing cheeks
and an expressive face. The body and colors follow the Genesis funnel mascot.

```tsx
<Mascot mood="listening" size={72} />
<Mascot mood="happy" size={96} label="SpeakUp mascot" /> {/* label → announced to screen readers */}
```

| Mood        | Face                             | Extra       | Used for                               |
| ----------- | -------------------------------- | ----------- | -------------------------------------- |
| `idle`      | arch eyes (blink), small smile   | —           | default, ready-to-record               |
| `listening` | round eyes, "o" mouth that talks | sound waves | recording, mic permission              |
| `happy`     | closed ^ ^ eyes, open grin       | sparkles    | done/success, reflections, scores ≥ 55 |
| `thinking`  | eyes glancing up, raised brow    | "…" bubble  | analyzing, loaders, failures           |

Where it appears: landing, funnel (reflection, mic, recording, auth, results,
plan loader), the recorder, results page, dashboard, lesson, pricing.

Implementation notes:

- Pure inline SVG, no images. Colors come from tokens (`--mascot-*`,
  `--rose`, `--on-pastel`), so it re-themes with `globals.css`.
- Gradient ids are made unique with `useId()`, so many mascots can share a page.
- Decorative by default (`aria-hidden`); pass `label` when it carries meaning.
- Animations are the `.mascot*` rules in `globals.css`. The body morph animates the SVG path via
  CSS `d: path(...)` (Chrome, Edge, Firefox); browsers without it show a still blob.
- Don't put the mascot on a `sky` background — it disappears. Peach, butter, sage, lav work.

---

## 6. The logo — `apps/web/components/brand-logo.tsx`

The Unmuted logo in one colour: a disc with the dot and two sound waves cut out of it, two faint
crescent rims (top left brighter, bottom right fainter) and the wordmark. It is drawn in a single
fill, `currentColor` by default, so it takes the text colour (`text-ink`) and stays readable on a
dark or coloured surface; the waves are holes, so the surface shows through.

```tsx
<BrandLogo className="h-7 w-auto" /> {/* mark + wordmark, announced as "Unmuted" */}
<BrandMark size={32} />              {/* the mark alone, decorative */}
```

- `SiteHeader` shows `BrandLogo` as the home link on both hosts.
- The app icons (favicon, home screen, install dialog) are the mark in `--ink` on `--page`:
  `public/icons`, generated by `pnpm --filter @speakup/web icons`. Re-run it after changing the
  mark or those tokens; a test fails while the committed `icon.svg` is out of date.
- Never recolour parts of it or add a gradient: one colour is the point. The funnels (`apps/funnel`)
  ship the same logo as `unmuted-logo-mono.svg` for `/v2` and its variants.

## 7. Third-party UI

| Widget                        | How it's themed                                                     | Where                           |
| ----------------------------- | ------------------------------------------------------------------- | ------------------------------- |
| Clerk (sign-in/up, user menu) | `appearance` prop on `<ClerkProvider>` using the same CSS variables | `app/layout.tsx`                |
| Paddle checkout               | `settings.theme: "light"`                                           | `components/upgrade-button.tsx` |
| Cloudflare Turnstile          | `theme: "light"` (only visible when Cloudflare is unsure)           | `funnel/turnstile.tsx`          |

**One scoped exception: the Unmuted quiz screens** (`quiz_screen`, #106). They keep the design they
were made with (Cobalt Glow: Inter, cobalt and navy, its own WebP art) instead of this system. Every
rule is in `apps/web/funnel/quiz/quiz.css` under `.uq` / `.uq-layer` with `:where()` resets, so
nothing leaks into the rest of the app, and the app's base styles don't reach into the quiz.

Clerk gotchas (Clerk 7):

- The text color variable is **`colorForeground`** (older docs say `colorText`).
- Clerk draws input/button borders as ~7 %-alpha box-shadows, invisible on black. We override
  them with `!important` **only in the unfocused state**, so Clerk's focus ring still shows.

---

## 8. Accessibility checklist

- Text contrast (WCAG AA, 4.5:1 for normal text), measured:
  `ink` ≥ 14.8:1 and `muted` ≥ 6.2:1 on `page`/`card`/`card-2`; `on-pastel` ≥ 8.6:1 and
  `on-pastel-muted` ≥ 4.8:1 on every pastel. `dim` is 3.0–3.7:1, so it is not used for text.
  Re-check the ratios when changing a token.
- Focus: global `:focus-visible` outline in `peach-2`; never remove outlines without a replacement.
- Motion: every animation (funnel slides, mascot, pulses) stops under reduced motion.
- Touch targets: buttons, options and sliders are ≥ 44 px tall (sliders use `range`).
  Standalone text links get a ≥ 44 px tap area too, without changing the layout: `min-h-11` plus
  a negative vertical margin that gives the extra height back (`BackLink`'s pattern; keep ≥ 12 px
  of gap around it so the tap area doesn't cover a neighbour).
- Icons/mascot are `aria-hidden` unless they carry information.

---

## 9. Building a new screen

1. Start at 375 px. One column, `px-4`, content max width `max-w-md` (funnel) or `max-w-2xl` (app).
2. Use tokens and the component classes above; no raw hex, no `slate-*`/`emerald-*` palettes.
3. Page title in `font-display`; group content in `card`s; one `btn-primary` per screen.
4. Add the mascot where the screen has an emotional beat (waiting, success, failure) — not everywhere.
5. Respect the safe areas. Product pages set `viewport-fit=cover`, so the installed app draws under
   the notch, status bar and home indicator. Fixed or sticky UI pads itself with
   `env(safe-area-inset-*)`: bottom bars and sheets `pb-[max(<usual>,env(safe-area-inset-bottom))]`
   (`ContinueButton`, the tab bar, the loader question sheet), the header
   `pt-[env(safe-area-inset-top)]` plus left/right insets on its row (landscape notch), and the
   `/app` page padding grows by the bottom inset to clear the tab bar. On the marketing host (no
   `viewport-fit=cover`) and in a normal browser tab the insets are 0, so this costs nothing there.
6. Check at 375 px for horizontal overflow, then at desktop width.
7. Run `pnpm --filter @speakup/web typecheck`, `lint`, `test`, and the build.

---

## 10. Illustrations — `apps/web/components/illustrations/`

The pictures of the lesson path: four node faces (`PathNodeLocked`, `PathNodeCurrent`,
`PathNodeDone`, and `PathNodeBig`, a hexagon so a unit's big exercise differs by shape), three
scenes (`UnitComplete`, `StreakMilestone`, `TryAgain`) and one picture per unit, looked up by unit
number in `UNIT_ILLUSTRATION` (`units.ts`). They follow the mascot's rules: inline SVG,
tokens only, `useId()` for gradient ids, decorative unless given a `label`, and no animation of
their own.

```tsx
<PathNodeCurrent size={64} />
<UnitComplete size={200} label="Unit 1 complete" />
```

Each picture is one file with one export, so it can be replaced without touching the screens. The
props contract, the rules a test enforces and the steps to swap a file are in
[`illustrations.md`](./illustrations.md).
