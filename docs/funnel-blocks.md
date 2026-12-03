# Funnel block screens

A **block screen** is a funnel screen built from a short list of blocks (heading, text, image,
options, button…) instead of one fixed template. It's for screens like the Unmuted v1 ones, where
each needs its own layout and a new template per look doesn't scale. Issue #137, epic #136.

The schemas live in `packages/shared`:

| File                                                                      | What's in it                                                                                 |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| [`funnel-theme.ts`](../packages/shared/src/funnel-theme.ts)               | `FunnelThemeSchema`: the palette, font, weights, radius and spacing; `DEFAULT_FUNNEL_THEME`  |
| [`funnel-blocks.ts`](../packages/shared/src/funnel-blocks.ts)             | Every block type, the spacing model, the limits, `BlockScreenContentSchema`, `CUSTOM_BLOCKS` |
| [`funnel-block-screen.ts`](../packages/shared/src/funnel-block-screen.ts) | `BlockScreenNodeSchema` (`template: "blocks"`), variants, questions and exits helpers        |

## Where block screens live

- **In the stored definition.** `BlockScreenNodeSchema` is one of `FunnelNodeSchema`'s nodes
  (`packages/shared/src/funnel-templates.ts` registers it and sends its exits and variations to
  the helpers in `funnel-block-screen.ts`), and `theme` (`FunnelThemeSchema`) is an optional field
  of the v2 definition. The pieces every screen node shares (option, question, image, name,
  section, layout) are in the leaf module
  [`funnel-node-parts.ts`](../packages/shared/src/funnel-node-parts.ts), so the block screen
  schema can use them without an import cycle with `funnel-templates.ts`.
- **The API** saves and publishes block funnels like any other (`/v1/admin/funnels…`), with the
  same draft and publish checks.
- **The renderer** (`packages/funnel-renderer`, below) reads them with the same shared schemas.
- **The web app doesn't play them yet:** `/f/<slug>` answers 404 for a funnel with block screens
  (`main` falls back to the bundled funnel), until the API serves them to `apps/funnel-blocks`
  (phase 4, `SPEC.md` §12).
- **The admin editor** draws, adds and checks them (see [In the admin editor](#in-the-admin-editor)).
- The hard-coded funnels in `apps/funnel` are not changed by any of this.

## Rules that hold for every block screen

- **No CSS, markup or raw values.** Every object is strict (unknown keys such as `style` or
  `className` are refused). Colours, sizes, radius and font come from the theme, by token name.
  The only numbers are px lengths in fixed ranges.
- **Readable palette.** The theme checks each text colour against the background it is meant
  for (WCAG AA, 4.5:1; list below). A block's text on whatever background its screen or card
  has is checked when publishing ("Block contrast" below): a heading in `mutedText` on a `dark`
  screen saves as a draft but won't publish.
- **Logic stays in the graph.** A block screen has questions and exits like any template screen.
  Routing, unions, routers and splits work on it unchanged. Variations change copy and looks only.
- **Links stay on the site.** Button links and `[label](href)` links in text take a path on this
  site only (`/legal/terms#refunds`). Full URLs, `//host`, `/\host` and schemes such as
  `javascript:` are refused. The schema only checks the exact `[label](href)` form, so the
  displayer must turn only that form into links (no autolinks, HTML or reference links), and must
  find the links **before** it fills in answers (`{{q:…}}`): a visitor's answer must never become
  a link.

## Theme

A funnel has one theme, the definition's optional `theme`; a funnel without one is drawn in
`DEFAULT_FUNNEL_THEME` (below). Admins set it in the funnel editor's **Theme** panel
(`apps/admin/app/funnels/[slug]/graph/theme-editor.tsx`, see
[`features.md`](./features.md#funnel-editor-admin-app-funnelsslug)), which checks each change with
`FunnelThemeSchema` and only puts a theme that passes into the draft, or in the JSON.

`FunnelThemeSchema` is a strict object:

| Field     | Values                                         |
| --------- | ---------------------------------------------- |
| `colors`  | 14 palette colours, each `#RRGGBB` (see below) |
| `font`    | `inter` or `manrope`                           |
| `weights` | `heading`: 600, 700 or 800; `body`: 400 or 500 |
| `radius`  | `none`, `sm`, `md`, `lg`, `pill`               |
| `spacing` | `screenPadding` and `blockGap`: whole px, 0–64 |

The palette keys are the **colour tokens** blocks use (`ThemeColorTokenSchema`): `background`,
`surface`, `text`, `mutedText`, `primary`, `primaryText`, `accent`, `border`, `dark`, `darkText`,
`darkMutedText`, `darkAccent`, `success`, `danger`. `accent` colours `*accent*` words on light
screens; `darkAccent` does the same on `dark` ones. Sizes are the scale `xs`, `sm`, `md`, `lg`, `xl`, `2xl`,
`3xl` (`ThemeSizeSchema`); the displayer maps each step to px.

**Contrast checks** (each at least 4.5:1; the issue points at the text colour, e.g.
`["colors", "mutedText"]`):

- `text` and `mutedText` on `background` and on `surface`
- `primaryText` on `primary`
- `darkText` and `darkMutedText` on `dark`
- `accent` on `background` and on `surface`
- `darkAccent` on `dark`

`border`, `success` and `danger` have no pair. The combinations a screen makes by giving a block a
`color` or a card a `background` are checked per screen, when the funnel is published (below).

**Block contrast** (`blockContrastIssues(definition)`, `packages/shared/src/funnel-block-contrast.ts`)
checks every block screen, its base content and each variation as it shows (merged over the base),
with the funnel's theme (else `DEFAULT_FUNNEL_THEME`), at the same 4.5:1. Each colour is read on
the nearest card's `background` (a `stack` with one), else the screen's `background`, else
`background`:

- a heading's or text's `color`; without one, the tone of what it sits on (`blockTone`, which
  the renderer's `toneVars` draws with, so the two can't drift: `darkText` on `dark`/`text`,
  `primaryText` on `primary`/`accent`/`success`/`danger`, else `text`; `small` and `label` text
  take the muted tone);
- `*accent*` words in a heading or text, in the accent tone (`accent`, `darkAccent` or
  `primaryText`);
- a `ghost` button's label, in the accent tone;
- an input's `label` and an options block's date pick label (the `pickDate` option's `label`,
  shown over the date field), in the text tone;
- an `email` input's error ("Check the email address"), in the error tone: `danger` on light
  backgrounds, `darkText` on `dark`/`text`, `primaryText` on `primary`/`accent`/`success`/`danger`
  (the renderer draws it with `--fb-on-error`, so a dark email screen never shows red on navy);
- a chart's axis labels and caption, in the muted tone;
- a progress block's items, in the muted tone (to come) and the text tone (current and done), and
  a ring's percentage, in the text tone.

Option cards, the input box, the chart's tags and primary/secondary buttons draw fixed text tokens
on fixed surfaces, which the theme's own pairs already cover. Each issue has a path into the
definition where to fix it, `["nodes", id, "content", "blocks", 0, "color"]` (the `text` field for
accent words, `variant` for a ghost button, `label` for an input's label, `["options", i,
"label"]` for a date pick, `kind` for an email's error, `axisLabels`/`caption` for a chart,
`items`/`style` for a progress block), and a message naming both tokens and the ratio. A variation
is reported at what it changed (`["nodes", id, "variants", i, "content", "blocks", blockId,
"color"]`, or `…, "screen", "background"]`); a problem the base already has is reported once, at
the base. A draft may fail it; publishing can't (`422 LOW_CONTRAST`, [`api.md`](./api.md#funnel-admin)).

**Default theme** (`DEFAULT_FUNNEL_THEME`), the v1 look from `apps/funnel/src/styles/tokens.css`:

| Token           | Value     | From                          |
| --------------- | --------- | ----------------------------- |
| `background`    | `#F5F5F4` | `--bg`                        |
| `surface`       | `#FFFFFF` | `--surface`                   |
| `text`          | `#18181B` | `--ink`                       |
| `mutedText`     | `#52525B` | `--muted`                     |
| `primary`       | `#1F4FD8` | `--cobalt`                    |
| `primaryText`   | `#FFFFFF` | chosen (white on cobalt)      |
| `accent`        | `#1F4FD8` | `--cobalt` (`*accent*` words) |
| `border`        | `#D4D4D8` | `--border`                    |
| `dark`          | `#0F1B3D` | `--navy`                      |
| `darkText`      | `#FFFFFF` | `--navy-text`                 |
| `darkMutedText` | `#AEB9D6` | `--navy-muted`                |
| `darkAccent`    | `#9DB8FF` | `--navy-icon`                 |
| `success`       | `#15803D` | `--good`                      |
| `danger`        | `#B91C1C` | `--danger`                    |

The rest has no single v1 token, so these were chosen: `font: "inter"`, `weights: { heading: 700,
body: 400 }`, `radius: "md"`, `spacing: { screenPadding: 20 (--gutter), blockGap: 16 }`.

## Spacing model

Every block may have `margin` and `padding`, each `{ top?, right?, bottom?, left? }`:

| Property           | Values                      | Notes                                                                               |
| ------------------ | --------------------------- | ----------------------------------------------------------------------------------- |
| `margin` sides     | whole px 0–240, or `"auto"` | `auto` pushes the block away: `margin: { top: "auto" }` pins a button to the bottom |
| `padding` sides    | whole px 0–120              |                                                                                     |
| `gap` (row, stack) | whole px 0–120              |                                                                                     |
| `spacer.height`    | whole px 0–240, or `"auto"` | `auto` takes the free space                                                         |

No other lengths exist. Negative, fractional and unit strings (`"12px"`, `"1rem"`) are refused.

## Blocks

Every block has `type`, an `id` (`[a-z0-9-]`, 1–64, unique on the screen), and optional `margin`
and `padding`. Text fields are template text (`{{q:key}}`, `{{date}}`…). Heading and text take
`*accent*` and `**bold**`. Only text takes links.

| Type       | Fields                                                                                                                                                                                                                                                           |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `heading`  | `text` (≤ 300, no links), `level` 1–3, `size`, `weight` (`regular`/`medium`/`bold`), `color`, `align` (`start`/`center`/`end`)                                                                                                                                   |
| `text`     | `text` (links allowed), `style` (`body`/`small`/`quote`/`label`), `color`, `align`, `icon`                                                                                                                                                                       |
| `image`    | `image` (site path or uploaded asset, with `alt`), `shape` (`rect`/`round`), `radius`, `fit` (`contain`/`cover`), `maxWidth` (size)                                                                                                                              |
| `video`    | `src` (site path, `.mp4`/`.webm`) or `asset` (exactly one), `poster` (asset or site image path), `alt`                                                                                                                                                           |
| `button`   | `label` (≤ 40), `variant` (`primary`/`secondary`/`ghost`), `icon`, `action`: `{ type: "next" }`, `{ type: "exit", exit }` or `{ type: "link", href }`                                                                                                            |
| `options`  | `mode` (`single`/`multi`), `question`, `options` (1–20, each may have an `icon`), `layout` (`list`/`grid`/`chips`/`yesno`), `columns` 1–3 (grid only), `imageStyle` (`tile`/`art`/`card`/`round`); single: `autoAdvance`, `routeByAnswer`; multi: `max`, `route` |
| `input`    | `kind`: `text` (needs `question` and `maxLength` ≤ 64) or `email` (the lead's email: no question); `label`, `placeholder`, `required`                                                                                                                            |
| `chart`    | `kind` (`growth`/`compare`), `startLabel`, `endLabel`, `axisLabels` (2–4), `caption`                                                                                                                                                                             |
| `progress` | `style` (`bar`/`ring`), `items` (1–5 checklist lines), `durationMs` 1000–20000, `advanceWhenDone`                                                                                                                                                                |
| `spacer`   | `height`                                                                                                                                                                                                                                                         |
| `row`      | `blocks` (1–6), `gap`, `align`, `justify` (`start`/`center`/`end`/`between`), `wrap`, `fullBleed`, `expandOnDesktop`, `stackOnMobile`                                                                                                                            |
| `stack`    | A card: `blocks` (1–12), `gap`, `background` (token), `border`, `radius`; padding from the block's `padding`. No `background`: transparent, its text keeps the tone of what it sits on                                                                           |
| `custom`   | `component` from `CUSTOM_BLOCKS` and its `props`, checked by that component's own schema                                                                                                                                                                         |

**Icons** (`BLOCK_ICONS`, line icons drawn by the displayer): `lock`, `gift`, `clock`, `check`,
`close`, `minus`, `arrow-right`, `star`, `mic`, `sparkle`. Used on text, buttons and options.

**Custom blocks** (`CUSTOM_BLOCKS`) are components written in code for what blocks can't express.
Each takes small, strict props. Adding one is a code change, never data:

| Component            | Props                                    | What it is                                  |
| -------------------- | ---------------------------------------- | ------------------------------------------- |
| `science_quote`      | `from`, `fallback?` (question keys)      | The research line picked by an answer       |
| `own_voice_figure`   | none                                     | "What you hear vs what they hear" figure    |
| `quiet_cost_counter` | `answer`                                 | Counts up what staying quiet costs          |
| `friend_says`        | `answer`                                 | "Your friend would say…" lines              |
| `minutes_dials`      | `question`, `minutes` (2–6 numbers)      | Minutes-a-day dials; asks a question        |
| `predict_summary`    | `minutesKey`                             | The plan's end date from the minutes answer |
| `plan_summary`       | `goalKey`                                | The plan recap                              |
| `commit_slides`      | `slides` (2–5 lines)                     | Promise slides tapped through               |
| `consent_banner`     | `termsHref`, `privacyHref?` (site paths) | Terms and privacy consent                   |

## The screen

`BlockScreenContentSchema`: `blocks` (at least 1), `background` (token), `backgroundImage`,
`width` (`column`, the phone-width column, or `full`), `chrome: { header?, back? }`.

**Limits** (constants in `funnel-blocks.ts`, each tested at the limit and one over):

| Limit                                                     | Value           | Constant                                        |
| --------------------------------------------------------- | --------------- | ----------------------------------------------- |
| Blocks on a screen, counting those inside rows and stacks | 40              | `BLOCKS_MAX`                                    |
| Container nesting (a stack in a row is 2)                 | 2               | `ROW_MAX_DEPTH`                                 |
| Blocks in a row / in a stack                              | 6 / 12          | `ROW_MAX_ITEMS`, `STACK_MAX_ITEMS`              |
| Margin / padding / gap px                                 | 240 / 120 / 120 | `MARGIN_PX_MAX`, `PADDING_PX_MAX`, `GAP_PX_MAX` |
| Questions on a screen                                     | 5               | `SCREEN_QUESTIONS_MAX`                          |
| Typed answer length                                       | 64              | `TEXT_INPUT_MAX_LENGTH`                         |

**Screen rules.** Issues point at the block, e.g. `["blocks", 1, "blocks", 0, "id"]`.

- Block ids, option ids (across the screen) and question keys are unique.
- At most one options block routes (single with `routeByAnswer`, or multi with `route`).
- Every answer can be submitted, so no screen traps the visitor:
  - a single choice needs `autoAdvance` (leave on the pick) or a `next` button;
  - a multiple choice, a text input, an email input and `minutes_dials` need a `next` button
    (`minutes_dials` has no auto-advance: the visitor may turn the dials more than once);
  - an exit button doesn't count: it leaves without submitting;
  - `autoAdvance` is refused on a screen that asks anything else (another question or the email),
    which would be left unanswered.

  On a routing screen the `next` button **submits** the answer, and the answer still picks the
  exit. A screen with no questions and no buttons (an end screen) is valid.

- A `progress` with `advanceWhenDone` isn't allowed on a routing screen: it would leave before
  there is an answer to route by.
- An exit button's exit is not `next`, `else` or one of the routing block's exits.
- A screen with a **required** email input (the email gate, below) may only be left by its `next`
  button: exit buttons, a `progress` with `advanceWhenDone` and custom blocks that can move on
  (anything outside `CUSTOM_BLOCKS_THAT_STAY`, today `commit_slides`) are refused there. The
  player backs this up: a submit (the `next` button, a finished progress, a custom block's `next`)
  is ignored while an input on the screen isn't valid.

## Answers, exits and variants

`BlockScreenNodeSchema` is `{ template: "blocks", content, variants?, name?, showIf?, section?,
position?, group? }`: the same screen fields as a template node.

- **Questions** (`blockScreenQuestions`): each options block (`single` / `multi`, its option
  values), each text input (kind `text`: any string of 1–64 characters, `values: null`) and each
  `minutes_dials` (its minutes as values). A text question has no `savesTo`: app fields hold known
  values, and a typed answer could be anything (and may be personal). The email input is the
  lead's email, not an answer; a block screen with a **required** one counts as the funnel's
  **email gate** (`nodeKinds` gives it the kind `email_gate`), which stands in for sign-up in the
  publish checks, as the `email_gate` template does: the account is made after payment. An
  optional email input doesn't count, because a visitor may pass it empty. Nothing on the gate
  can leave it without the email (see the screen rules above).
- **Question keys across screens.** A key is asked once on any path. Screens on separate
  branches may ask the same key if each asks the same kind of answer (each may offer its own
  options) and saves it to the app the same way (the same `savesTo`, or none on all of them),
  because answers are mapped to app fields by key alone: Unmuted v1 asks `age-range` on
  `age-man` and `age-woman`. A key asked twice on one path is refused
  (`Question "<key>" is asked by another screen too`), and so is a shared key saved differently
  (`Question "<key>" saves to the app differently on another screen`); twice on one screen is
  that screen's own issue.
- **Exits** (`blockScreenExits`): a routing single choice has one exit per option id; a routing
  multi choice has its rules' exits and `else`; otherwise `next`. Each exit button adds its exit.
  `blockScreenExitTaken(content, answers, pressedExit?)` gives the exit a visitor takes: the
  pressed exit button's exit, else (for an auto-advancing pick or a pressed `next`) the routing
  answer's exit, else `next`.
- **Variants:** `{ id, when?, default?, content: { blocks?: { [blockId]: change }, screen?:
{ background? } } }`, the same rules as template variants (one rule-less default, others change
  something). Changes by block type: heading and text `text`, `color`; image `image`; video
  `video` (a whole new source); button `label`; options, per option id, `label`, `image`, `hint`,
  `reaction`. The node refuses unknown blocks, unknown option ids and fields the block type can't
  change, and checks the merged screen again. `blockVariantContent(node, id)` merges by block and
  option id. Since only copy and looks change, questions and exits are the same for every variant.
  A variation that changes nothing yet (no block and no background) is allowed in a draft (the
  editor adds one, then the admin changes it) but refused when publishing (`checkGraphRules`).

## Renderer and player

`packages/funnel-renderer` (`@speakup/funnel-renderer`, issue #141) draws block funnels. It is
TypeScript source with no build step: an app lists it in Next's `transpilePackages` and imports
`@speakup/funnel-renderer` (the core, the blocks, the block screen and the player) or
`@speakup/funnel-renderer/custom` (the custom block contract). It is plain React: ESLint refuses
imports of `next`, `@clerk/*` and anything under `apps/`, so the app passes in what it needs
(consent, Stripe, tracking) through props.

The pure core, in `src/core/` (Node tests next to each file):

| File                                                                 | What it does                                                                                                                                                                                                                                                                |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`graph.ts`](../packages/funnel-renderer/src/core/graph.ts)          | `BlockFunnelDefinitionSchema`: the shared draft schema (`FunnelDraftDefinitionV2Schema`: structure, theme) plus at least one screen and wired variations that exist; not the publish rules, since walks are kept bounded (`walk.ts`). `pickBlockVariant`, `blockAppAnswers` |
| [`theme.ts`](../packages/funnel-renderer/src/core/theme.ts)          | `themeVars(theme)`: every token as a `--fb-*` CSS variable (`--fb-color-<token>`, `--fb-size-<step>`, `--fb-font`, `--fb-weight-heading`/`-body`, `--fb-radius`, `--fb-screen-padding`, `--fb-block-gap`); `isReadable(fg, bg)`, the 4.5:1 check                            |
| [`markup.ts`](../packages/funnel-renderer/src/core/markup.ts)        | `parseInline`: `[label](/path)` links first (exact form, site paths only), then `**bold**`, then `*accent*`; placeholders are kept whole                                                                                                                                    |
| [`Inline.tsx`](../packages/funnel-renderer/src/core/Inline.tsx)      | `<Inline text fill links? />`: draws the parsed copy and fills each plain piece afterwards, so an answer is always plain text                                                                                                                                               |
| [`text.ts`](../packages/funnel-renderer/src/core/text.ts)            | `fillText`: `{{q:key}}` (option labels, `questionLabels(def)`), `{{answer:field}}`, `{{count}}`, `{{days}}`, `{{date}}`, in one pass                                                                                                                                        |
| [`walk.ts`](../packages/funnel-renderer/src/core/walk.ts)            | `startScreen`, `nextScreen`, `arrivedVia`, `shownVariant`, `previousScreen`, `pathAt`, `progressOf`                                                                                                                                                                         |
| [`session.ts`](../packages/funnel-renderer/src/core/session.ts)      | `newSessionId`, `drawSplits` / `splitRoll`, `StoredSessionSchema` / `readStoredSession`, the `FunnelPlayerEvent` type                                                                                                                                                       |
| [`custom/index.ts`](../packages/funnel-renderer/src/custom/index.ts) | `CustomBlockComponents` (one component per `CUSTOM_BLOCKS` id, typed by its props schema), `SystemScreenProps` / `SystemScreens` (screens the app draws itself, by template id), the `customBlocks` registry                                                                |

How a visitor moves (as `apps/web/funnel/engine.ts`, ported, since the renderer never imports an
app):

- **Logic nodes** are passed straight through, never shown: a union through `out`, a router
  through the exit its rules pick from the answers on the path so far (`routerExit`), a split
  through the session's draw.
- **Skipped screens:** a screen whose `showIf` is false is passed through `else` (a routing
  multiple choice) or its first exit.
- **Exits:** the exit button pressed on the screen (`WalkState.pressed`), else the one the answer
  picks, else `next`. A system screen leaves through the exit it passes to `next`, if its node
  has that exit (the admin test run's template screens have a button per exit); otherwise as any
  screen. A screen whose routing answer is missing goes nowhere.
- **Variations** follow `pickBlockVariant`: the wire the visitor came through, then the union with
  the most inputs whose options they all picked on their path, then a `when` rule, then the
  default.
- **Back** goes to the previous screen on the path, skipping loaders: a loader template, or a block
  screen with a `progress` block that advances when done.
- **Progress** counts screens on the path against those plus the longest way on; logic nodes
  never count, nor screens whose `showIf` fails.
- Every walk is bounded by the node count, so a definition with a loop can't hang the page.

**A/B splits** are drawn in the browser until the API serves block funnels (`SPEC.md` §12):
`splitRoll(sessionId, nodeId)` hashes the pair to 0–99 and `pickSplitBranch` turns that into a
branch by weight, so the same session always gets the same branch. An override (the app's
`?split=` demo tool) wins only if it names a branch of that split.

### Blocks, screen and player

- **Blocks** (`src/blocks/`): one component per block type (`BLOCK_COMPONENTS`, an exhaustive map),
  styled from the theme's `--fb-*` variables. Options are buttons with the radio (single) or
  checkbox (multi) role, in a group named by the screen's first heading; visible focus rings, line
  icons only.
- **`BlockScreen`** (`src/screen/`): the screen's background, header and blocks in a column that
  fills the screen (so `margin.top: "auto"` pins a block to the bottom). The header has Back and,
  for a screen in a **chapter** (its node's `section`), the chapter's name and a rail across the
  funnel's chapters (`chapterOf` in `walk.ts`: chapters in the order the graph reaches them, the
  fill counting only that chapter's screens); the app's logo takes the name's place where given.
  A funnel without chapters shows one progress bar instead. The screen carries
  `data-tone="dark" | "light"`, so the app can paint the window to match. A pick's `reaction`
  opens a drawer before the screen moves on.
- **`Player`** (`src/player/`) plays a definition one screen at a time. Props:

  | Prop             | What it is                                                                                                                  |
  | ---------------- | --------------------------------------------------------------------------------------------------------------------------- |
  | `definition`     | The block funnel (`BlockFunnelDefinitionSchema`)                                                                            |
  | `storageKey`     | Where the run (session id, answers, path, pressed exits) is saved in `localStorage`; the app starts it with its own prefix  |
  | `custom`         | Custom block components (the renderer's `customBlocks`)                                                                     |
  | `system`         | Screens the app draws itself, by template id (`SystemScreens`: `loader_ring`, `paywall`...), drawn bare, without the header |
  | `onEvent`        | `screen_viewed` (with the variation), `answer` (each question of a submitted screen) and `exit` events                      |
  | `onLead`         | `(email, sessionId)` when a screen with an email input is submitted                                                         |
  | `onEnd`          | The visitor left a screen with no edge out                                                                                  |
  | `splitOverrides` | Split branches forced by the app's demo tools                                                                               |
  | `maxAgeMs`       | A saved run untouched longer than this starts over (apps/funnel-blocks: `RESUME_TTL_DAYS`, as the visitor record)           |
  | `logo`           | Shown on the start screen and on screens outside a chapter                                                                  |
  | `assetUrl`       | Where an uploaded asset loads from                                                                                          |

  One browser-history entry per screen (the phone's Back goes back a screen; a loader is replaced,
  not pushed, so Back skips it); a 160 ms leave animation going forward, none with reduced motion.
  The server renders the start screen; the stored run takes over on the client. A stored run is
  stamped `updatedAt` on each change; on load it is replayed from the start with the walk and cut
  where it no longer follows the graph (a published change), so the visitor resumes where they can.

- **Custom blocks** (`@speakup/funnel-renderer/custom`): Unmuted's, ported from v1. They read
  answers under `UNMUTED_KEYS` (or the keys their props name), the one set of keys the Unmuted
  definition asks under and the app's loader and paywall read too; `archetype` and `readAnswers`
  are exported for them. The consent banner draws only inside a `ConsentContext` the app provides.

`apps/funnel-blocks` plays Unmuted v1 at `/` from `src/funnels/unmuted-v1/definition.ts`, saved
under `unmuted-blocks:progress:unmuted-v1`, with its loader and paywall as system screens
(`apps/funnel-blocks/INTEGRATION.md`). With `DEMO_TOOLS` on (local and previews) it reads
`?split=node:branch,…` (`src/lib/split.ts`, checked with `SessionSplitsSchema`) as the
player's `splitOverrides`.

## In the admin editor

The funnel editor (`apps/admin`, [`features.md`](./features.md#funnel-editor-admin-app-funnelsslug))
works with block screens as follows:

- **Drawn by the renderer.** The board, the preview, the screen library and the test run draw a
  block screen with the renderer's `BlockScreen` (`apps/admin/app/funnels/_preview/`), in the
  funnel's theme, else `DEFAULT_FUNNEL_THEME` (a library screen in its own funnel's theme), as a
  visitor with no answers sees it. Template screens, whose look lives in `apps/web`, are drawn as
  placeholders (template name, heading, option labels).
- **New screens are block screens.** The library's **New** tab has one entry, **Blank block
  screen** (a "New screen" heading and a Continue button); template screens can still be copied
  from **Screens**.
- **Block inspector** (`apps/admin/app/funnels/[slug]/graph/block-inspector/`). The screen's
  pop-up and the side panel edit a block screen in forms:
  - **Screen:** background colour and image, width, header and back button.
  - **Blocks:** a tree, top to bottom, with the blocks inside a row or stack nested under it.
    **New block** + **Add block** adds one at the end of the screen; a selected row or stack has
    **New block in this row/stack** + **Add to this row/stack**. Each block moves up or down
    among its siblings and can be removed (with its variations' changes to it; removing a routing
    choice leaves Continue leading where its first answer led). The schema's limits are checked
    first, and an action that can't be done is off and says why: 40 blocks a screen (a new row or
    stack brings a text block inside it, so it counts 2), 6 in a row, 12 in a stack, rows and
    stacks 2 deep, 5 questions a screen, the last block of a screen or of a row. A block with a problem is marked
    "Has a problem" in the tree, and so is the row or stack it is in (in a variation too).
  - **Fields** per block type; tokens are selects (palette colour, size, weight, align, corners,
    icon), images and videos use the editor's media picker (or a path on the site), and lengths
    are whole px in the schema's range: margin per side takes px or **auto** (and so does a
    spacer's height); padding and gap take px only. New blocks get ids unique on the screen, new
    options ids unique on the screen, and new questions keys unique in the funnel. **Route by
    answer** is a switch: on a single choice it is `routeByAnswer`, on a multiple choice one rule
    per option; either way the new exits lead where Continue led, and switched off, Continue
    leads where the first exit did. Switched while the screen has a problem, the rewiring waits
    and happens with the first edit that makes the screen valid. A custom block picks its
    component and edits its props as JSON, checked against the component's schema.
  - **Errors** from `BlockScreenNodeSchema` (and the email-gate rules) show on the field at their
    path; those no field shows are listed with the block or under the tree.
  - **Variations:** a variation's tab shows the same inspector, where only what the variation may
    change is editable (heading and text copy and colour, image, video, button label, options'
    labels, hints and pictures, the screen's background, whose empty choice is "Same as the
    screen"); edits go into `variants[].content.blocks[blockId]` (or `screen.background`), and
    clearing one goes back to the screen's. The inspector's list of what may change is a copy of the schema's, which a test
    checks against the schema for every field its block change has, so a new one fails the test.
  - **Edit as JSON** stays for what the forms don't reach: route rules naming several options,
    reactions, date picks, savesTo, block ids.
- **Theme** has its own panel (see "Theme" above).
- **Labels.** A block screen without a name is called by its first heading, without its `**bold**`
  and `*accent*` marks (`blockScreenTitle`); the screen library's API sends that `label` and the
  funnel's `theme` with each screen.
- **Publishing** refuses text that fails block contrast ("Some text is hard to read", listing
  where), then warns "Block funnels don't play at /f yet." before it publishes a funnel with
  block screens (web's `/f/<slug>` is a 404 for it until phase 4).
- **Test run.** The saved draft plays in the renderer's `Player`, in memory, once it passes the
  publish rules; template screens are system screens with a button per exit, and each split takes
  its first branch unless one is picked in the dock.

## Unmuted v1 coverage

As built in
[`apps/funnel-blocks/src/funnels/unmuted-v1/definition.ts`](../apps/funnel-blocks/src/funnels/unmuted-v1/definition.ts)
(29 v1 screens, 31 nodes; a test walks it for v1's answer sets and gets v1's screen order).

| v1 screen                            | As blocks                                                                                                                                  |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| hero                                 | label with icon + heading + text + options grid (2 columns, card images, routes by gender), `consent_banner`, company line and legal links |
| age                                  | two nodes, `age-man` and `age-woman`: options grid with each gender's portraits                                                            |
| situation                            | two nodes, `situation-man` and `situation-woman`: the dating option worded and placed for the gender (variations can't add an option)      |
| difficulties                         | multi list with tile images + Continue                                                                                                     |
| science                              | dark, video, `science_quote` (situation, else difficulties)                                                                                |
| personality                          | single list with art images, routes to the matching personality-fit variation                                                              |
| personality_fit                      | dark, video, heading, text; three variations and a default                                                                                 |
| q_write, q_repeat, q_fillers, native | "Is this you?" label + the statement as the heading + yes/no options with icons; "That's me" opens a reaction (without v1's picture)       |
| own_voice                            | `own_voice_figure` + heading + accent text                                                                                                 |
| group, talked_over                   | single list with tile images; talked_over's "stop" and "give" open a reaction                                                              |
| quiet                                | single list, routes "never" to quiet_never and the other counts to quiet_cost (v1's `visible`)                                             |
| quiet_cost                           | dark, image, `quiet_cost_counter` (count and dots above the line, where v1 puts the line beside the count)                                 |
| quiet_never, voice_perception        | dark, image, heading, text                                                                                                                 |
| voice_now                            | `friend_says` + chips (`max: 2`) + Continue                                                                                                |
| voice_goal                           | chips (`max: 2`) + Continue                                                                                                                |
| leaders                              | grid, 3 columns, round images; routes to the leader's leader_line variation                                                                |
| leader_line                          | heading + video + text; nine variations and a default                                                                                      |
| minutes                              | `minutes_dials` + Continue (v1 moves on with the pick)                                                                                     |
| predict                              | heading + `predict_summary` (the date, the curve and the caption)                                                                          |
| loader                               | `loader_ring` node drawn by the app (system screen)                                                                                        |
| email                                | heading with accent, email input, privacy and bonus lines, button pinned to the bottom                                                     |
| plan                                 | heading + `plan_summary` + "Get my plan"                                                                                                   |
| commit                               | dark, `commit_slides`                                                                                                                      |
| paywall                              | `paywall` node drawn by the app (system screen, Stripe)                                                                                    |

Email, plan and commit sit outside the chapters (no `section`), so they show the logo and no rail,
like v1. Question keys are `UNMUTED_KEYS` (`write-vs-talk`, `group-talk`, `minutes`...), plus
`age-range` and `native-speaker`, which nothing reads; option values are v1's. The fixtures in
[`funnel-blocks-unmuted.test.ts`](../packages/shared/src/funnel-blocks-unmuted.test.ts) still
rebuild four screens as schema checks.
