# Features

What SpeakUp does today, from the user's side, with pointers to the code. The product scope and
the reasons behind it are in `SPEC.md` §1; how it's built is in [`architecture.md`](./architecture.md).

## In one sentence

People record themselves speaking and get feedback on pace, pauses, filler words, clarity and —
for read-aloud tasks — reading accuracy, then practice with short lessons.

## Pages

Marketing pages are served on the site host (`speakup.fibipals.com`), everything else on the app
host (`app.speakup.fibipals.com`); a page asked for on the wrong host redirects to the right one.

| Route                           | Host | Who              | What                                                                                          |
| ------------------------------- | ---- | ---------------- | --------------------------------------------------------------------------------------------- |
| `/`                             | site | everyone         | Landing: value proposition, how it works, feedback, lessons, funnel entry, "Download the app" |
| `/privacy`, `/terms`, `/refund` | site | everyone         | Legal pages (texts in `app/(marketing)`, owner facts in `lib/legal.ts`)                       |
| `/start/<step>`                 | app  | everyone         | The onboarding funnel (below), the bundled default `main`                                     |
| `/f/<slug>/<step>`              | app  | everyone         | The same funnel shell with a definition from the API (ad links; unknown slug → 404)           |
| `/sign-in`, `/sign-up`          | app  | everyone         | Clerk forms, themed like the app                                                              |
| `/pricing`                      | app  | everyone         | Free vs Pro: the /pricing plans with Paddle's localized terms, upgrade button                 |
| `/install`                      | app  | everyone         | Put SpeakUp on the home screen, or "Not now, continue" (see "Installing the app" below)       |
| `/offline`                      | app  | everyone         | Shown by the service worker when a page can't load; `noindex`                                 |
| `/app`                          | app  | signed in        | Path tab (home): streak and today's minutes, warm-up, Library link, 8 units, "Continue" bar   |
| `/app/warm-up`                  | app  | signed in        | Pitch warm-up: 1 minute of box breathing, then back home; records nothing                     |
| `/app/library`                  | app  | signed in        | Library: warm-up, "Continue" (or speaking check), picks, courses                              |
| `/app/courses/<slug>`           | app  | signed in        | One course: its lessons as a winding path; back to the Library                                |
| `/app/lessons/<slug>`           | app  | signed in        | Lesson: step-by-step (why → example → try this → exercises → done); in-app confidence lessons |
| `/app/practice`                 | app  | signed in        | Practice: one card per mode                                                                   |
| `/app/practice/<mode>`          | app  | signed in        | A mode, started at once: a random new topic, "another one", the recorder                      |
| `/app/challenges`               | app  | signed in        | 7-day story challenge, "speak like a legend", contests (coming soon)                          |
| `/app/profile`                  | app  | signed in        | Stats, daily goal, goal picker, skills, score trend, recurring problems, recent recordings    |
| `/results/<attemptId>`          | app  | signed in, owner | Waits for the analysis, then the report; `?next=` adds "Continue" (next topic / lesson step)  |
| `/app/billing`                  | app  | signed in        | Plan, status, renewal date, usage today, "Manage subscription"                                |
| `/admin/<rest>`                 | app  | everyone         | A 308 to the admin app's `/<rest>` (`ADMIN_APP_URL`); a 404 while that isn't set              |

The public Unmuted funnels (the quiz at `/`, v1 at `/v1`, v2 at `/v2`, and v2's
four looks at `/v2-blue`, `/v2-green`, `/v2-graphite`, `/v2-violet`) are a separate app,
`apps/funnel`, with hand-coded screens; they are not built with the funnel admin. See
[`apps/funnel/README.md`](../apps/funnel/README.md). Unmuted v1 rebuilt from block screens plays in
`apps/funnel-blocks` ([`funnel-blocks.md`](./funnel-blocks.md)).

The admin app (`apps/admin`) is a separate site on `admin.speakup.fibipals.com` (port 3400
locally), never indexed by search engines:

| Route                 | Who      | What                                                                                   |
| --------------------- | -------- | -------------------------------------------------------------------------------------- |
| `/login`              | everyone | Admin sign-in (below)                                                                  |
| `/funnels`            | admins   | Funnel admin (below): the funnels list and the screen library; "Sign out"              |
| `/funnels/<slug>`     | admins   | Funnel editor (below): a funnel's screens as a graph board, with a preview             |
| `/funnels/<slug>/try` | admins   | Test run (below): walk the funnel's wires before launch                                |
| `/plans`              | admins   | Plans (below), with Stripe's prices; "Sign out"                                        |
| `/`                   | admins   | Goes to `/funnels`; any page without a session goes to `/login` first, then back to it |

## Installing the app (`/install`)

The app host is an installable web app (see [`architecture.md`](./architecture.md)). `/install`
shows `InstallCard` — the install button, the iOS Share → Add to Home Screen steps, or a fallback,
depending on the browser — and a "Not now, continue" button. Links come from `installHref(from,
next)` in `apps/web/lib/pwa/install-href.ts`:

- `from` (`landing`, `funnel`, `purchase`; anything else counts as `direct`) is sent with the
  install analytics events.
- `next` is where "Not now, continue" goes, default `/app`. Only same-site paths are accepted;
  anything else falls back to `/app`, so the link can't send people to another site.
- Opened inside the installed app, the screen skips straight to `next`.
- The landing's "Download the app" opens `/install?from=landing&next=%2Fapp`. There, signed-out
  visitors also get "New here? Take the 2-minute speaking check" → `/start`.
- The end of the funnel opens it for everyone, free or paid: the paywall's "Continue with the free
  plan" goes to `/install?from=funnel&next=%2Fapp`, and a completed upgrade there goes to
  `/install?from=purchase&next=%2Fapp`.
- Upgrading on `/pricing` or `/app/billing` shows the same `InstallCard` (placement `purchase`)
  under "You're on SpeakUp Pro" instead of leaving the page.

## The onboarding funnel (`/start`, `/f/<slug>`)

Mobile-first flow for visitors from ads. One URL per step, so back/forward and analytics work; the
state is kept in the browser so a reload resumes where the visitor left off. The funnel is data:
[`packages/shared/src/funnel-default.ts`](../packages/shared/src/funnel-default.ts) exports
`DEFAULT_FUNNEL_DEFINITION`, a JSON-safe list of steps checked by `FunnelDefinitionSchema`
(`packages/shared`) — add, remove or reorder steps there. Conditions are declarative rules and text can insert earlier answers (`{{answer:goal}}`).
Each screen is a template (question, multiple choice, slider, statement, video, plan loader, and
the fixed microphone, recording, sign-up, results, plan and paywall screens) filled with content:
its heading and copy, an optional mascot mood or image (uploaded, or on this site), on statements
an optional uploaded video, its options and button label. The look
comes from the template, so every funnel stays on the design system. A screen can have **variations**:
other copy for some visitors (for example a different heading for people who want to pitch). A
visitor sees the variation the option they picked is wired to, else the one a **union** of options
they all picked earlier points at (the union with the most options wins), else one whose rule their
answers match, else the screen's default. A multiple-choice screen either just continues, or **routes
by the pick** (the first rule naming any picked option decides the next screen, otherwise "else").
Two kinds of node have no screen: a **router** sends visitors on by their earlier answers (the first
of its rules that holds, otherwise "else"), and an **A/B split** sends a set share of visitors down
each branch (drawn once per visitor by the server, so they keep it).
`/start` always renders that bundled definition. `/f/<slug>` renders the live `Funnel` row with
that slug from the database (seeded: `main`); `/f/main` falls back to the bundled copy when the API
is unavailable. Both share the visitor's saved progress for `main`.

1. **Questions:** goal, situations where speaking is hard, first language, nervous symptoms,
   self-rated confidence (1–5), time per day. Single-choice answers move on with one tap.
2. **Reflections:** two short screens that respond to earlier answers. The config names a
   personalizer (`goalReflection`, `symptomReflection`); the wording lives in `personalize.ts`.
3. **Mini-lesson:** a short video on what we measure. It starts by itself, with sound when the
   browser allows it, otherwise muted with a "Tap for sound" button. "Continue" unlocks after 10 s
   or at the end.
4. **Microphone permission:** explained first, with per-browser help when it's blocked.
5. **Speaking check:** answer a short prompt picked by the visitor's goal, without a script
   (`check-<goal>`, e.g. "tell me about yourself" for interviews; 3-2-1 countdown, timer, live
   level meter, max 45 s), play it back, re-record or submit. A bot check runs invisibly before
   submit.
6. **Sign-up gate:** "your analysis is being prepared" with live progress while the visitor creates
   an account. Signing in to an existing account works too.
7. **Results (short version):** animated score, pace / filler words / long pauses, one strength and
   the top two things to work on.
8. **Personalization:** upcoming speaking moment, what to work on first (options come from the
   analysis' top issues).
9. **Plan loader:** ~12 s "building your plan" with two yes/no questions in a bottom sheet (practice
   out loud now? daily reminders?). The answers are saved; the loader itself is pacing.
10. **Your 4-week plan:** built from goal, focus and time per day; shows the starting score.
11. **Paywall:** what Pro includes, the plans it offers, one upgrade button, "cancel anytime",
    a visible "continue with the free plan", and two FAQs. No countdowns or fake discounts.
    The plans are the paywall's own (picked in the editor: 1–4, one picked when it opens, one
    highlighted), else the /pricing plans (also when none of its own is on sale any more). Several
    plans are radio cards; one is a single card. Each shows Paddle's live, localized terms: the
    price per billing period, a free trial ("3 days free, then $9.99 per week") or a paid intro
    from the plan's Paddle discount ("$1.00 for the first week, then $9.99 per week"). The upgrade
    buys the chosen plan (`planId`); /pricing and Billing work the same with the /pricing plans.
    Someone who already has Pro sees "You're already on SpeakUp Pro" and a dashboard button
    instead of the upgrade button and the free-plan link (the same applies on `/pricing`).
    Both ways out — the free plan and a completed upgrade — lead to the install screen
    (`/install`, see "Installing the app" above) and from there to `/app`; the installed app skips
    that screen.

Funnel answers are copied into the account's onboarding profile when the anonymous session is
claimed after sign-up.

## Recording and feedback

- **Recorder** (`components/exercise-recorder.tsx`, `lib/use-recorder.ts`): asks for the microphone,
  records in the first format the browser supports (WebM/Opus, MP4/AAC on Safari, or Ogg/Opus), enforces the exercise's
  maximum length, plays back before submitting.
- **Upload:** straight from the browser to private storage; then the analysis starts.
- **Progress:** Uploaded → Transcribing → Analyzing. The page long-polls, so each stage and the
  result show up the moment the worker reaches them; a "check again" button appears if it takes
  longer than a minute.
- **Report** (`components/results-report.tsx`) opens on a short summary and keeps the rest one
  tap away, so the first screen reads at a glance on a phone.
- **Summary** (`components/results-summary.tsx`, picked by `summarizeReport` in
  `lib/report-summary.ts`): the overall score 0–100 with the mascot, the first sentence of the
  written summary, the first thing to work on (what, the evidence from the recording, the tip;
  "Nothing major to fix" when there is none), the first strength, and the next step. It only
  picks from the stored feedback, so it never disagrees with the details.
- **See details** (a button with `aria-expanded`; "Hide details" closes it) shows everything the
  analysis produced:
  - the prompt or topic, the full written summary
  - pace in words per minute on a scale, with the 130–160 target band
  - pauses: hesitations, long ones over 1.5 s and, for read-aloud, the share of commas and full
    stops that got a pause
  - energy (`components/voice-timeline.tsx`, slots in `lib/voice-chart.ts`): a verdict (monotone,
    some variety, lively) and two bar charts over time, one bar per slot (1 s, at most 40 slots).
    A bar's row is the level (high / mid / low against the speaker's own median, so a deep voice
    or a quiet microphone isn't "worse") and its colour says good or bad. Pitch is coloured by
    how much it moves (lively / some movement / flat), because a low or high voice isn't a
    problem in itself; volume by its row (stressed / steady / quiet). Each chart has a legend.
    The most monotone stretch is underlined in red and named ("Most monotone at 0:31–0:39").
    The funnel's results step shows the same card. Hidden for noisy recordings and for analyses
    saved before the timeline existed.
  - filler words (count and per minute)
  - reading accuracy for read-aloud exercises (missed, changed, extra words), or unclear words otherwise
  - a score per skill (pace, pauses, filler words, energy, content or accuracy); "Energy" is the
    `voice` skill: pitch and loudness variety, pace changes, and not fading out at sentence ends
  - what went well, up to six things to work on (each with evidence from the recording and a tip),
    and one next step
  - the transcript with filler words highlighted, long pauses marked in place and unclear words underlined
  - **Fix it with a lesson**: every problem found in the recording links to the lesson that
    fixes it (`lessonsFixing` in `learn/personalize.ts`)
- **One button at the bottom** (`ResultsAction`, choice in `primaryAction`): it sticks to the
  bottom of the screen, above the home indicator. It continues what the user was doing when the
  recording came from a lesson, practice mode or challenge (see "After a recording"); otherwise
  it reads "Fix it: <lesson>" for the first lesson that fixes a problem in this recording;
  otherwise "Back to the app". When the button continues a flow, that lesson is linked under the
  summary's next step instead.
- **Failures** get a plain-language message, e.g. "we couldn't hear enough speech" (`NO_SPEECH`).

### Problem detection (lesson suggestions)

`detectProblems(metrics, feedback)` in [`packages/shared/src/problems.ts`](../packages/shared/src/problems.ts)
turns one analysis into concrete problems, each of which a lesson fixes. It is deterministic (no
LLM), so the same recording always suggests the same lessons. Thresholds live in `PROBLEM_THRESHOLDS`.

| Problem               | Detected when                                                         |
| --------------------- | --------------------------------------------------------------------- |
| `fillers`             | ≥ 2 fillers and ≥ 2 per minute                                        |
| `hesitations`         | ≥ 2 hesitation pauses per minute, or ≥ 2 pauses over 1.5 s            |
| `skipped-punctuation` | read-aloud: under 70 % of commas/full stops got an audible pause      |
| `run-on`              | over 12 s of speech without any pause                                 |
| `too-fast`            | over 175 words per minute                                             |
| `monotone`            | reliable voice analysis with flat pitch or flat loudness              |
| `flat-pace`           | reliable voice analysis with almost no change of pace between phrases |
| `trailing-off`        | ≥ 30 % of sentences fade at the end                                   |
| `hedges`              | ≥ 2 hedges ("I think", "kind of", "maybe"…)                           |
| `structure`           | the feedback flags structure as a medium or high issue                |

## The signed-in app

A tab bar fixed to the bottom (`components/app-tab-bar.tsx`, icons with labels) switches between
**Path · Practice · Challenges · Profile**; every `/app` page leaves room for it. The Path tab is
the home screen (`/app`) and stays active on everything reached from it: lessons, the Library, its
course pages and the warm-up.

Two hooks feed the tabs and share one cache: `learn/use-path-data.ts` for the Path (`GET /v1/me`,
`/v1/courses`, `/v1/path`) and `learn/use-learn-data.ts` for the Library, Practice, Challenges and
Profile (`GET /v1/me`, `/v1/courses`, `/v1/attempts`). Profile uses both: its streak and daily goal
are the Path's.

### The Path (`/app`)

The home screen (`app/(product)/app/path-view.tsx`) is one guided route: 8 units, each 5 short
lessons and a big exercise (the units are listed under "Lessons" below). From top to bottom:

- **Top bar**, which stays in view under the site header while the page scrolls: the streak in
  days and today's minutes against the daily goal ("6 / 10 min"). Tapping it opens the daily goal
  on Profile (`/app/profile#daily-goal`).
- **Shortcuts:** the pitch warm-up card and a **Library** link (`/app/library`), where every
  course outside the Path lives.
- **The units,** one under the other. Each has a header (its picture, "Unit n", its name, "x of 6")
  and its six stops winding down the screen. A stop is done (a check; tap to repeat the lesson),
  up next (bigger, labelled "Start", with the mascot beside it), locked (not tappable) or, when it
  is the user's turn but the plan doesn't include the lesson, marked "Pro" and linked to
  `/pricing`. Lessons open in order. A unit's big exercise opens after its five lessons, and the
  next unit opens when that big exercise is passed; closed units are shown greyed, so the whole
  route is visible from the first day.
- **Continue bar**, fixed above the tab bar: "Continue: <lesson>, <n> min" opens the stop that is
  up next. It reads "Unlock Unit n with Pro" when that stop needs Pro, and "Practice a topic"
  (`/app/practice`) once all eight units are passed.

When the screen opens it scrolls to the stop that is up next (a jump, not an animation, under
reduced motion), once per visit. It waits until nothing is being loaded: back from a lesson the
screen first shows the Path it had before, and the scroll goes to the stop that is up next in the
fresh one. A new user, whose next stop is the first lesson of unit 1, stays at the top with
the shortcuts in view. While the data loads it shows a grey outline of the same layout.

**Until the API serves the Path.** The web app deploys ahead of the API and the seed. When
`GET /v1/path` answers 404, or a Path lesson is missing from `GET /v1/courses`, the home screen
shows the Library's content instead (greeting, warm-up, "Continue", picks, courses). A web deploy
that is ahead of the API therefore does change what users see, in two places: the home screen no
longer has the today, streak and level cards it had before the Path, and Profile shows "—" for
the streak and no daily goal. Both come back, as the Path's top bar and Profile's streak and goal,
once the API serves the Path. Any other failure with no Path loaded shows "Couldn't load your
path" with **Try again** (asks again for the requests that failed) and **Open the Library**
(`/app/library`), so a lesson can always be reached. A Path that has loaded stays on screen when a
later refetch fails (window focus or reconnect, e.g. a phone that resumes offline).

**Pitch warm-up.** A "Pitch coming up? — Calm down in 1 minute" card
(`app/(product)/app/warm-up-card.tsx`), in the Path's shortcuts and at the top of the Library,
opens `/app/warm-up`: box breathing (4 rounds of in-hold-out-hold, 4 s each, 64 s in all), then
the mascot, "You're ready. Go get them." and **Done** back to `/app`. **Skip** returns home at any
point. It is free on every plan and records nothing: no streak, XP, daily goal or lesson
completion.

## Practice modes (`/app/practice`)

The Practice tab is a grid of mode cards (`app/(product)/app/practice/mode-grid.tsx`): one-minute
topic, question storm, convince me, tongue twister. Tapping a card starts the mode right away
(`/app/practice/<mode>`): the API picks a random topic the user hasn't answered yet
(`GET /v1/practice/:mode/next`), "Another one" passes on it, and the recorder sends the topic
with the attempt. Topics only come back after the whole bank is done; the counter shows how many
are done. One exercise per mode (`mode-*`); the topic banks are `MODE_TOPICS` in
`@speakup/shared` (static now; to be generated by an LLM later).

## After a recording

Every recorder goes straight to `/results/<id>` (the analysis progress, then the report). Where
the user came from rides along as `?next=` (in-app paths only, checked by `safeNextPath`), so the
results page's bottom button is **Next topic** (practice), **Continue lesson** (back to the
following lesson step via `?step=`) or **Continue** (challenges).

**A drill inside a Path lesson** opens on a short result instead of the report, because a lesson
is several short recordings in a row. `drillResultFor` in
[`apps/web/learn/drill-result.ts`](../apps/web/learn/drill-result.ts) finds the Path lesson the
exercise belongs to and judges the take against that lesson's one target (`evaluateDrillTarget`
in `@speakup/shared`); `components/drill-result.tsx` shows it on one phone screen:

- the metric, the measured value and the target ("Pace", "148 words/min", "target 130 to 160").
  Fillers and hesitations must stay under 2 a minute (the rate at which the report flags them),
  so their target reads "target fewer than 2 a minute" and a take at exactly 2 is "Not yet";
- **Target met** or **Not yet**, in words and with an icon and the mascot, not by colour alone;
- one sentence: what happened, or what to change on the next take. A take that misses the
  fillers or hesitations target with a single one (one "um" in 30 seconds is 2.0 a minute) is
  still "Not yet", but reads "One filler in a short take…" instead of "Too many fillers";
- **Retry** (the lesson step the exercise is on) and **Next** (the following step) in the bottom
  bar, in place of the report's single button. Next is the filled button when the target is met,
  Retry when it is not. Opened without `?next=`, Retry starts the lesson and Next goes to the Path;
- **See full report**, which opens the report described above underneath.

**A unit's big exercise** opens on its verdict. `bigExerciseResultFor` in
[`apps/web/components/big-exercise-result.tsx`](../apps/web/components/big-exercise-result.tsx)
recognises the exercise from the Path catalog (`bigExerciseBySlug`) and applies the same pass rule
as the API (`evaluateBigExercise` in `@speakup/shared`: the mean of the unit's skill scores
against the unit's bar, or the overall score when none of those skills was measured):

- **Passed**: the `UnitComplete` picture, "Unit n complete", the score against the bar in one
  line ("You scored 75. You needed 60.") and one button, **Continue to Unit n+1** (**Back to the
  path** after unit 8), which goes to `/app`. When the user's plan does not include the next unit
  (its first lesson is `locked` in `GET /v1/courses`; a Free user after unit 1), the pass is
  celebrated the same way, but the line under the score reads "Unit n+1 is part of SpeakUp Pro."
  and the bottom bar holds **See Pro plans** (filled, `/pricing`) and **Back to the path**. The
  verdict waits for the course list in this case, so it never promises a unit and takes it back.
  If the course list fails to load, the plan is unknown: the screen keeps "Unit n complete" and
  the score line, says nothing about the next unit, and its one button is **Back to the path**.
- **Not passed**: the `TryAgain` picture with the thinking mascot, "Not yet", the score against
  the bar ("You scored 55. You need 60 to pass."), and a "Work on this first" card: the weakest of
  the unit's skills with its score ("Pauses: 40 out of 100") and, when the report has an issue
  about that skill, its evidence and tip (a content miss also takes the report's note on
  structure; with no skill scores at all it is the report's first issue). The bottom bar holds
  **Try again** (filled; the big lesson's exercise step, or the start of the big lesson when the
  page was opened without `?next=`) and **Back to the path**.
- **See details** opens the report described above underneath, in both cases.

The verdict is always said in words; the pictures and colours only support it.

With a short result or a big-exercise verdict on top, the report opened underneath gives up the
page's `h1` ("Your result" becomes an `h2`), so the page keeps a single `h1`. It also opens in
full (`expanded` on `ResultsReport`): the summary and all the details at once, without the
report's own "See details" button, so the metrics and the transcript are one tap away, not two.

The full report is shown as before when the exercise is neither a Path drill nor a big exercise
(Library lessons, practice, challenges) or when the take didn't measure the lesson's metric (for
example a voice score on a noisy recording).

Once an attempt has its outcome, the results page reloads the Path (`GET /v1/path`) and the
attempt history in the background, so the home tab already shows the finished lesson, the passed
unit, today's minutes and the streak when the user gets back to it.

## Challenges (`/app/challenges`)

- **7-day story challenge** (`challenge-your-story`): tell your self-written story once a day;
  seven day tiles show progress and each day's best score (`storyChallenge` in `learn/progress.ts`).
  After day 7: use it in a real conversation.
- **Speak like a legend** (`legend-*`, catalog `LEGENDS` in `learn/practice.ts`): watch the opening
  of a famous talk (Steve Jobs at Stanford, Simon Sinek, Kevin Hale of Y Combinator, Brené Brown),
  embedded from the official upload (`youtube-nocookie.com`), then repeat it in their style. We host
  no copies or transcripts (copyright). Planned: compare side by side, share the score.
- **Contests**: placeholder ("coming soon").

## Lessons

Content lives in `packages/db/src`: the Library courses in
[`seed-data.ts`](../packages/db/src/seed-data.ts), the Path's own lessons in
[`path/unit-1.ts` … `unit-8.ts`](../packages/db/src/path) (`pnpm db:seed` writes both).
Every lesson has the same shape — **Why it matters → Example → Try this** (three `##` sections of
the markdown body) — and 2–3 recorded exercises.

**The Path** is 8 units. Which lessons a unit holds, in what order, and what its big exercise
must reach is the `PATH_UNITS` catalog in
[`packages/shared/src/path/catalog.ts`](../packages/shared/src/path/catalog.ts). A unit's five
lessons always run new skill → drill → new skill → mix → real scene, 3 to 5 minutes each. Ten of
the 40 lessons are Library lessons used in place (marked \* below); the other 30 and the 8 big
lessons are seeded as courses `path-unit-1` … `path-unit-8`, which the Library doesn't list.

| Unit                     | Lessons                                                                                                                        | Big exercise                                        | Passes when                      |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------- | -------------------------------- |
| 1 Your baseline          | Breathe low · Warm up your voice\* · Find your pace\* · Steady start · The first hello                                         | Introduce yourself (speak, 75 s)                    | pace and pauses average ≥ 60     |
| 2 Fillers into pauses    | Silence beats “um”\* · Catch your fillers · Start clean · Think, then speak · Answer on the spot                               | One minute, clean (speak, 75 s)                     | fillers ≥ 80                     |
| 3 Pauses and punctuation | The power of the pause\* · Comma, full stop · Pause before the point · Pause and breathe · Read the announcement               | Pause at every mark (read, 90 s)                    | pauses ≥ 70                      |
| 4 Pace                   | Slow down, speed up\* · The slow lane · Speed through detail · Three gears · One minute left                                   | A story, slow where it matters (speak, 90 s)        | pace and voice average ≥ 65      |
| 5 Voice variety          | Hit the key word\* · The pitch ladder · Finish strong\* · Loud and soft · A voicemail that gets a call back                    | Read for a child (read, 120 s)                      | voice ≥ 60                       |
| 6 Structure              | Say the point first · Point, reason, example · One idea, three points\* · Signpost your answer · Answer the boss in 30 seconds | Three questions, three clear answers (speak, 120 s) | content ≥ 70                     |
| 7 Storytelling           | Build your story\* · Open in the scene · The turn · Tell it with your voice · A story at dinner                                | Your 90-second story (speak, 90 s)                  | content and voice average ≥ 65   |
| 8 Words                  | Say it like you mean it\* · The exact word · Cut the cushion · Short and certain · Explain it to a newcomer                    | Explain your job (speak, 90 s)                      | content and fillers average ≥ 70 |

**The big exercise** is a unit's sixth lesson: "Your challenge" and "What passes", then one longer
recording. It passes when the average of the unit's skill scores (the subscores of the report)
reaches the unit's bar; when none of those skills could be measured (voice on a noisy recording,
say), the overall score is used instead (`evaluateBigExercise` in `@speakup/shared`). Any passing
take counts and is never taken back by a later, weaker one. Passing opens the next unit.

**The Library** (`/app/library`) holds the courses below. The first lesson of each is free.

| Course                         | Lessons                                                                                                                                                              |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Speaking basics (everyone)     | Warm up your voice · Find your pace · The power of the pause · Silence beats “um” · Hit the key word · Slow down, speed up · Finish strong · Say it like you mean it |
| Be interesting in conversation | Build your story · Listen, then make a bold guess · Keep the conversation going                                                                                      |
| Pitch preparation              | The problem in one sentence · The 30-second pitch · Convince me it matters                                                                                           |
| Presentation preparation       | Demand attention · One idea, three points · End with a call to action                                                                                                |
| Job interviews                 | “Tell me about yourself” · “Why should we hire you?”                                                                                                                 |
| Meetings and updates           | The 30-second update · Propose an idea                                                                                                                               |

**Lesson flow** (`app/(product)/app/lessons/[slug]/lesson-view.tsx`): one card at a time with a
progress bar — Why it matters → Example (butter card) → Try this (sage card) → each exercise
(the recording opens its results; "Continue lesson" comes back to the next step) → "Lesson
complete" with the mascot. _Build your story_ adds a writing step: the user writes their own story (saved on the
device, never generated).

The steps can be walked through without recording, so for a lesson on the Path the last step
agrees with the Path before it celebrates (`lessonDoneVerdict` in
[`apps/web/learn/lesson-done.ts`](../apps/web/learn/lesson-done.ts), on a fresh `GET /v1/path`):

- every exercise has a completed recording (and, for a unit's big lesson, the exercise is passed):
  "Lesson complete!";
- exercises are missing: "n exercises left", with "Not recorded yet, or still being analyzed" (a
  recording counts once its analysis is done, and the Path can't tell the two apart), **Record
  exercise n** (the first missing one's step), **Check again** (asks the Path again, for a
  recording that was still analyzing) and **Back to the path**;
- a big exercise that is recorded but not passed: "Not passed yet", the best score against the bar,
  **Try again** (its step) and **Back to the path**.

`lesson_completed` is sent only in the first case, once per visit to the step. The step shows
"Checking your progress…" only until the first answer of the visit: the refetches the app makes
later (window focus, reconnect) update the step without hiding it, and one that fails leaves the
step as the last answer had it. A Library lesson, and a Path lesson whose Path never answered (a
404, or the first request failed), shows "Lesson complete!" as soon as the last step is reached.

Where a lesson's links lead is decided in one place, `lessonNav` (`apps/web/learn/lesson-nav.ts`):

| Lesson                                                                      | Line above the title | Close (44 px, next to the progress bar) | Button on "Lesson complete" | Back link when it can't open (locked, not found) |
| --------------------------------------------------------------------------- | -------------------- | --------------------------------------- | --------------------------- | ------------------------------------------------ |
| On the Path (in `PATH_UNITS` of `@speakup/shared`, a unit's big lesson too) | "Unit n · name"      | `/app`                                  | "Back to the path" → `/app` | "Back to the path" → `/app`                      |
| Any other lesson                                                            | the course title     | its course page                         | "Next lesson" → its course  | "Back to the Library" → `/app/library`           |

A Library lesson that the Path reuses counts as a Path lesson wherever it was opened from. Course
pages link back to the Library, and so do the in-app confidence lessons (the link above them and
the button on their "Done!" card). The Path's unit courses (`path-unit-n`) are left out of the
Library's course list and have no course page (`libraryCourses` in the same file).

**Confidence before you speak** — three lessons that run fully in the app, because a microphone
can't measure them (finishing one is remembered on the device):

- _Square breathing_: 4 rounds of in-hold-out-hold, 4 s each, a dot travelling around a square.
  The same component (`components/box-breathing.tsx`) runs the pitch warm-up at `/app/warm-up`.
- _The "Yes!" button_: press, say a power phrase out loud, three times.
- _Look as confident as you are_: posture, eye contact, gestures, energy dial (tips; the mobile
  app will coach these with the camera).

**Practice exercises** (standalone, every plan): the four mode exercises (`mode-*`, see Practice
modes), the 7-day story challenge (`challenge-your-story`) and the legends (`legend-*`). Older
`drill-*` exercises and public-domain legends stay in existing databases (attempts reference them)
but are no longer shown.

Locked lessons are listed (so users see what Pro adds) but can't be opened or practiced. The
baseline "speaking check" and the practice exercises are outside the courses and open to everyone.

## Personalization and progress

**On the Path** progress comes from the server: `GET /v1/path`
([`api.md`](./api.md#path-progress)) works it out on every read from the user's completed
recordings, with no progress tables, and the app turns it into the screen with `buildPathView`
(`@speakup/shared`).

- **Lesson done** = every exercise of the lesson has a completed recording, however old. The API
  sends every completed exercise, so this never depends on how much history the app has loaded.
- **Unit passed** = one take of its big exercise reached the bar (see "Lessons").
- **Minutes:** each completed recording earns its length rounded up to a whole minute, plus one
  minute for preparing and reading the feedback (45 s → 2 min).
- **Daily goal:** 5, 10 or 15 minutes, saved on the account (`PUT /v1/path/daily-goal`). Until the
  user picks one it is 10 on Pro and 5 on Free, because Free allows 3 analyses a day (about 6
  minutes). It is picked on Profile, in the "Daily goal" card: three buttons, the current one
  marked with a check. The choice shows at once and is taken back with a message if the save
  fails; the server's answer then updates the streak and today's progress everywhere. Free users
  also read there that 3 analyses a day is about 6 minutes. The card is hidden until the API
  serves the Path.
- **Streak:** consecutive days at or over the daily goal, counted in the calendar days of the
  browser's time zone (sent as `?tz=`). A day that hasn't reached the goal yet doesn't break a
  streak that reached yesterday. It is the only streak in the app: the Path's top bar and the
  Profile's streak tile show the same number (the tile shows "—" until the API serves the Path).
- **Order** (lessons in turn, a unit after the previous big exercise) is kept by the Path screen
  only: a lesson opened by its URL still works if the plan includes it. The API enforces the plan.

**In the Library and on Profile** everything else is computed in the app from the attempt history
(`GET /v1/attempts`, the latest 100) and the onboarding answers; code in
[`apps/web/learn/`](../apps/web/learn), metadata (course look, which lesson fixes which problem)
in `learn/catalog.ts`.

- **Course order:** the course for the funnel goal leads (pitching → Pitch preparation,
  conversations → Be interesting, …), then Speaking basics, then the rest.
- **Suggested lessons:** up to three. The problems found in the last 5 analyzed recordings, most
  frequent first, each mapped to the first unfinished lesson that fixes it. Before any analysis,
  the symptoms the user reported in the funnel are used instead ("I talk too fast" → Find your pace).
- **Lesson done** = every exercise of the lesson has a completed recording.
- **XP** (Profile): 10 per completed recording plus score ÷ 10; a level every 100 XP.
- The Library shows no streak and no daily goal; both belong to the Path (above).

## Plans and limits

|                    | Free                          | Pro                                                                   |
| ------------------ | ----------------------------- | --------------------------------------------------------------------- |
| Speaking check     | ✓                             | ✓                                                                     |
| The Path           | Unit 1, with its big exercise | all 8 units                                                           |
| Library lessons    | 1st of each course            | all                                                                   |
| Default daily goal | 5 min                         | 10 min                                                                |
| Analyses per day   | 3                             | 50                                                                    |
| Price              | $0                            | monthly subscription, price set in Paddle (localized, taxes included) |

- Quotas reset at **00:00 UTC**. Recordings that fail on our side don't count; `NO_SPEECH` does (so
  silent recordings can't burn speech-to-text budget).
- Upgrading: Paddle's overlay checkout. The account becomes Pro when Paddle confirms the payment
  (usually within seconds; the button shows "Activating…" meanwhile).
- Managing: change card, see invoices or cancel in Paddle's customer portal (Billing → Manage
  subscription). After cancelling, Pro stays until the end of the paid period.

## Privacy

- Recordings are private and used only for the analysis.
- Funnel recordings from visitors who never create an account are deleted after 7 days.
- Uploads that were never submitted are deleted after a day.
- IP addresses are stored only as salted hashes (for abuse limits).
- Usage analytics (Amplitude): pages opened, funnel answers and key actions, tied to a random device
  id and, after sign-up, the account id. Never emails, recordings or transcripts
  ([`analytics.md`](./analytics.md)).

## Admin sign-in (admin app, `/login`)

An email and a password, no Clerk account. The email must be on the API's `ADMIN_EMAILS` list and
the password is the one shared admin password (security rules: SPEC §9,
[ADR 0011](./adr/0011-admin-login-without-clerk.md)).

- A wrong email and a wrong password get the same message: "That email and password don't match.
  Check both and try again."
- After 10 tries from one connection, 5 tries for one email from one connection, 30 tries for
  one email from anywhere, or 200 tries in all within 15 minutes: "Too many sign-in attempts. Please try again later." A correct password doesn't
  reset the count.
- A session lasts 24 hours from sign-in, then the next page or call asks to sign in again. Any
  `401` from the API (expired session, email taken off the list, password changed) does the
  same.
- **Sign out** (top right of the funnels list and the plans page, also on the funnels list's
  "This page is for admins" screen) ends the session on this browser only.

## Plans (admin app, `/plans`)

Admins only (linked from the funnels list: "Plans: what the paywalls sell"; **All funnels** goes
back). The plan catalog (SPEC §8): the subscriptions /pricing, Billing and funnel paywalls sell.
Each plan card shows its schedule as it was when the plan was saved ("Every week · 3 days free"),
**Price now** (Stripe's price and terms, through the API's public `/v1/billing/plans`; "Not on
sale" once archived), the price id, the coupon and badge if any, and where it's sold ("On
/pricing · #1", "Paywalls only", "Archived").

- **Add plan**: a name, a price id, optionally a Stripe coupon id for a paid intro and a badge
  ("Best value"), "Show on /pricing and in the app" and its order. The API checks the price (it
  must exist, be active and recurring) and the coupon, and shows the refusal otherwise. One plan
  per price.
- **Edit** changes everything but the price: subscribers keep the price they bought, so a new price
  is a new plan.
- **Archive** stops selling a plan (refused, naming the funnels, while a funnel's draft or published
  paywall offers it); **Sell again** undoes it. Plans are never deleted: their subscribers stay Pro.
- With no plan shown on /pricing (or before the catalog's migration has run), /pricing sells the
  original monthly price (`PADDLE_PRICE_ID_PRO_MONTHLY`).

## Funnel admin (admin app, `/funnels`)

The admin app's home, for the owner and growth partners, not users: there's no link to it in the
product. Visitors without an admin session go to the admin sign-in first (above); old links to
the web app's `/admin/funnels…` land here (a 308 to the same path without `/admin`). The page
starts with the admin header ("SpeakUp admin" and **Sign out**). Each funnel is a card with its name, Live/Draft, version, last
change, its `/f/<slug>` link (live funnels only: drafts 404 for visitors) and, for the last 30
days, sessions started and how many signed up.

- **Take live / Take offline** switches the status. `main` is always live (it's the default funnel).
  Going live needs published screens that include a sign-up screen: a funnel that was never
  published, whose published screens have no sign-up, or whose stored definition is invalid can't
  go live.
- **New funnel** (link and name) creates an empty draft at version 1 and opens it in the editor
  to add screens. **Duplicate** is a full copy of the funnel's published screens (unpublished
  changes aren't copied; a funnel that was never published copies as empty).
- **Edit screens** opens the editor. Cards say "Has unpublished changes" when a draft is saved.
- **Who's editing.** A card whose funnel is open in the editor says so under its name, with a
  pencil icon: "Tim is editing", "Tim and Ana are editing", "Tim and 2 others are editing".
  "You" means another of your own tabs: "You're editing this in another tab", "Tim and you are
  editing", "Tim, Ana and you are editing", "Tim, 2 others and you are editing". The list asks
  every 15 s; if that fails (or the API is older), the cards just show no line. The tab you're on
  never shows you: going back to the list refreshes it once the editor's leave has landed. With
  the same funnel open in two of your tabs, closing one can hide you for up to 30 s, until the
  other tab's next heartbeat. It's a heads-up, not a lock: if two admins save, the second is still
  refused with "changed somewhere else".
- **Try it** opens a test run (below).
- **Library** (a tab next to **Funnels**) is the screen library (brief §3.6a): every screen of
  every funnel's current graph (its saved draft, else what visitors see; unions aren't screens) as
  a grid of small phones (block screens in their own funnel's theme, template screens as
  placeholders), two side by side at 375 px, rendered only once scrolled to. Search finds a screen
  by its label (its name, else its heading: a block screen's first heading) or its funnel; a
  template filter (block screens included) and a **Starred** filter narrow it; starred screens come first, then by name. Each card links to the funnel the
  screen is in ("In Spring sale") and has a star button: stars are the team's, shared by every
  admin, and a star shows at once and is undone if the API refuses it. There's no separate "save
  to library": every screen is in it, and it's added to a funnel from the editor, as a copy.
  Before the stars migration has run, nothing is starred and starring says it couldn't. Saving a
  draft unstars the screens it no longer has.

### Funnel editor (admin app, `/funnels/<slug>`)

A funnel is a graph of screens (definition v2, SPEC §15.3). New screens are **block screens**
(`template: "blocks"`, [`funnel-blocks.md`](./funnel-blocks.md)): a list of blocks in the
funnel's theme. Older funnels also hold **template screens**, whose look is code in the web app
(questions, statements, the mini-lesson, the recording, sign-up, results, the plan loader, plan,
paywall); their content, their questions and where each answer leads are data the editor edits.
A funnel stored as a v1 list (from before graphs) opens as the chain it plays as and is saved as
a graph.

The admin app doesn't carry the web app's templates, so it draws screens in two ways: a block
screen with the funnel renderer (`BlockScreen`, as visitors see it, in the funnel's theme, else
the default theme; uploaded media load through the admin app's `/api/assets/:id`, which needs the
admin session and sends the browser on to the API), and a template screen as a **placeholder**
(`TemplatePlaceholder`): its template's name, its heading (the variation's, on a variation's tab)
and its options' labels.

- **Layout.** From 1024 px the editor is the whole window and the page
  doesn't scroll: the **board** (the canvas) and the **preview** on the right. There is no header
  bar. Floating over the board's top-left corner, in small text: **All funnels**, the funnel's
  name, its address, status and the version visitors see; next to it small `btn btn-sm` actions:
  **Save** (while there are unsaved changes; "Save draft" to screen readers) or **Publish**
  ("Publish to visitors", once the saved draft differs), **Try it**, **Versions**, **Insights**,
  **JSON**, **Add screen**, and **Undo unsaved changes** / **Discard changes**. The status line,
  the discard question, errors, the Insights bar and a folded **Missing screens** note sit under
  them. The problems list, **Add union**, **Add router** and **Add A/B split** float top right; zoom (with fit) is bottom left, the wire legend bottom centre,
  the minimap bottom right. There is no side panel: screens are edited in a pop-up. Who else has
  the funnel open is shown on the funnel list (the editor sends the heartbeat, below).
- **Canvas.** The funnel as a graph (`FunnelCanvas`, below): each screen drawn as a small phone
  (a block screen as visitors see it, a template screen as its placeholder), a wire handle per option and per Continue, drag (or Enter on two
  handles) to connect, Delete to remove, groups, and the problems marked in red with an **N
  problems** list.
- **Selecting and editing.** A click (or Enter) selects a screen and previews it. A click or Enter
  on the screen that's already selected, or a double-click, opens it in a big pop-up
  (`ScreenDialog`, the shared `Dialog` at 64rem): its content (`ScreenInspector`), **Question and
  routing** (`QuestionSettings`, with **Saves to** and its mapping; not on a block screen, whose
  questions and routing are in its blocks), and beside them the screen as the preview draws it. Each option keeps its up and down arrows and says where it's wired ("→
  Recording", "→ Plan · Default variation", "→ Plan (Continue)" when every answer goes on the same
  way, or "not connected"). A screen with variations gets a tab per variation (the default
  marked "· Default"); the default's tab edits the screen itself, any other tab only the copy and
  look slots that variation changes (each showing the default's copy until it's changed), and the
  pop-up's preview shows the tab's variation. **Add variation** (a copy of the screen's copy; the
  first one also adds the default), **Make default** (its copy becomes the screen's own, which the default tab edits; the old
  default keeps its look) and **Remove variation** edit the stack. On a block screen a
  variation's tab says what it changes ("This variation changes nothing yet: it shows the screen
  as it is." or "This variation changes 2 blocks and the background.") with its problems and
  **Edit as JSON**: block variations are edited in the JSON until the block inspector (SPEC §12).
  A new block variation that changes nothing yet saves in a draft, but publishing refuses it.
  There is no rule builder: wires and unions on the board decide which variation a visitor sees
  (variations saved with rules by phase 3 keep them and still play). Edits apply as you type;
  **Done** (or Escape) closes it and focus goes back to the board.
- **Routers and A/B splits.** **Add router** and **Add A/B split** add one after the selected node
  (wired from its first open exit, like a new screen) and open it. Each is a card on the board with
  a handle per exit. A router's pop-up (`RoutingDialog`) lists its rules in order (up to 8): a
  name for the board (optional; without one the board shows the rule in words, "Goal is
  Pitching") and conditions on the app fields, all or any of which must hold (the answer, a test:
  is, is not, is one of, includes, answered, not answered, and the value or values); rules nested
  deeper are kept and edited as JSON. Everyone else leaves through **Else**. A split's pop-up lists
  its 2–4 branches, each a name and a share of visitors; a change applies only once the shares add
  up to 100% (the total turns red until then), **Add branch** starts a new one at 0% and **Split
  evenly** shares out 100. Every exit of a router or split must be wired before publishing. The
  preview of a router or split shows the screen its first wired exit leads to.
- **Insights.** The **Insights** toggle draws the funnel's numbers on the board for the last 7, 30
  or 90 days (`GET /v1/admin/funnels/:slug/insights`, fetched only while it's on): each screen,
  router and split shows its visitors and drop-off (the share that went no further; none at an
  end), each wire its visitors and their share of the node it leaves, and each split a table of
  its branches' visitors, sign-ups and purchases with their rates. A bar under the actions holds
  the range and the visitor count. Visitors who never signed up are counted in every range, even
  after their session is deleted. There's no revenue yet.
- **Add screen** opens the **screen library** on the left of the board (`LibraryPanel`, brief
  §3.6a; the button shows it's open, and closing the panel puts focus back on it). It has a search
  bar and two tabs: **New**, with one entry, **Blank block screen** ("A heading and a Continue
  button, to build on.", drawn in this funnel's theme); and **Screens**, every screen of every
  funnel (from `GET /v1/admin/screens`, fetched when the tab opens), starred first, then by label,
  each with its template and funnel, a **Starred** filter and a star button (stars are the team's,
  shared by every admin). Template screens are no longer started blank, but any funnel's can still
  be copied from **Screens**. Every entry is drawn small as the board draws it (a block screen in
  its own funnel's theme) and rendered only once scrolled to. **Click** an entry to add it after the selected screen
  (see `insertAfter` below), or **drag** it onto the board to drop it there, not connected. The
  panel stays open for the next one. A library screen is added as a **copy** (`copyScreen`): the
  same content, variations and name, with question keys this funnel doesn't ask yet (where the
  answer is saved stays), so editing it changes nothing in the funnel it came from. A `{{q:key}}`
  placeholder in the copied copy still names the old key (SPEC §12).
- A **paywall**'s pop-up has **Plans**: the catalog's plans on sale as checkboxes (at most 4), the
  offered ones in order (move up, down, remove), and which is **picked when it opens** and which
  is **highlighted**. None picked sells the /pricing plans. An offered plan that was archived is
  flagged: publishing (and rolling back to a version) is refused while a paywall offers a plan
  that isn't on sale.
- A screen's **name** (its pop-up's "Name in the library") is how the board and the library call
  it; left empty, it's called by its heading (a block screen's first heading, without its bold
  and accent marks). Names are an editor label: visitors never see them.
- **JSON** opens a pop-up with the draft being edited (unsaved changes included) as JSON, in a
  monospace text box. **Apply** checks it as Save does (`parseDraftJson`: it must parse, then
  pass the shared draft schema, `FunnelDraftDefinitionV2Schema`); if it passes it replaces the
  editor's working definition, unsaved, like any other edit (Save, then Publish, as usual).
  Otherwise nothing changes and the errors are listed under the box, each with its path
  ("nodes.time.content.heading: Can't be empty", or "This isn't valid JSON: …"). **Cancel** (or
  Escape) discards the text.
- **Versions** opens a pop-up listing every published version, newest first: its number, when it was published,
  how many screens it has, and **Current** on the one visitors get. Each older one has **Roll
  back**, which asks "Publish version N again?" ("Visitors will see version N’s screens, published
  as a new version. Your saved draft is kept.") with **Publish version N** and **Cancel**. Rolling
  back publishes that version's graph as a new version (history is never rewritten), sent with
  the funnel's `updatedAt` as loaded; the editor then shows what visitors now see and says
  "Rolled back. Visitors now see version N." The API's refusal is shown as it says it ("Version 2
  has no sign-up screen.", "changed somewhere else"). With unsaved changes Roll back is off ("Save
  or undo your changes to roll back."), since rolling back reloads the editor.
- **Empty funnels.** A new funnel starts with no screens: the canvas says "No screens yet." and the
  preview "Add a screen to preview it here." A funnel can be saved empty.
- **Missing screens** are listed above the canvas as a note that never blocks Save: a sign-up
  screen ("needed to publish") and a paywall ("suggested"), or, when the funnel has one, that some
  paths miss it (the canvas's problems list names those paths).
- **Save draft** stores the graph as a v2 draft, sent with the funnel's `updatedAt` as loaded.
  It's always offered while there are unsaved changes, and a half-built funnel saves: no sign-up
  or paywall yet, a screen nothing leads to yet, an exit not connected yet, even a loop or an order
  rule broken on some path (those are "Fix to publish"). Only a draft whose structure is broken
  ("Fix to save": a field the schema refuses, a question key asked twice, no start) isn't sent:
  "Can't save yet: fix the problems marked “Fix to save” on the board first." The inspector
  never commits such a field, so in practice that's rare. Visitors keep seeing the published
  version until **Publish to visitors**, which bumps the version. Publish checks the saved draft
  first. Without a sign-up screen a pop-up says "You forgot to add a sign-up screen. You can't
  publish without it."; with one that some paths miss, "A path misses the sign-up screen" (both
  with **Got it**; the API refuses it too). Without a paywall it asks "There's no paywall. Add
  one?" (or "Some paths have no paywall. Add one?"): **Add paywall** (focused first) selects the
  funnel's paywall if it has one, else adds one at the end of the first path without it (or where
  the funnel first stops), unsaved, selects it and says "Save, then publish." (it never publishes
  by itself); **Publish anyway** publishes, and those paths end at `/install?from=funnel`, then
  the app, on the free plan. A funnel with block screens is then asked once more: "Block funnels
  don't play at /f yet.", saying "/f/<slug> will show a 404 until block funnels are served." with
  the funnel's real slug, or, for `main`, "/f/main keeps showing the bundled funnel until block
  funnels are served." (publishing keeps the version
  ready for the block funnel app), with **Cancel** (focused first)
  and **Publish anyway**. An email gate (a template one, or a block screen with a required email input)
  counts as the sign-up screen: the account is made after payment. **Discard changes** (asks first) drops the draft; **Undo unsaved
  changes** resets what isn't saved yet. Leaving with unsaved changes (closing the tab, "All
  funnels" or Try it) asks first. If another admin saved meanwhile, Save, Publish and Discard are
  refused with "This funnel was changed somewhere else. Reload to see the latest version." A saved
  draft that no longer passes newer checks is flagged and can be discarded or replaced.
- **Who has it open.** The editor tells other admins you have the funnel open: a heartbeat when
  it loads, every 30 s and when the tab is shown again, and a leave when you go back to the list or
  close the tab (a keepalive request on `pagehide`; a lost one expires after 75 s). Going back
  waits for a heartbeat still in flight before the leave, so a late heartbeat can't list you
  again. Saving doesn't count as leaving. Nothing is sent below 1024 px, where the editor isn't
  shown, or when the funnel didn't load, and a failed heartbeat never shows anything here. A `403`
  stops the heartbeat; a `404` (an API not yet deployed with presence) doesn't, so it starts
  working once the API catches up.
- **Preview** (hidden and shown again with the arrow tab on its left edge, which stays at the
  board's right edge while it's hidden; the choice is remembered in this browser,
  `preview-shown.ts`, and the server render always shows it so hydration agrees) shows the
  selected screen (else the first) of the graph being edited, unsaved changes included (a block
  screen as visitors see it with no answers yet, full width, in the variation a visitor with no
  answers gets on the shortest path from the start; a template screen as its placeholder, in the
  funnel's column), in a phone frame or a desktop browser frame (the **Phone / Desktop** switch
  in its header). The phone is laid
  out at a 390 × 844 viewport and scaled down as a whole to fit the panel. The desktop frame is a
  1280 px wide laptop browser window, as tall as the panel allows, scaled down as a whole (browser
  bar included) to the panel's width, so dragging the panel wider makes it bigger, up to real
  size. Either scrolls like the real screen. Drag the splitter left of the preview to resize it
  (or focus the splitter and use the arrow keys: Left widens, Right narrows, Shift for bigger
  steps, Home / End for the limits). The width stays between 320 px and what leaves the canvas 560
  px of the row, measured as the page resizes (scrollbar and page padding
  excluded); where there isn't room for both, the preview keeps 320 px and the canvas gets
  narrower, even mid-drag. The width is remembered in this browser once a drag ends or a key is
  pressed; where the browser won't store it, it still holds until the page is left. The device
  choice is shared with the test run. The preview is a picture (`inert`): nothing in it can be
  tapped or focused, personalized wording shows its no-answers fallback, and it calls nothing,
  tracks nothing and saves nothing.
- **Below 1024 px** the editor isn't shown: a "The funnel editor works on a computer" screen
  (with the mascot) links back to the funnel list. The funnel list and the test run work on phones.

#### Editor parts

The editor is built from controlled components in `apps/admin/app/funnels/[slug]/graph/`; the
pictures of screens it shares with the test run are in `apps/admin/app/funnels/_preview/`.
Each takes the funnel's v2 definition and the selected screen, and reports every edit as a new
definition through the graph model (`model.ts`); the page (`funnel-editor.tsx`) holds both.

The model also edits variations and unions. `connect` can wire an exit (or a union's exit) to one
variation of a screen; `addVariant` (a copy of the base copy, with a default added first when the
screen had none), `removeVariant` (its wires then lead to the screen itself; removing the default promotes the first one left as `setDefaultVariant` does, its copy moving into the base) and
`setDefaultVariant` edit a stack; `addUnion`, `addUnionInput` and `removeUnionInput` (two to six
inputs; `canAddUnionInput` refuses an option asked on or after the union's target) edit unions.
Removing a screen or an option drops the union inputs on it, and a union left with fewer than two.
`toFlow` gives each variation its own target handle (`variant:<id>`) and each choice option a
handle (`option:<id>`), and draws each union as a `union` node whose inputs are condition wires
from those option handles (`data.condition`, drawn dashed), apart from the navigation wires.

- **`FunnelCanvas`**: the funnel as a graph (React Flow). Each screen is drawn as a small phone
  (`ScreenThumb`, 176 px wide), as the preview draws it (a block screen in the funnel's theme, a
  template screen as its placeholder), with the default variation's copy, so screens are
  recognised by sight. The phone is a picture: `inert` and hidden from screen readers, and it's
  memoised on the screen, so an edit redraws only the screen it changed. A caption above it names the template, with **Start** on the first
  screen and "→ Goal" for each app field its answers fill. Each option has its own
  wire handle on the phone's right, beside the option as drawn, and so does Continue (the
  handles are placed by measuring the drawn screen; what's scrolled out of the phone sits at its
  bottom). Exits that aren't on the screen (a multiple choice's rules, "Else") are listed under
  the phone with their own handles. The paywall has none. Drag from a handle to a screen to
  connect it, or press Enter on the handle and then on the screen's; connections that would close
  a loop are refused. Wiring an option of a single choice that doesn't route by answer turns
  routing on (`connectOption`), the other answers keep leading where its Continue did. Delete or
  Backspace removes the selected screen or edge. Pan, zoom and a minimap; screens are moved by
  dragging or with the arrow keys, and the first move saves the layout of a funnel that had none
  (rows 480 px apart, room for a phone, more when a node is taller). A draft whose phones overlap
  (laid out by the old card editor, rows 200 px apart; stacks counted at their collapsed size)
  is laid out again when it opens, without counting as an unsaved change
  (`arrangeIfOverlapping`); **Arrange** in the floating bar lays out the whole board on demand,
  as an unsaved change.
  **Variation stacks.** A screen with variations is drawn as a stack: collapsed, its default on
  top of plain phone shapes, with "N variations", a count badge and **Expand**; wires into any of
  its variations end at the stack. Expanded (**Collapse** folds it back; only this view's, every
  stack starts collapsed), the variations stand in a column, each labelled with its id (the
  default tagged **Default**) and with its own target handle ("Connect to variation “calm”"), so
  a wire can show one variation; the stack's own handle takes wires that let the funnel choose
  (`pickVariant`). The screen's option and Continue handles are on its default. A draft whose
  variations have no default yet (phase 3's rules) gets one that changes nothing when the editor
  opens it (`withDefaultVariants`), without counting as an unsaved change.
  **Unions** are small cards: "Union · all of", the options they combine (each with the screen
  it's on and a handle its condition wire ends at), "Wire another option here", and **Then
  show**, the exit wired to a screen or variation. Condition wires are dashed in amber
  (`chart-warn`), the navigation wires solid; a legend at the bottom says which is which. Wiring
  an option into a union (any of its input handles) adds that option (`canAddUnionInput` refuses
  one asked on or after the union's target); deleting a condition wire removes that input, but a
  union keeps two (its last two wires can't be deleted: "A union needs two inputs: delete the
  union instead"). **Add union** (top right) asks for the first two options and, if wanted, the
  screen or variation to show, then adds and selects the union.
  **Validation** is on the canvas (`validation.ts`, from the shared draft schema,
  `graphRuleIssues` and `missingScreens`, so it's the API's own rules): a screen whose structure
  is broken ("Fix to save": a field the schema refuses, a question key asked twice) or that breaks
  a graph rule ("Fix to publish": can't be reached, an exit that goes nowhere, part of a loop, an
  order rule on some path) has a red outline and "N problems"; so does the last screen of a path
  without a sign-up screen, and that path's edges are red. A path without a paywall is only a
  suggestion: its end screen has a dashed outline and its edges are dashed. Each reason is in the
  screen's or edge's accessible name and in a tip shown on hover, focus or selection, introduced
  by what it stops: "Fix to save", "Fix to publish" or "Suggested". The **N problems** button (top
  left) opens the list of them all, those that block saving first, each missing-screen path
  spelled out ("This path never reaches a sign-up screen: Record the speaking check → What's
  hard? → Interviews"); picking one selects its screen and centres the canvas on it (without
  animation for reduced motion). With nothing to fix it says "No problems".
  **Groups** fold a branch away: select several screens (Control or Command + click or + Enter,
  or Shift + drag a box) and press **Group N screens** (top right). A group is drawn collapsed, as
  one card saying "Conditional: N paths" (the paths from where visitors enter it to where they
  leave it), its screens, and a handle for each way out, named for the screen it leaves
  ("Interviews: Continue"), which can be connected like any exit; nothing connects into a group
  card. **Expand** draws its screens in place, each saying "In a group" with **Collapse**;
  **Ungroup** dissolves it.
  Membership is saved with the funnel (`group` on each screen); whether a group is collapsed isn't,
  and every group starts collapsed. A collapsed group shows its screens' problems, each naming its
  screen, and a screen selected from elsewhere (the problems list) opens its group. A copy of a
  grouped screen isn't in the group. Delete doesn't remove a group card.
- **`ScreenInspector`**: on a block screen, a read-only summary of its blocks (`BlockSummary`:
  each block's type and its copy or what it does) with **Edit as JSON**, which opens the JSON
  pop-up below; a full block inspector comes in phase 3c (SPEC §12). On a template screen, its
  content as form fields, one per slot of its template: heading, subtitle, body, the mascot's mood (or none), an image with its alt text, a
  statement's video (with an optional poster image and alt text), the button label, lists of lines (takeaways, the loader's checklist), timings in
  seconds, and the options (add, rename, move up or down, remove; removing one also drops it from
  the routing rules and the `savesTo` mapping that name it). Screens whose copy is built in say so.
  An image or video slot has **Upload** (a file picker: PNG, JPEG or WebP up to 5 MB, MP4 or WebM
  up to 50 MB, checked before anything is sent; the file goes straight to S3 with a progress bar
  and is measured first, so screens reserve its space) and **Choose from uploaded** (a grid of the
  team's uploads of that kind, newest first); an image can still be a path on this site. Upload
  errors show inline under the slot. Visitors get the video muted, inline and looping, with its
  controls instead of autoplay under reduced motion; the board shows only its poster.
  Each field shows its error under it, in the schema's words ("Can't be empty", "Unknown
  placeholder {{name}}"); only a screen that passes the schema reaches the definition, so the
  preview follows every valid edit and a draft never holds a screen the API would refuse.
- **`QuestionSettings`**: the selected template screen's questions. Each has its **question key**
  (checked: lowercase letters, digits and -, asked once on any path; screens on separate branches
  may share a key if they ask the same kind of answer and save it the same way) and **Saves to**, the app field its
  answer fills (only fields that hold that kind of answer: one, several, or the slider's number),
  with a table of what each option is saved as in that field, or "Not saved". A newly chosen field
  saves the options it already has as values and leaves the rest unsaved until mapped. A single
  choice has **Route by answer**, which gives each option its own exit (not for options from the
  speaking check). A multiple choice is **Pick, then Continue** or **Route by the pick**: rules,
  in order, each naming the options that send the visitor out of its own exit, and Else for the
  rest. Switching either kind of routing on or off keeps the new exits leading where the screen
  led. A loader's yes/no questions are listed with their text and when they're asked (% loaded),
  and can be added or removed.
- **`ScreenDialog`**: the pop-up above. A variation's tab writes only into that variation
  (`variants[i].content`), through the same schema check as every form; a screen whose copy is
  built in can't have variations.
- **`blankBlockScreen` / `blankNode` / `insertAfter`** (`templates-blank.ts`): the blank block
  screen is a "New screen" heading and a Continue button; a blank template screen (now only the
  paywall that **Add paywall** adds) has placeholder copy that already passes its schema and a
  question key no screen of the funnel uses yet. A screen added
  from the library goes one column after the selected screen and is selected: in a chain (the
  screen has one exit, already connected) it goes in between, so the funnel stays connected; else
  the selected screen's first open exit leads to it, if it has one. With nothing selected it's
  added on its own, and it becomes the start of an empty funnel.

### Test run (admin app, `/funnels/<slug>/try`)

**Try it** (on the list and in the editor) plays the funnel inside the admin app, screen by screen,
so an admin can walk every way through it before launch. It uses the saved draft when there is
one (unsaved edits aren't included), otherwise what visitors see, so draft funnels can be tried
too. A funnel with no screens yet shows "This funnel has no screens yet" and **Add screens in the
editor** instead; when only the saved draft is empty, it says "Your saved changes have no screens
yet" and "Visitors still see the published version." A saved draft that's still half-built (it
breaks a graph rule: a screen nothing leads to, an exit not connected, a loop; or a block
variation that changes nothing yet) isn't played: "This draft can’t be tried yet", "Fix the
problems marked in the editor to try this draft." and **Fix it in the editor**.

It plays in the funnel renderer's player (`Player`, [`funnel-blocks.md`](./funnel-blocks.md)),
kept in memory: nothing is sent to the API, tracked or saved, there's no consent banner, and a
reload starts over. Block screens play as visitors get them, custom blocks included. A template
screen is its placeholder (template name, heading, options) with one button per exit ("Continue",
each option of a choice that routes, "Else"…) that leaves through that exit, or "The funnel ends
here." when it has none; nothing is asked or saved there, so the run follows the wires, not the
answers (routers and variations still read the answers given on block screens). So the recording,
sign-up, results and checkout of a template funnel aren't run here: try those on `/f/<slug>` in a
private window once the funnel is live.

There's no banner over the funnel: it's drawn in a phone frame (390 px screen) or a desktop
browser frame (up to 1280 px, with `/f/<slug>` in the address bar). A small dock in the
bottom-right corner holds the **Phone / Desktop** switch, **A/B split branches** (only for a
funnel with splits: a test run draws nothing, so each split takes its first branch unless a branch
is picked here, which starts the run over; Start over keeps the picks), **Start over** (forget
this run's answers), **Back to the editor** and a dot that marks the test run: its tooltip (and
screen-reader text) names the funnel, says when the unpublished changes run, and says nothing in
it is saved or tracked. The dot turns red when the saved changes no longer pass the checks, so
the run uses what visitors see. Switching the frame doesn't restart the run, and the choice is
remembered in this browser and shared with the editor's preview. The phone keeps a real phone's
proportions: the whole phone, bezel included, is scaled down evenly to fit the window and centered
there. The desktop frame fills the window. A long screen scrolls inside the frame's screen, and
each new screen starts at its top. Below 640 px there is no frame and no switch: the funnel fills
the screen as it does for a visitor, and the dock floats above the bottom of the screen, so it
stays clear of a pinned Continue button; longer screens scroll under it at the right edge.

A test run creates no session, so it never counts in a funnel's numbers.

## Not built yet

The list of what isn't built yet (contests, AI-generated topics, a full history page, the
mobile app…) is kept in one place: `SPEC.md` §12.
