# Unmuted web funnel: build handoff

This folder is everything needed to build the Unmuted onboarding quiz, result, plan and paywall as a mobile-first web funnel. Read this file first, then open the files it points to.

## Prompt to start Claude Code with

> Build the Unmuted web funnel described in `HANDOFF.md`. Treat `logic/quiz-prototype-v3.1.html` as the source of truth for screen order, copy, branching and scoring. Treat `design/screens/*.jpg` and `design/source/*.dc.html` as the source of truth for how every screen looks. Use the images in `public/img/` as they are. Start by reading `HANDOFF.md` end to end, then propose a component list and a file structure before writing code. Match the screenshots pixel-close at 390×844.

## What's in this folder

| Path                                                                   | What it is                                                                                                                                                                                                                                                                                                                                                                                      |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `HANDOFF.md`                                                           | This file: flow, per-screen visuals, logic summary, design system, assets, open items.                                                                                                                                                                                                                                                                                                          |
| `logic/quiz-prototype-v3.1.html`                                       | Working, unstyled prototype. Every screen ID, all copy, all branching, scoring, profile choice, Sound Gap, plan generation. Open it in a browser and toggle **Notes** to see the visual note for each screen. Its debug panel shows answers and scores live.                                                                                                                                    |
| `design/screens/*.jpg`                                                 | Rendered design for each screen at 390 px wide (2× JPEG). Variants are in the file name, e.g. `I01-start__goal-work__gender-man.jpg`. 83 images.                                                                                                                                                                                                                                                |
| `design/source/*.dc.html`                                              | The design source behind each screenshot. The markup uses inline styles, so exact sizes, colours, radii, shadows and keyframes can be copied from it. `{{x}}`, `<sc-for>` and `<sc-if>` are a template syntax (value, loop, condition); the `class Component … renderVals()` block at the bottom holds that screen's data, including every copy variant and which image goes with which answer. |
| `design/screens/Foundations.jpg` + `design/source/Foundations.dc.html` | Tokens and shared components.                                                                                                                                                                                                                                                                                                                                                                   |
| `design/screens/Library.jpg`                                           | Every illustration with its name.                                                                                                                                                                                                                                                                                                                                                               |
| `public/img/{people,scenes,objects}/*.webp`                            | 96 transparent WebP illustrations (12 portraits, 12 scenes, 72 objects).                                                                                                                                                                                                                                                                                                                        |
| `public/img/manifest.json`                                             | Name, path, pixel size, bytes and the screens that use each image.                                                                                                                                                                                                                                                                                                                              |

**Precedence when sources disagree:** screenshots and design source win on looks. The prototype wins on copy, order and logic. Some prototype `vis:` notes still mention thin line icons (e.g. `[briefcase]`); the final design replaces those with object illustrations everywhere except the long habit lists (Q15, Q16).

## Flow

Four stages with a 4-segment progress bar: **You**, **How you sound**, **What it costs**, **Your plan**. Then purchase.

The order below matches `ORDER` in the prototype. "Drawn" means a dedicated design exists. "Reuse" means build it with the named layout; the images to use are listed.

| #   | ID       | Type                                 | Design reference                                                                   | Pictures                                                                                                                                                                                     |
| --- | -------- | ------------------------------------ | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Q1       | Opener, gender                       | **Drawn** `Q01-opener-gender` (+ 4 ad-context hook variants)                       | Man `p-man-mid` **left**, Woman `p-woman-blonde-mid` **right**. No question text, no badges on portraits. The picture frame is only as tall as the portrait (no empty space above the head). |
| 2   | Q2       | Age, single                          | **Drawn** `Q02-age`                                                                | None. Six text-only rows: 18–24, 25–34, 35–44, 45–54, 55–64, 65+.                                                                                                                            |
| 3   | Q3       | Goal, single                         | **Drawn** `Q03-goal`                                                               | Objects per row (see table below).                                                                                                                                                           |
| 4   | Q4       | What matters, multi                  | **Drawn** `Q04-moments` (7 goal variants)                                          | Objects per option, in the design source.                                                                                                                                                    |
| 5   | I1       | Info                                 | **Drawn** `I01-start` (7 goals × 2 genders)                                        | Scene by goal + gender (table below).                                                                                                                                                        |
| 6   | Q5       | What do you do, single               | Reuse `Q03-goal`                                                                   | Suggested: keyboard, baton, target, paper-plane, book-sound, bubble-dots.                                                                                                                    |
| 7   | I2       | Info, research                       | **Drawn** `I02-verdict` (+ job-seeker line)                                        | cue-cards ("Read it"), mouth-waves ("Heard it").                                                                                                                                             |
| 8   | Q6       | English first language, single       | Reuse `Q03-goal`                                                                   | Suggested: bubble-check, mouth-waves, bubbles-two.                                                                                                                                           |
| 9   | Q6a      | Language search                      | **Drawn** `Q06a-language`                                                          | None. Only shown if Q6 = "No".                                                                                                                                                               |
| 10  | I3       | Info                                 | **Drawn** `I03-same-mind`                                                          | None (navy card with bubbles). Only if Q6 = "No".                                                                                                                                            |
| 11  | Q7       | Group talk, single                   | **Drawn** `Q07-group`                                                              | Scene `group-man` header. Objects: megaphone, hand-to-ear, masks.                                                                                                                            |
| 12  | Q8       | Statement                            | **Drawn** `Q08-statement`                                                          | None.                                                                                                                                                                                        |
| 13  | Q9       | Silence, single                      | Reuse `Q03-goal`                                                                   | Suggested: waveform, hourglass, tea.                                                                                                                                                         |
| 14  | I4       | Info by Q7                           | **Drawn** `I04-reframe` (3 variants)                                               | listen → `meeting-pos` + hand-to-ear; talk → `group-man` + megaphone; depends → `coffee-pos` + masks.                                                                                        |
| 15  | Q10      | Statement                            | Reuse `Q08-statement`                                                              | None.                                                                                                                                                                                        |
| 16  | Q11      | Idea taken, single + sheet           | **Drawn** `Q11-credit` (with and without sheet)                                    | Bottom sheet on "Yes, more than once" uses `meeting-neg`.                                                                                                                                    |
| 17  | Q12      | Talked over, single                  | Reuse `Q03-goal`                                                                   | Suggested: bubble-dots, bubble-bolt, megaphone, mic-handheld, bubble-check.                                                                                                                  |
| 18  | I5       | Info by Q12                          | **Drawn** `I05-room` (stop/give, louder, hold/rare)                                | Badge: hourglass / megaphone / trophy.                                                                                                                                                       |
| 19  | Q13      | Friend's words, chips (max 2)        | **Drawn** `Q13-voice` (+ non-native chip)                                          | Friend portrait `p-woman-young`.                                                                                                                                                             |
| 20  | I6       | Info                                 | **Drawn** `I06-own-voice`                                                          | larynx; mouth-waves → ear-waves.                                                                                                                                                             |
| 21  | Q14      | Recording, single + sheet            | Reuse `Q03-goal`; sheet like `Q11-credit`                                          | Suggested: recorder, headphones, cassette, masks. Sheet on "I hated it": recorder on warm backdrop.                                                                                          |
| 22  | Q15      | What people told you, multi          | Reuse `Q16-habits` without icons                                                   | None. "No one says anything" is exclusive.                                                                                                                                                   |
| 23  | Q16      | Habits, multi                        | **Drawn** `Q16-habits` (scrolls, 1130 tall)                                        | Thin line icons (kept on purpose). "None of these" link.                                                                                                                                     |
| 24  | I7       | What people hear                     | **Drawn** `I07-mirror`                                                             | None. Up to 3 rows from `heardRows()`.                                                                                                                                                       |
| 25  | Q17      | Words don't come, single             | Reuse `Q03-goal`                                                                   | Suggested: bubble-dots, hourglass, bubble-check.                                                                                                                                             |
| 26  | Q18      | Speaking feeling, single             | Reuse `Q03-goal`                                                                   | Suggested: spotlight, tea, metronome, stopwatch, masks.                                                                                                                                      |
| 27  | I8       | Info by Q18                          | **Drawn** `I08-body` (nervous, excited, calm)                                      | very/out → `phone-woman-neg` + lungs; excited → `phone-woman-pos` + bubble-star; calm/ok → `phone-woman-pos` + bubble-check.                                                                 |
| 28  | Q19      | Times stayed quiet, single           | Reuse `Q03-goal`                                                                   | Suggested: bubble-check, hourglass, bubble-dots, gong.                                                                                                                                       |
| 29  | I9       | Stat by Q19                          | **Drawn** `I09-moments` (never, 1–3, 4–10, more)                                   | bubble-dots on the navy card; target on "never".                                                                                                                                             |
| 30  | Q20      | Big moment, single                   | **Drawn** `Q20-moment`                                                             | handshake, flipchart, two-chairs, bubble-bolt, bubble-heart, mic-handheld, target.                                                                                                           |
| 31  | Q20a     | When, single + date                  | **Drawn** `Q20a-date`                                                              | None. Hidden if Q20 = "No…".                                                                                                                                                                 |
| 32  | I10      | Days to go                           | **Drawn** `I10-days` (+ no-event)                                                  | None (calendar).                                                                                                                                                                             |
| 33  | Q21      | How you want to sound, chips (max 2) | Reuse `Q13-voice` chips, no portrait                                               | None.                                                                                                                                                                                        |
| 34  | Q22      | Minutes a day, tiles                 | **Drawn** `Q22-time`                                                               | None.                                                                                                                                                                                        |
| 35  | LOAD     | Loader + 2 quick questions           | **Drawn** `L1-loader`, `L2-micro`                                                  | book-sound on the fact card.                                                                                                                                                                 |
| 36  | EMAIL    | Email gate                           | **Drawn** `E1-email` (woman, man)                                                  | Blurred "you" portrait + padlock-open.                                                                                                                                                       |
| 37  | CONSENT  | Tips opt-in                          | **Drawn** `E2-consent`                                                             | paper-plane.                                                                                                                                                                                 |
| 38  | RESULT   | Profile result                       | **Drawn** `R1-result` (woman, man; scrolls)                                        | "You" portrait in navy card + book-sound.                                                                                                                                                    |
| 39  | PLAN     | Plan                                 | **Drawn** `R2-plan` (scrolls)                                                      | target at the goal point.                                                                                                                                                                    |
| 40  | I11      | Dated goals sequence                 | **Drawn** `I11-goals`                                                              | None.                                                                                                                                                                                        |
| 41  | Paywall  |                                      | **Drawn** `P1-paywall` (full scroll)                                               | ribbon on the guarantee.                                                                                                                                                                     |
| 42  | Checkout | Sheet                                | **Drawn** `CO-checkout` (idle, processing, declined, 3DS, success; wallets on/off) | None.                                                                                                                                                                                        |
| 43  | Success  | In-app browser / normal browser      | **Drawn** `SU-inapp`, `SU-browser`                                                 | clapping / trophy.                                                                                                                                                                           |

"Suggested" objects on reused screens are a starting point; swap for anything in `Library.jpg` that reads better.

### Q3 goal objects

| Option                            | Object       |
| --------------------------------- | ------------ |
| Work talks (meetings, calls)      | laptop-call  |
| Job interviews                    | handshake    |
| Public speaking and presentations | podium       |
| Speaking English clearly          | mouth-waves  |
| Talking with friends              | bubbles-two  |
| Dates                             | bubble-heart |
| Feeling confident                 | trophy       |

### I1 scene by goal and gender

The "you" gender comes from Q1.

| Goal (Q3)                | Woman           | Man           |
| ------------------------ | --------------- | ------------- |
| work, interview, english | meeting-pos     | call-man-pos  |
| presentation             | flipchart-woman | presenter-man |
| friends                  | coffee-pos      | group-man     |
| dates                    | coffee-pos      | coffee-pos    |
| confidence               | podium-woman    | presenter-man |

### "You" character

Q1 picks it. Woman = `p-woman-blonde-mid`, man = `p-man-mid`. It is used on Q1, EMAIL (blurred) and RESULT. The prototype also allows a "neutral" fallback; the design has no neutral portrait, so default to the woman portrait if Q1 is somehow missing.

## Logic (summary; the prototype is exact)

- **Ad-context hook:** the opener title changes when the funnel is opened from an ad. Prototype uses `#ctx-work|interview|presentation|english`; in production read it from a URL parameter (e.g. `?ctx=interview`). Default: "You're smarter than you sound."
- **Branching:** Q6a and I3 only when Q6 = "No". Q20a only when Q20 ≠ "none". Info screens I4, I5, I8 and I9 change copy and pictures by answer. Q11 "Yes, more than once" and Q14 "I hated it" open a bottom sheet before advancing.
- **Profiles:** five (Quiet Expert, Rusher, Softener, Over-Preparer, Second-Language Self). Options add points (`p:`), L2 only counts for non-native speakers. The goal (Q3) breaks ties. A secondary profile shows when it scores at least 60% of the primary.
- **Sound Gap:** count of options flagged `s:1`, plus 0–3 from Q19, plus 1 if the loader answer is "Often". Shown "out of 28". Small 0–6, Medium 7–13, Big 14+.
- **Habits:** top 3 from Q16, Q15, Q13 by weight. I7 shows up to 3 "what people hear" rows from the `HEARD` table, deduplicated.
- **Plan:** days until the event decide the plan type (≤7 sprint, ≤30 countdown, else 28-day standard). Blocks are split across the days left. Headline e.g. "Interview-ready by Nov 26" (event date − 1). Warm-up line only if the loader answer is "Yes".
- **Dates:** the design shows Nov 10 as today and Nov 27 as the interview; compute them in production.
- **Persist answers** so a reload resumes on the same screen.

## Design system

The canvas calls this "Cobalt Glow". Exact values are in `design/source/Foundations.dc.html`.

**Colours**

| Token            | Value             | Token             | Value                       |
| ---------------- | ----------------- | ----------------- | --------------------------- |
| bg               | #F5F5F4           | cobalt            | #1F4FD8                     |
| surface          | #FFFFFF           | cobalt-bright     | #3461F5                     |
| line             | #E4E4E7           | cobalt-tint       | #E6ECFD                     |
| border           | #D4D4D8           | navy              | #0F1B3D                     |
| chip             | #EDEDEC           | navy-muted        | #AEB9D6                     |
| ink              | #18181B           | navy-icon         | #9DB8FF                     |
| muted            | #52525B           | object-tile       | #F3F5FC                     |
| habit-tint / ink | #FEF3C7 / #854D0E | good / tint / ink | #16A34A / #DCFCE7 / #166534 |
| danger           | #B91C1C           |                   |                             |

**Glows**

- Card: `0 24px 48px -24px rgba(47,94,240,.55)`
- Primary button: `0 0 0 1px rgba(47,94,240,.3), 0 10px 30px -8px rgba(47,94,240,.75)`

**Backdrops**

- Warm (behind people and scenes): `radial-gradient(90% 80% at 50% 30%, #FFF2DF 0%, #F6F0F1 42%, #E6ECFD 100%)`
- Cool (negative scenes only): `radial-gradient(90% 85% at 50% 35%, #F3F1EE 0%, #ECEEF3 55%, #E3E7F1 100%)`

**Type:** Inter.

- Opener hook: 38/700, −0.03em.
- Screen title: 26/700, −0.02em, line-height 1.2.
- Body: 17/1.5. Secondary: 15. Small: 13.
- Stage label: 13/600, uppercase, letter-spacing 0.06em.

**Layout**

- Screen padding: 12px 20px 50px.
- Header: 44px, back chevron and wordmark.
- Progress: 4 segments, 4px tall, 4px gap.
- Primary button: 56px tall, radius 12, pinned to the bottom (`margin-top:auto`).

**Components**

- **OptionRow:**
  - Min height 62, radius 16, inset ring 1px #E4E4E7.
  - Selected state: bg cobalt-tint, 2px cobalt ring, 600 weight, check badge.
  - Object tile: 46px, radius 12, #F3F5FC, holding a 38px image.
- **Age row:** 60px, text only, 19/600.
- **Portrait tile:**
  - White card, radius 20, 300px tall.
  - Warm-backdrop inner panel, sized so the portrait (206px wide, sides lightly cropped) fills it with about 20px of headroom.
  - Label strip with an arrow.
- **Scene card:** radius 24, 300–320px tall, warm backdrop, image bottom-aligned with `object-fit: contain`.
- **Navy card:** radius 22, card glow, a soft radial cobalt light inside.
- **Chips:** 48px tall, pill. Selected: cobalt fill and white text.
- **Bottom sheet:** radius 28 at the top, 42% navy scrim.

**Motion**

- Entry: `rise` (opacity and translateY 10–16px), 480–700ms, `cubic-bezier(.2,.8,.2,1)`. List rows stagger 40–50ms.
- Waveforms open with a scaleY animation; numbers count up.
- All motion is off under `prefers-reduced-motion`.

**Desktop:** center the 390–430px column on the same background; nothing else changes.

## Assets

- Serve from `/img/people`, `/img/scenes`, `/img/objects` exactly as named. All are transparent WebP.
- Sizes:
  - Portraits: 18–26 KB.
  - Scenes: 600–700 px, 33–71 KB.
  - Objects: about 200 px, small.
- Loading:
  - Preload the two Q1 portraits; they are in the first paint.
  - Lazy-load scenes from I1 onwards, prefetching one screen ahead.
- `alt` text: copy it from the design source for meaningful images. Use `alt=""` for decorative objects.

## Not in this package / decide before build

1. **Engine, services, payments, auth, in-app-browser handling and analytics** were specified in the earlier funnel spec (`design-quiz.md`). Give it to Claude Code alongside this folder.
2. **Paywall copy has placeholders:** prices $39.99 for the first 12 weeks, then $59.99 every 12 weeks; `[support email]`; `[Legal entity name], [registered address]`. Confirm prices and legal text.
3. **Portrait diversity:** all 12 portraits are light-skinned. Generate 4–6 more in the same style before a broad launch. Q1 is the first impression.
4. **Reused screens** (Q5, Q6, Q9, Q10, Q12, Q14, Q15, Q17, Q18, Q19, Q21) have no dedicated design. Build them from the named layouts and review them in a browser.
5. **Q16** has 8 rows and scrolls; make Continue sticky.

## Done when

- Every screen in the flow table renders and matches its screenshot at 390×844, including every variant image.
- Clicking through `logic/quiz-prototype-v3.1.html` and the built funnel with the same answers gives the same path, profile, Sound Gap, habits and plan.
- Back navigation, reload/resume and reduced motion work.
- The opener paints with both portraits in under 1.5 s on mid-range 4G.
