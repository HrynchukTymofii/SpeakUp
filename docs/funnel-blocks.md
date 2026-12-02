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

> **Not accepted in a stored funnel definition yet.** `BlockScreenNodeSchema` is not part of
> `FunnelNodeSchema`, and the theme is not a field of the stored definition. Nothing stored,
> served or edited changes. The renderer (`packages/funnel-renderer`, below) reads block funnels
> with its own schema; registering block screens and the theme in the stored definition is a
> later phase (`SPEC.md` §12). The hard-coded funnels in `apps/funnel` are not changed by any of
> this.

## Rules that hold for every block screen

- **No CSS, markup or raw values.** Every object is strict (unknown keys such as `style` or
  `className` are refused). Colours, sizes, radius and font come from the theme, by token name.
  The only numbers are px lengths in fixed ranges.
- **Readable palette.** The theme checks each text colour against the background it is meant
  for (WCAG AA, 4.5:1; list below). A block's `color` on whatever background its screen or card
  has is **not** checked yet: a heading in `mutedText` on a `dark` screen passes. That check comes
  with phase 2, when the theme is attached to the definition (`SPEC.md` §12).
- **Logic stays in the graph.** A block screen has questions and exits like any template screen.
  Routing, unions, routers and splits work on it unchanged. Variations change copy and looks only.
- **Links stay on the site.** Button links and `[label](href)` links in text take a path on this
  site only (`/legal/terms#refunds`). Full URLs, `//host`, `/\host` and schemes such as
  `javascript:` are refused. The schema only checks the exact `[label](href)` form, so the
  displayer must turn only that form into links (no autolinks, HTML or reference links), and must
  find the links **before** it fills in answers (`{{q:…}}`): a visitor's answer must never become
  a link.

## Theme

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

Nothing else is checked: `border`, `success` and `danger` have no pair, and neither has any
combination a screen makes by giving a block a `color` or a card a `background`.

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
| `stack`    | A card: `blocks` (1–12), `gap`, `background` (token), `border`, `radius`; padding from the block's `padding`                                                                                                                                                     |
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

## Answers, exits and variants

`BlockScreenNodeSchema` is `{ template: "blocks", content, variants?, name?, showIf?, section?,
position?, group? }`: the same screen fields as a template node.

- **Questions** (`blockScreenQuestions`): each options block (`single` / `multi`, its option
  values), each text input (kind `text`, any short string) and each `minutes_dials` (its minutes
  as values). The email input is the lead's email, not an answer.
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

## Renderer and player

`packages/funnel-renderer` (`@speakup/funnel-renderer`, issue #141) draws block funnels. It is
TypeScript source with no build step: an app lists it in Next's `transpilePackages` and imports
`@speakup/funnel-renderer` (the core, and later the blocks and the player) or
`@speakup/funnel-renderer/custom` (the custom block contract). It is plain React: ESLint refuses
imports of `next`, `@clerk/*` and anything under `apps/`, so the app passes in what it needs
(consent, Stripe, tracking) through props.

The pure core, in `src/core/` (Node tests next to each file):

| File                                                                 | What it does                                                                                                                                                                                                                                                                |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`graph.ts`](../packages/funnel-renderer/src/core/graph.ts)          | `BlockFunnelDefinitionSchema`: the v2 graph whose nodes may also be block screens, plus an optional `theme`. Checks the structure (start, edges between existing nodes out of real exits, one edge per exit, wired variations exist). `pickBlockVariant`, `blockAppAnswers` |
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
  picks, else `next`. A screen whose routing answer is missing goes nowhere.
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

## Unmuted v1 coverage

How each v1 screen maps to blocks. Four are rebuilt as test fixtures in
[`funnel-blocks-unmuted.test.ts`](../packages/shared/src/funnel-blocks-unmuted.test.ts).

| v1 screen                            | As blocks                                                                                                                                   |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| hero                                 | heading + text + options grid (2 columns, card images), legal text links, `consent_banner`, `routeByAnswer` for the gendered age variations |
| age                                  | options grid with card images; variations override the images                                                                               |
| situation                            | Gap: the dating option is added and placed by gender. A custom block or a later rule                                                        |
| difficulties                         | multi list + bottom button (the pick-count placeholder is a small gap)                                                                      |
| science                              | dark background, video, `science_quote`                                                                                                     |
| personality                          | single, art images, `routeByAnswer` (fixture)                                                                                               |
| personality_fit                      | Full (fixture): dark, video, heading, text, three variations and a default                                                                  |
| q_write, q_repeat, q_fillers, native | Full (q_write is a fixture): label + quote + yes/no options with icons and a reaction                                                       |
| own_voice                            | `own_voice_figure`, stacks for the cards                                                                                                    |
| group, talked_over, quiet            | single list with tile images, reactions; quiet routes by answer                                                                             |
| quiet_cost                           | dark + image + `quiet_cost_counter` + text + button                                                                                         |
| quiet_never, voice_perception        | Full                                                                                                                                        |
| voice_now                            | chips with `max: 2` + `friend_says`                                                                                                         |
| voice_goal                           | Full                                                                                                                                        |
| leaders                              | grid, 3 columns, round images                                                                                                               |
| leader_line                          | heading + video + text, nine variations                                                                                                     |
| minutes                              | `minutes_dials`                                                                                                                             |
| predict                              | heading + text with `{{date}}` + growth chart; the plan-end date via `predict_summary`                                                      |
| loader                               | Stays the `loader_ring` template                                                                                                            |
| email                                | Full (fixture): `*accent*` heading, email input, privacy text with a lock, submit pinned with `margin.top: "auto"`                          |
| plan                                 | `plan_summary`                                                                                                                              |
| commit                               | `commit_slides`                                                                                                                             |
| paywall                              | Stays the `paywall` template                                                                                                                |

v1 saves q_write's answer as `q_write_vs_talk`. Funnel question keys are `[a-z0-9-]`, so the
fixture uses `write-vs-talk`, as the v2 Unmuted definition (`funnel-unmuted.ts`) already does.
