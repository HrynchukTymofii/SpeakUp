# Illustrations (web)

The pictures of the lesson path live in `apps/web/components/illustrations/`. Each one is an inline
SVG written as a React component, drawn in the visual language of the [mascot](./design-system.md)
and coloured only with the theme tokens. They are made to be replaced: one file is one picture, and
new art can go in without touching the screens that show it.

## What is in the folder

| File                    | Component         | viewBox       | What it shows                                                             |
| ----------------------- | ----------------- | ------------- | ------------------------------------------------------------------------- |
| `path-node-locked.tsx`  | `PathNodeLocked`  | `0 0 72 72`   | Face of a node that is not open yet: grey button, padlock                 |
| `path-node-current.tsx` | `PathNodeCurrent` | `0 0 72 72`   | Face of the node to do next: black button, lavender ledge, play           |
| `path-node-done.tsx`    | `PathNodeDone`    | `0 0 72 72`   | Face of a finished node: sage button, green check                         |
| `path-node-big.tsx`     | `PathNodeBig`     | `0 0 72 72`   | Face of a unit's big exercise: lavender hexagon with a trophy             |
| `unit-complete.tsx`     | `UnitComplete`    | `0 0 160 120` | Celebration: the blob on a winner's block, trophy, flag, confetti         |
| `streak-milestone.tsx`  | `StreakMilestone` | `0 0 120 120` | A happy flame character                                                   |
| `try-again.tsx`         | `TryAgain`        | `0 0 160 120` | An arrow one ring from the bullseye and a retry loop: "close"             |
| `unit-1-baseline.tsx`   | `Unit1Baseline`   | `0 0 120 120` | Unit 1, Your baseline: the blob breathing out, eyes closed                |
| `unit-2-fillers.tsx`    | `Unit2Fillers`    | `0 0 120 120` | Unit 2, Fillers into pauses: a speech bubble with a pause mark            |
| `unit-3-pauses.tsx`     | `Unit3Pauses`     | `0 0 120 120` | Unit 3, Pauses and punctuation: a comma and a full stop as characters     |
| `unit-4-pace.tsx`       | `Unit4Pace`       | `0 0 120 120` | Unit 4, Pace: a metronome with a face                                     |
| `unit-5-voice.tsx`      | `Unit5Voice`      | `0 0 120 120` | Unit 5, Voice variety: the blob singing, its voice rising and falling     |
| `unit-6-structure.tsx`  | `Unit6Structure`  | `0 0 120 120` | Unit 6, Structure: three blocks stacked in order                          |
| `unit-7-story.tsx`      | `Unit7Story`      | `0 0 120 120` | Unit 7, Storytelling: the blob reading over an open book                  |
| `unit-8-words.tsx`      | `Unit8Words`      | `0 0 120 120` | Unit 8, Words: a letter tile landing on a target                          |
| `units.ts`              | —                 | —             | `UNIT_ILLUSTRATION`: the unit picture for each unit number (1..8)         |
| `types.ts`              | —                 | —             | `IllustrationProps`, the props every picture takes                        |
| `illustrations.test.ts` | —                 | —             | Scans the folder: tokens only, no emoji, one component per file           |
| `states.test.tsx`       | —                 | —             | Renders the node faces and scenes: accessibility, size, viewBox           |
| `units.test.tsx`        | —                 | —             | Renders the eight unit pictures: accessibility, size, viewBox, unique ids |

The node pictures are complete button faces (disc or hexagon with its own ledge and mark), meant
for 56 to 72 px. The three scenes are meant for 120 px and up. The unit pictures are small
scenes on a square canvas, meant for 64 to 120 px on `card` and `lav`; screens pick one by unit
number through `UNIT_ILLUSTRATION`, never by importing a unit file. `TryAgain` has no character on
purpose: the screen that shows it puts the thinking `Mascot` next to it.

## The contract every picture keeps

```tsx
import { UnitComplete } from "@/components/illustrations/unit-complete";

<UnitComplete />                                  {/* decorative, 160 px wide */}
<UnitComplete size={240} className="mx-auto" />
<UnitComplete label="Unit 1 complete" />          {/* announced to screen readers */}
```

- **Props** are `IllustrationProps` from `types.ts`: `size` (width in px; the height follows the
  viewBox, so a 160x120 scene stays 4:3), `className`, and `label`.
- **Accessibility.** Without `label` the `<svg>` is `aria-hidden`. With `label` it gets `role="img"`
  and `aria-label`. Pass a label only when the picture says something the text next to it doesn't.
- **One file, one picture, one export.** The file exports exactly one value: a named function whose
  name is the file name in PascalCase (`path-node-big.tsx` → `PathNodeBig`). No default export and
  no `export { … }` list; type exports are fine. Private constants and helper functions inside the
  file are fine too.
- **Tokens only.** Every colour is a CSS variable from `apps/web/app/globals.css`
  (`fill="var(--brand)"`, `style={{ stopColor: "var(--butter)" }}`), `currentColor`, or a Tailwind
  token class. No hex, no `rgb()` / `hsl()`. For white use `var(--card)`. A darker shade of a token
  is the token with `var(--ink)` laid over it at low opacity (see the ledge in `path-node-big.tsx`).
- **Ids** (gradients, clip paths) are built with `useId()`, so the same picture can appear many
  times on a page. Don't hard-code an id, and don't reference one with a literal `#name`: the hex
  check reads `#face` as a colour.
- **No animation** in the picture itself, and no emoji. Motion, if a screen wants it, belongs to
  that screen's CSS with a `prefers-reduced-motion` rule.
- **Self-contained.** A picture imports only React and `types.ts`. `UnitComplete` redraws the blob
  instead of importing `Mascot`, so the whole scene can be swapped as one file.

`illustrations.test.ts` enforces the token, emoji and export-name rules for every `.tsx` in the
folder (test files excepted), so a new picture is checked without editing the test.

## Replacing a picture

1. Open the one file, e.g. `apps/web/components/illustrations/streak-milestone.tsx`.
2. Replace what is inside the `<svg>` with the new art. Keep the export name, the props and the
   `viewBox`; `states.test.tsx` fails if the viewBox changes, because the screens size the picture
   by its width and rely on its shape. If the new art needs a different viewBox, change it in the
   file, in `states.test.tsx` and in the table above, and re-check every screen that uses it.
3. Turn exported colours into tokens. Design tools write hex: map each one to the nearest token in
   [`design-system.md`](./design-system.md) §2. If the art needs a colour that has no token, add the
   token there first (it explains how) instead of writing the value in the picture.
4. Give any gradient or clip-path id the `useId()` treatment the current file shows.
5. Run `pnpm --filter @speakup/web test`, `lint` and `typecheck`.
6. Look at it in the app at 375 px wide, at the sizes it is used: node faces at 56 to 72 px on the
   page background, scenes at 120 px and up on `card` and `lav`. It should still read with the
   colours of the pastel it sits on, and the node faces must stay tellable apart by shape and mark,
   not by colour alone.

## Adding a picture

Add `my-picture.tsx` exporting `MyPicture` with the same props. The folder scan covers the token and
naming rules; add a row to its render test (`states.test.tsx`) and to the table above. A unit
picture also goes into `UNIT_ILLUSTRATION` in `units.ts`, which `units.test.tsx` renders.
