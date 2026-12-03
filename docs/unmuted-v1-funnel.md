# Unmuted v1: Onboarding Funnel Spec

**Product:** Unmuted, a voice and speaking coach (web funnel, then subscription)
**Based on:** a teardown of VocalImage, RiseGuide and Woofz (top competitors), plus SpeakUp (ours) and Unmuted v0 (partner's prototype)
**Source board:** the Whiteboard "Funnels: VocalImage, RiseGuide, Woofz, SpeakUp, Unmuted"
**Status:** Draft v1. Copy, answers and prices are starting points to test, not final.
**Build status:** epic #92. Decisions there override this draft: Stripe, sign-up after payment (no magic link), Meta Pixel and BigQuery later.

---

## 0. TL;DR

- **Structure:** take VocalImage's. Add RiseGuide's loader questions and email-domain helper, Woofz's creative style and paywall quality, and Unmuted v0's quotes and answer drawers.
- **Length:** about 30 screens in 4 sections (Profile → How you sound → How others hear you → Your plan), then the paywall.
- **No sign-in before the paywall.** Ask for email only. The account is created after payment.
- **Must connect:** Stripe (payments), Amplitude (product analytics), Meta Pixel + Conversions API (ads), and BigQuery as the raw data store holding every answer and event.

---

## 1. Design rules for every screen

1. **Buttons at the bottom**, inside thumb reach. On every question screen after the first, the options (and their Continue) are pushed to the bottom of the screen, with the title and any picture at the top (as in VocalImage).
1. **Option icons sit straight on the card**, with no tinted tile behind them (one-pick and multi-pick lists).
1. **Yes/no answers** carry a symbol inline before the word, no background: green ✓ (yes, "That's me"), red ✕ (no, "Not really"; red is the owner's call), blue dash ("Sometimes"). Buttons are 112 px tall side by side, 76 px when stacked; the chosen one shows by its blue border and tint only (no check badge).
1. **Motion** (`src/funnels/v1/motion.ts`, same feel as the web funnel): a tapped answer stays highlighted 220 ms, the screen fades and drifts out (160 ms), and the next slides in 24 px from the right over 0.32 s (from the left going back). Options fade up one after another. Reduced motion skips the exit and the global rule cuts the rest.
1. **Short text.** Headlines of 12 words or fewer, at most one supporting line. Authority lines are one sentence ("Harvard study: …").
1. **Reflection screens must look different from question screens.** Use a full-colour background that fills the whole window (not just the centred column), animated people or a looping video, and big type. Never reuse the question layout (SpeakUp's mistake).
1. **Animated people instead of static images.** Short loops or Lottie/video of real-looking people, like VocalImage's blue screens. Woofz-level creative quality.
1. **Clips are small and download ahead.** Encode each loop at 854 px wide, H.264, no audio (they play muted), with faststart, e.g. `ffmpeg -i in.mp4 -an -vf scale=854:-2 -c:v libx264 -preset veryslow -crf 28 -pix_fmt yuv420p -movflags +faststart out.mp4` (a 10 s loop comes to about 200–300 KB). The funnel downloads every clip in `clipsInOrder()` one by one, in the order they're seen, 1.5 s after the first screen paints (skipped under "save data"), and video screens play the in-memory copy (`src/lib/preload.ts`); a clip that hasn't arrived yet streams as usual.
1. **Few emojis.** Icons are fine. Avoid RiseGuide-style emoji walls.
1. **Answer options animate in**, staggered by 50–80 ms each (from SpeakUp).
1. **Single-select questions auto-advance** on tap with no Continue button. Multi-select has a sticky Continue at the bottom, disabled until something is picked.
1. **Progress bar** split into 4 sections (one rail, a circle at each section boundary; every passed circle after the first carries a white check) with the section name centred in the header. The logo heads the first screen only, in this funnel and in the quiz at `/`; after it the header is just the back arrow, the section name and the progress bar.
1. **Drawers (bottom sheets)** can open after an answer to react to it (from Unmuted v0). Use them on 3–4 emotional questions, not everywhere.
1. **Desktop layout must work.** On desktop, use a centred card of at most 480 px for the quiz and a two-column paywall. Don't ship Woofz's thin mobile strip.
1. **Back arrow** on every screen except the first. Answers are kept when going back.

---

## 2. What we liked and didn't like (teardown summary)

### VocalImage (the best overall, our main reference)

| 👍 Like                                                                                           | 👎 Don't like                                |
| ------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| First screen: male/female photo cards                                                             | Screen 35 loader: plain, no questions inside |
| All buttons at the bottom, low effort on phone                                                    | Screens 36 and 37                            |
| Charts; few emojis                                                                                |                                              |
| Reflection screens with animated or video people on blue                                          |                                              |
| Yes/No statement questions                                                                        |                                              |
| Short authority text (Harvard, APA)                                                               |                                              |
| Screen 18: big animation with changing text                                                       |                                              |
| "Which of these leaders inspire you?" (tried, then dropped from v1 on 2026-12-02)                 |                                              |
| Screen 34: social proof                                                                           |                                              |
| Paywall: urgency, discount, two pay buttons, social proof, FAQ, long animated "your plan" section |                                              |

### RiseGuide

| 👍 Like                                                                              | 👎 Don't like                      |
| ------------------------------------------------------------------------------------ | ---------------------------------- |
| Age picked from photo cards of people                                                | Too many emojis                    |
| Chart on screen 18                                                                   | Image reflection screens look weak |
| "Whose charisma inspires you?"                                                       | Screen 24                          |
| **Questions that pop up during the loader**                                          | Paywall overall                    |
| **Email gate that suggests domains** (gmail.com, icloud.com…), screen 34 (must have) |                                    |
| Plan chart on screen 35                                                              |                                    |
| Real price increase when the timer ends                                              |                                    |

### Woofz (different topic, best creative)

| 👍 Like                                                         | 👎 Don't like                                |
| --------------------------------------------------------------- | -------------------------------------------- |
| Creative style and reflection screens                           | Mobile-only paywall: a thin strip on desktop |
| Screens where the whole style changes                           | Spin wheel: interesting, but not for now     |
| Photo upload that gives a result (breed detection)              |                                              |
| Screen 17: creative + list + chart + social proof on one screen |                                              |
| Screens 24–27: one screen with constantly changing text         |                                              |
| Paywall: probably the best-looking one                          |                                              |

### SpeakUp (ours)

| 👍 Like                                                           | 👎 Don't like                                               |
| ----------------------------------------------------------------- | ----------------------------------------------------------- |
| Answer options animate in                                         | Results page is too long                                    |
| Questions that come up from the bottom during the loader          | Too few screens, creatives and reflections                  |
| The voice test, a real differentiator (needs testing)             | Reflections look the same as questions                      |
| Video can work (but a forced 10-second video may hurt conversion) | **Sign-in before the analysis.** Replace with an email gate |

### Unmuted v0 (partner's)

| 👍 Like                               | 👎 Don't like                                              |
| ------------------------------------- | ---------------------------------------------------------- |
| Quote-style "Is this you?" statements | Paywall is weak                                            |
| Drawers that open after an answer     | Comparison screen (19) has too much text and weak creative |
| Dialogue-style elements (screen 18)   | Images are static (should be animated)                     |
| Screen 34: time-per-day cards         |                                                            |
| Newsletter opt-in (optional)          |                                                            |

---

## 3. Funnel flow

```
SECTION 1: PROFILE (1–5b) → SECTION 2: HOW YOU SOUND (9–18b) → SECTION 3: HOW OTHERS HEAR YOU (14a–16)
→ SECTION 4: YOUR PLAN (22–29) → PAYWALL (31) → Stripe checkout → sign-up in the product app → App
```

Screen numbers are kept from the first draft, so they have gaps and aren't in order; the order is
`SCREENS` in `apps/funnel/src/funnels/v1/content.ts` (32 entries; 18 and 18b are alternatives, so a
visitor sees 31).

Key for screen types: **Q-single** (single-select, auto-advance), **Q-multi** (multi-select + Continue), **Q-yesno** (Yes/No statement), **R** (reflection), **Special**.

---

## 4. Screen by screen

### SECTION 1: PROFILE

Screen numbers are stable IDs (other docs and code refer to them); the order below is the live order.

#### 1. Hero + gender (Q-single)

- **Headline:** "You're smarter than you sound."
- **Sub:** "3-minute quiz · Get your personal voice plan"
- **Options (2):** photo card **Man** / photo card **Woman** (real people, subtle looping animation)
- **Footer:** the cookie banner, then one line with the short company address and phone (`src/content/legal.ts`; both are **placeholders**, fill in the registered entity before launch), then Terms of Service · Privacy Policy · Cookie Policy
- **Source:** VocalImage screen 1 + Unmuted v0 screen 1
- **Why:** one tap to start, with a face to look at. Gender also picks the people shown on later screens.
- **Data:** `gender`

#### 2. Age (Q-single)

- **Headline:** "How old are you?"
- **Sub (one line):** "This makes your assessment more accurate."
- **Options (6):** photo cards for 18–24 · 25–34 · 35–44 · 45–54 · 55–64 · 65+ (people of that age and of the chosen gender)
- **Source:** RiseGuide age cards
- **Data:** `age_range`

#### 3. Last difficult situation (Q-single)

- **Headline (one heading, title size):** "Think about the last time speaking didn't go as you wanted." in grey, then "What was the situation?" in black (`ScreenDef.lead`)
- **Options (7 + 1 by gender):** At work or in a meeting · During a presentation · In a job interview · Talking to someone new · In a casual conversation · Speaking English · Other situations. Plus a dating option from screen 1's answer (`optionsFor`): men see "Talking to a girl" right under the job interview; women see "Talking to a guy" just before "Other situations". Both store `dating` ("Your plan: Dating")
- **Data:** `situation`. It names the plan ("Your plan: Meetings & calls" on the paywall; "Other" reads "Communication") and fills the loader and plan-ready lines

#### 4. What was difficult (Q-multi)

- **Headline:** "What exactly was difficult for you?"
- **Sub:** "Select all that apply"
- **Options (8):** Finding the right words · Speaking too fast · Losing my train of thought · Pronunciation & accent · Expressing ideas clearly · Feeling nervous · Responding quickly · Speaking fluently
- **Data:** `difficulties[]`. Each counts toward the "signs" total and nudges the profile (fast → Rusher, nervous → Quiet Expert, pronunciation / fluency → Mumbler, clarity / train of thought → Over-explainer)

#### 5. Reflection: science (R, dark)

- **Layout:** dark navy reflection; the page scrolls and Continue is pinned to the bottom.
- **Video (top, 4:3, full width):** a short muted looping clip, `public/video/science.mp4` (`COPY.science.video`; set it to `null` to show the placeholder).
- **Line (headline) + "Based on: <source>", picked from screen 3** (`scienceQuote`; lines in `SCIENCE_QUOTES`): meetings ← work, presentations ← presentation, job interviews ← interview, small talk ← someone new / casual, pronunciation ← English, dating ← talking to a girl / guy ("Talking to someone you like changes your voice…", based on Hughes, Farley & Rhodes 2010). "Other" uses the first matching difficulty from screen 4 (finding words, too fast, pronunciation), else the interview line. The lines are **our copy, not quotes**: no quotation marks, and the source reads "Based on:", so no researcher is credited with words they didn't write. Two of the cited sources could not be found (noted in `content.ts`); **verify before launch**.
- **Chart:** taken off this screen, kept as `ConfidenceChart` to go right before the paywall.
- **Source:** VocalImage "Improve your communication with science" layout

#### 5a. Personality (Q-single)

- **Headline:** "How would you describe yourself?"
- **Options (3):** Extrovert · Introvert · A bit of both, each with an illustrated person (`public/img/options/kind/`) set in the row's bottom-left corner with no padding, 10% taller than the row so the head pokes out above it (`Option.art`); the cards are 88 px tall with 18 px between them
- **Data:** `personality`
- **Source:** VocalImage "What do you consider yourself?"

#### 5b. Reflection: personality (R, dark)

- **Visual:** silent 10 s looping video (`public/video/personality.mp4`, audio stripped), same for every answer
- **Text by answer:** Extrovert "People give you energy. Let’s aim it." · Introvert "Many great speakers are introverts." · Both (and fallback) "Welcome to the ambivert team!", each with one line on how the plan adapts
- **CTA:** Continue
- **Source:** VocalImage ambivert reflection

### SECTION 2: HOW YOU SOUND

Screens 9–11 are headed "Is this you?" in the loader drawer's question style (22 px bold, sentence case, ink colour), the same label the quiz funnel's statement screens use.

#### 9. "Is this you?" quote 1 (Q-yesno + drawer)

- **Card:** a quote bubble: "I sound smarter when I write than when I talk."
- **Options (3):** That's me · Sometimes · Not really
- **Drawer after "That's me":** "You're not alone. 7 in 10 people say this. It's a speaking skill, and it can be trained."
- **Source:** Unmuted v0 quotes + drawer
- **Data:** `q_write_vs_talk`

#### 10. "Is this you?" quote 2 (Q-yesno)

- **Card:** "People ask me to repeat myself."
- **Options (2):** Yes · No
- **Data:** `q_repeat`

#### 11. "Is this you?" quote 3 (Q-yesno)

- **Card:** "I say 'um', 'like' and 'you know' a lot."
- **Options (2):** Yes · No
- **Data:** `q_fillers`

#### 12a–c. Agree / disagree statements (Q-yesno, plain, 4-point)

Three statements about speaking well (not charisma; owner's ref: VocalImage's "Challenges" statements), each asked as a plain heading with the sub "Do you agree with the statement above?":

- 12a "I often lose arguments to people who speak more confidently than me." → `agree_arguments`
- 12b "People who speak well seem to climb the career ladder faster." → `agree_career`
- 12c "If I spoke better, I would achieve more in life." → `agree_achieve`
- **Options (4, stacked):** Strongly disagree (red ✕) · Somewhat disagree (blue thumb down) · Somewhat agree (blue thumb up) · Strongly agree (green ✓). Line icons, no emoji. Auto-advances on tap.
- **Data:** `strongly_disagree` / `somewhat_disagree` / `somewhat_agree` / `strongly_agree`; saved only, nothing reads them yet

#### 12d. Thanks for being honest (R, dark)

- **Picture:** the heart speech bubble object (`COPY.honest.art`) on the navy full-colour background
- **Headline:** "Thanks for being honest!"
- **Text:** "We'll use how you feel about your speaking to build your personal plan."

#### 13. Group talk (Q-single)

- **Headline:** "When people talk in a group, you usually…"
- **Options (3):** Talk a lot · Listen more · It depends
- **Data:** `group_style`

#### 14. Being talked over (Q-single + drawer)

- **Headline:** "Someone talks over you. What do you do?"
- **Options (5):** I stop talking · I try, then give up · I keep talking, louder · I keep talking, calmly · It doesn't happen much
- **Drawer after "I stop talking" or "I try, then give up":** "Ouch. That hurts. Good news: holding the floor is a technique. It's in your plan."
- **Data:** `talked_over`

#### 17. Staying quiet (Q-single)

- **Headline:** "Last month, how many times did you stay quiet when you had something to say?"
- **Options (4):** Never · 1–3 times · 4–10 times · Too many to count
- **Data:** `quiet_count` (map to a number: 0 / 2 / 7 / 12)

#### 18. Cost of staying quiet (R, full style change)

- **Visual:** dark navy full screen with a picture on top (`COPY.quietCost.art`: the owner's man thinking under a cloud of ideas), then a big animated number counting up and a grid of dots filling in
- **Headline:** "**{quiet_count × 12}** times a year your best ideas stay in your head."
- **Sub:** "People don't remember who had the idea. They remember who said it."
- **Source:** Unmuted v0 screen 29, restyled like Woofz
- **Hide this screen if `quiet_count` = Never;** screen 18b shows instead.

#### 18b. Never stays quiet (R, dark)

- **Shown only if `quiet_count` = Never**, in place of screen 18
- **Picture:** the owner's illustration of a man in a hoodie, arms crossed, smiling (`COPY.quietNever.art`)
- **Headline:** "Impressive"
- **Text:** "You speak up when it counts. Your plan makes sure you're heard clearly every time."

---

### SECTION 3: HOW OTHERS HEAR YOU

#### 14a. Native speaker (Q-yesno, plain)

- **Headline:** "Are you a native English speaker?" as a normal question heading, not an "Is this you?" quote card
- **Options (2):** Yes · No, the side-by-side tiles with the check and cross icons used on the other yes / no screens
- **Data:** `native_speaker` (`yes` / `no`); saved only, nothing reads it yet

#### 15. How a friend would describe your voice (Q-multi, max 2, chips)

- **Headline:** "How would a friend describe your voice?"
- **Sub:** "Pick up to 2"
- **Options (8 chips):** Quiet · Fast · Flat · Soft · Nervous · Clear · Warm · Loud
- **Data:** `voice_now[]` (used as "NOW" on the plan chart)

#### 16. You don't hear your own voice (R, dark)

- **Layout (owner's ref: VocalImage's voice-confrontation screen):** a clip on top, then centred text, Continue at the bottom, on the navy full-colour background
- **Clip:** the owner's short looping clip of a woman speaking into a studio mic (`public/video/voice.mp4`, `COPY.voicePerception.video`; cropped square, 480px, no sound, ~40 KB). It was shot on black: `KeyedClip` plays it hidden and draws each frame to a canvas with the black made transparent, so she keeps her own colours on every theme (blending tinted her in the theme colour; iPhone Safari can't play VP9 alpha; an animated WebP was 0.6–1.3 MB). If the canvas can't read the frames, the plain video shows. It downloads ahead with the other clips
- **Headline:** "62% of people don't recognise their own recorded voice right away"
- **Text:** "It's called voice confrontation: the voice you hear in your head isn't the one others hear. Unmuted lets you hear yourself the way they do."
- **Source:** "Based on: Rousey & Holzman · JPSP, 1967" (the study found 38% identified their own recording within 5 seconds, so 62% didn't; via Wikipedia, **verify against the paper before launch**)

### SECTION 4: YOUR PLAN

#### 22. Target voice (Q-multi, max 2, chips)

- **Headline:** "How do you want to sound?"
- **Sub:** "Pick up to 2"
- **Options (11 chips):** Calm · Clear · Confident · Warm · Convincing · Strong · Friendly · Relaxed · Smart · Interesting · Natural
- **Data:** `voice_goal[]` (used as "GOAL" on the plan chart)

#### 22a. What makes a great speaker (Q-multi)

- **Headline:** "What makes someone a great speaker?" (in place of the old leaders pick)
- **Sub:** "Select all that apply"
- **Options (5, with object icons):** Confidence · Clear communication · Powerful storytelling · Persuasive arguments · The ability to inspire others
- **Data:** `great_speaker[]` (`confidence` / `clarity` / `storytelling` / `persuasion` / `inspire`); saved only, nothing reads it yet

#### 22b. Reflection: learn from the best (R, dark)

- **Headline:** "Great speakers aren't born. They develop their skills."
- **Video** under the title: `public/video/leader.mp4` (`COPY.leaderLine.video`), muted and looping, on the navy full-colour background
- **Text:** "Learn proven speaking techniques used by effective communicators to speak with confidence, express ideas clearly, and make an impact."
- **Source:** RiseGuide "learn from the best"

#### 23. Time per day (Q-single, cards)

- **Headline:** "How much time can you practice each day?"
- **Sub:** "A little every day works better than a lot once a week."
- **Options (4 cards with dials):** 5 min (Easy) · 10 min (Normal) · 15 min (Serious) · 20 min (Intense)
- **Source:** Unmuted v0 screen 34
- **Data:** `minutes_per_day`

#### 23a. Prediction (R): "We predict you'll"

- **Headline:** "We predict you'll", then in blue "Speak clearly and confidently by {date} with the Unmuted plan"
- **Chart:** `GrowthChart` (blue → gold): "Now" at Today, "New skill" at the plan length
- **Plan length from minutes a day** (`planWeeks`): 5 → 12 weeks, 10 → 8, 15 → 6, 20 → 4 (no answer: 8). The plan, commitment dates and paywall all use it
- **Note:** "Based on {min} minutes of practice a day."
- **Source:** VocalImage "We predict you'll"

#### 25. Loader with questions (Special)

- **Headline:** "Building your plan…"
- **Progress (3 lines, each appearing when the one before finishes):** Checking your speaking habits · Picking practice for {situation} · Planning your first 4 weeks. Each line takes 4.55 s (`LOADER_STEP_MS`) and stops at its question (`LOADER_ASK_AT`), then runs on. The bars fill smoothly at a changing pace, easing between slower and faster stretches (at most ~4× apart) with no jumps, a new shape every run (`loaderCurve`), drawn every animation frame from the exact progress
- **Bottom-sheet questions at 63%, 48% and 54% of lines 1, 2 and 3** (`LOADER_ASK_AT`), headed by a small grey "To improve your recommendations, please specify"; three answers stack in a column, yes / no sit side by side as tall tiles with the green ✓ / red ✕ of the yes / no screens:
  - "Do you replay talks in your head afterwards?" Often / Sometimes / Rarely
  - "Would a 2-minute warm-up before big calls help?" Yes / No
  - "Do you practice speaking out loud now?" Yes / No
- **Also shows (bottom):** "What people say after a few weeks" over a marquee of review cards, each with five plain gold stars (no review-site look). No research card. The reviews are **drafts**: shown on local / previews only (`DEMO_TOOLS`) until real ones replace them; the Trustpilot name or logo goes on only once the reviews really come from Trustpilot
- **Source:** RiseGuide + SpeakUp loader questions. Fixes VocalImage 35.

#### 26. Email gate (Special) ⭐

- **Headline (centred):** "Enter your email to receive your personal **Unmuted plan**" ("Unmuted plan" in blue)
- **Field:** one email input with the domain dropdown and typo fix; "We respect your privacy" line
- **Bonus box:** soft blue box with a gift: "Make sure your email is valid – don't miss your **BONUS!**"
- **CTA at the bottom:** "Show my plan", with "We'll only use it to save your plan. No spam." under it
- No newsletter checkbox; no account, no password
- **Source:** RiseGuide email screen

#### 28. Your personal plan (Special) ⭐ (merges the old profile reveal)

- **Headline:** "Your personal Unmuted plan is ready!"
- **Chart:** `GrowthChart` (plan tone, amber → green; never red on the user's own voice): "Your confidence level", Now → "After {n} weeks", week labels under it. n comes from minutes a day (`planWeeks`)
- **Your speaking profile:** the navy card with the portrait and the archetype ("You're The Rusher")
- **What you told us:** one card split into cells, two per row (`planFacts`, answered items only), each with its label centred at the top and its visual and value centred below it (over each other in the first row, side by side from the second row on): situation (its option's object), hardest part (sound-bars icon), personality (the extrovert / introvert / ambivert illustration), goal voice (rising-line icon), daily practice (clock). **Habits to change first** is the grid's bottom-right cell, after the five facts: its two habits as plain lines in the values’ text style (no pills or number badges)
- Then the sticky "Get my plan"
- **Source:** RiseGuide plan-ready screen

#### 29. Commitment (R, dark, special)

- **Starts blank**, then three slides land one by one, centred, no dots and no button:
  - "By {early}" (small, grey) / **Pause** (big, white) / _when it matters._ (light blue)
  - "By {date}" / **Say it once.** / _Be understood._
  - **Let's go!**
- **Motion** (`COMMIT_TIMING`): blank 0.5 s; each slide lands from in front of the viewer (starts big, blurred and clear, shrinks into place, 0.7 s), holds 1.5 s, then grows and fades out fast (0.35 s). One second after "Let's go!" lands, the paywall opens on its own
- Dates read in full ("By January 17"): early = 9 days before the plan end, end = plan end from minutes a day

#### 30. (Optional) Newsletter opt-in as its own screen

- Only if the checkbox on screen 26 under-performs. Default: **off.**

---

### 31. PAYWALL ⭐

**Goal:** VocalImage's paywall content with Woofz's visual quality, and a real desktop layout.

**Structure, top to bottom:**

0. **Header:** the Unmuted logo, no back button (the paywall is a destination, not a step). The logo also heads every other screen without a chapter header: email, plan, commitment.
1. **Timer bar:** "Your personal discount is reserved for 09:59" (counts down). Full window width, pinned to the top edge, and hidden until the visitor starts scrolling.
2. **Video creative** at the top (`COPY.paywall.video`; a placeholder until the clip exists), then the title and **plan recap:** Profile · Focus · Daily time
3. **"Your plan: <topic>"** (topic from the main goal, e.g. "Public speaking"; "Communication" without one) with three tabs that rotate every 4.5 s until tapped, each with its own animation: **Daily plan** (drills slide in and tick off), **Progress** (weekly bars grow, example numbers), **Community** (a streak board where "You" climbs to #1, example names)
4. **Plan picker #1** (3 plans; see the prices below)
5. **CTA #1:** "Get my plan" opens the checkout sheet: Stripe's **Payment Element** (Google Pay / Apple Pay / PayPal / card as an accordion of radio rows, like VocalImage). The final charge is **mocked** until the checkout endpoint exists: details are validated, nothing is charged, and the sheet says so. The sheet closes from the X pinned to its top (it stays in view while the form scrolls), by tapping outside it, or with Escape
6. **Fine print** under the CTA (renewal terms; required)
7. **Social proof:** rating, user count and 3 reviews. The current reviews are **drafts written for layout**: they show only on local and preview builds (`DEMO_TOOLS`) and never in production until real reviews replace them and `reviewsDraft` is set to false (invented reviews are illegal to publish, FTC 16 CFR 465)
8. **Science block** (one study line)
9. **30-day money-back guarantee** (badge)
10. **FAQ** (accordion, 5–6 questions): How do I get the app? · Is my voice private? · Will it work with my accent? · How much time does it take? · How do I cancel? · What if it's not for me?
11. **Plan picker #2 + CTA #2** (the second place to pay)
12. Footer: Terms · Privacy · Subscription terms · Support email · Legal entity (**fill in real values**; v0 still has placeholders)

**Plans: read from Stripe** (`apps/funnel/src/lib/stripe-plans.ts`; setup in `apps/funnel/README.md`). Each card is a Stripe Product, shown at its default Price:

| Card                                   | Stripe Product        | Plan     |
| -------------------------------------- | --------------------- | -------- |
| Top                                    | `prod_VizTEVyx8fuYzA` | 1 month  |
| Middle, **Most popular** (preselected) | `prod_VizY9e6j5tRpX5` | 3 months |
| Bottom, Best value                     | `prod_VizZkTQlMldl9k` | 6 months |

The name is the Price's nickname, else the Product's name; the crossed-out intro price comes from a one-time ("once") coupon restricted to that product in Stripe ("Apply to specific products"), or from a coupon id in the Price's or Product's `intro_coupon` metadata, which wins. Coupons that last "forever" or repeat are ignored, since the card says the price goes back up after the first payment. Without a key (or if Stripe fails) the paywall shows the configured fallback plans in `src/config/funnel.ts`.

- Competitors preselect the middle plan. Test 3 months vs 6 months as the preselected one.
- **When the timer ends:** prices go up to the full price (as RiseGuide does). This must be real, not fake.
- **Exit intent / back button:** a one-time downsell (e.g. an extra 10% off). This is optional and comes later.
- **Spin-the-wheel discount (Woofz):** parked. Maybe a later test.

**Desktop:** two columns, with the plan recap + chart + social proof on the left and a sticky plan picker + CTA on the right.

---

## 5. Sign-in and abuse protection

**Problem:** SpeakUp asks for sign-in before the analysis to stop abuse (bots or DDoS on the paid analysis API). Sign-in before the paywall kills conversion.

**Solution: email only before the paywall. The account is created after payment.**

- After a Stripe payment succeeds, the buyer goes to the product app and signs up there (Clerk), and the purchase is moved to the new account by the claim (`SPEC.md` §8). There is no magic link.
- If the voice check comes back (screen 24, out of the funnel since 2026-12-01; the component is kept), protect it without sign-in:
  - **Cloudflare Turnstile** (invisible bot check) before the upload
  - **Rate limits** per IP and per device fingerprint (e.g. 3 analyses per day)
  - **Max recording length** of 45 s, and a file-size limit
  - **One free analysis** per session or email
  - **Queue** analysis jobs. Never call the AI API directly from the browser.
  - Signed, short-lived upload URLs

---

## 6. Integrations to connect

### 6.1 Stripe (payments)

- Stripe Checkout or Payment Element embedded on the paywall
- **Apple Pay / Google Pay** via the Payment Request button (one tap)
- Subscriptions with an **intro price** (coupon or a first-phase price via Subscription Schedules), then auto-renew
- **Webhooks:** `checkout.session.completed`, `invoice.paid`, `invoice.payment_failed`, `customer.subscription.updated`, `customer.subscription.deleted`
- Webhook → store the subscription against the funnel session; the claim moves it to the account made at sign-up
- Store the Stripe `customer_id` and `subscription_id` against our `user_id` and `email`
- Refunds for the 30-day money-back guarantee: handled via the Stripe dashboard or support tooling

### 6.2 Amplitude (product analytics)

- One anonymous `device_id` / `session_id` from the first screen. Call `identify` with the email at screen 26 and the user ID after payment.
- **Events:**
  - `funnel_started` (screen 1)
  - `screen_viewed` {screen_id, screen_name, section, variant}
  - `answer_selected` {screen_id, question_key, answer_value(s)}
  - `voice_check_started` / `voice_check_completed` / `voice_check_skipped`
  - `email_submitted` {domain, opt_in}
  - `paywall_viewed` {timer_seconds_left, variant}
  - `plan_selected` {plan_id}
  - `checkout_started` {plan_id, price}
  - `purchase_completed` {plan_id, revenue}, sent server-side from the Stripe webhook
  - `timer_expired`
- **User properties:** every quiz answer (gender, age_range, main_goal, role_model, archetype…), the A/B variant, UTM parameters
- **Dashboards:** step-by-step funnel drop-off, conversion by variant, conversion by answer

### 6.3 Meta Pixel + Conversions API (ads)

- Pixel in the browser **and** the Conversions API server-side (still a mock transport), with the **same `event_id`**
  so events are counted once. Nothing is sent before measurement consent (`lib/consent.ts`); events wait in memory and
  go out on accept
- **Events v1 sends now** (`apps/funnel/src/funnels/v1/pixel.ts`):
  - `PageView`: once per page load
  - `Lead` (email submitted, screen 26): `content_name: "v1"`, `event_id` `lead.<v1 sessionId>`, hashed email;
    the email also goes to Pixel advanced matching
  - `InitiateCheckout` (checkout sheet opened from a paywall CTA, once per opening): `value` (intro price in the
    currency's main unit), `currency`, `content_ids: [planId]`, `content_type: "product"`, `num_items: 1`,
    `event_id` `checkout.<v1 sessionId>.<time>`
- **Not sent yet:** `ViewContent` and `AddPaymentInfo`; `Purchase` {value, currency} waits for the real Stripe
  checkout and goes **from the Stripe webhook via CAPI**, since v1 payment is still mocked
- Pass hashed email + `fbp`/`fbc` cookies to CAPI for better matching
- Capture and store UTM parameters + `fbclid` on the first screen

### 6.4 BigQuery (raw data store for all data)

> The CEO asked for a place that stores **all** data, so it can be extracted and analyzed later. The tool is **Google BigQuery**.

- **What to store:** every event above, every answer (raw), the A/B variant, UTMs and ad IDs (`fbclid`, `fbp`, `fbc`), the email, Stripe payments and subscription status, voice-check metrics (not the audio, unless consent is given)
- **How data gets in (recommended setup):**
  1. **Funnel events → our backend → BigQuery.** The funnel sends every event to our own endpoint. The backend writes it to BigQuery (Storage Write API, or streaming inserts) and forwards it to Amplitude and Meta CAPI. This is the one source of truth we own.
  2. **Amplitude → BigQuery:** turn on Amplitude's BigQuery export as a backup copy and for Amplitude-computed fields.
  3. **Stripe → BigQuery:** Stripe Data Pipeline (native BigQuery destination), or write the Stripe webhooks to BigQuery from our backend.
  4. **Meta ad spend → BigQuery (later):** a connector (e.g. Fivetran, Airbyte, or BigQuery Data Transfer) for ROAS / CAC reporting.
- **Suggested tables (dataset `unmuted_funnel`):**
  - `events`: event_id, event_name, timestamp, session_id, device_id, user_id, email_hash, screen_id, variant, properties (JSON), utm_* fields, ad IDs
  - `funnel_sessions`: one row per session, with every answer as a column + variant + UTMs + furthest screen reached + converted (yes/no)
  - `payments`: Stripe customer_id, subscription_id, plan_id, amount, currency, status, created_at, refunded_at
  - `users`: user_id, email, created_at, first-touch UTMs, archetype, plan
- **Partition** `events` by date and **cluster** by `event_name` and `session_id` to keep queries cheap.
- **Use it for:** funnel drop-off by screen and variant, conversion by answer (e.g. by `main_goal` or `role_model`), LTV and refunds by plan, ad ROAS, and exports for anything else later (Looker Studio dashboards).
- **GDPR / privacy:** cookie consent before Pixel/Amplitude in the EU, hashed emails in analytics tables, a privacy policy, and data deletion on request (delete by email/user_id across all tables).

### 6.5 Other

- **Cookie consent banner** (screen 1, in the page flow, and screen 31 paywall, fixed at the bottom), required for the EU
- **Feature flags / A/B testing** (e.g. Amplitude Experiment, PostHog, GrowthBook) so we can run funnel variations fast
- **Error monitoring** (Sentry)
- **Email sending** for the plan email (Resend / Postmark / SendGrid)

---

## 7. A/B test backlog (in priority order)

1. ~~Voice check (screen 24): off vs optional~~ Decided: off. Most visitors can't record on the spot; the component is kept for later
2. **Reflections:** static images vs animated / video people
3. **Preselected plan:** 3 months vs 6 months
4. **Timer:** real price increase vs no increase
5. **Newsletter:** checkbox on the email screen vs a separate screen vs none
6. **Funnel length:** about 30 screens vs a short ~20-screen version
7. **Spin-the-wheel discount** (later)
8. **Photo/voice "detect" feature** like Woofz's breed upload (e.g. "upload a voice note, we tell your speaking type"). This is an idea for later.

---

## 8. Open questions

- What are the real user and review numbers for the social-proof screens?
- Final prices and currencies (US vs other markets). RiseGuide charges about 2× in the US.
- What happens after payment: a web app link, or app store download?
- Who makes the animations and videos (in-house, a motion designer, or AI video)?
