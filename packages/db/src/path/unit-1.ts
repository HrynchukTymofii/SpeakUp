/**
 * Path unit 1: Your baseline. Holds the unit's new lessons and its big lesson; the unit's reused
 * lessons stay in their Library courses. How to write it: the guide at the top of
 * `check-unit.ts`. Slugs, targets and the big exercise come from `PATH_UNITS` in
 * `@speakup/shared`.
 */
import { md, read, speak, type SeedCourse } from "../seed-data.js";

export const unit1: SeedCourse = {
  slug: "path-unit-1",
  title: "Unit 1 · Your baseline",
  summary: "Find the voice you already have: low breath, a steady pace and a calm first sentence.",
  order: 101,
  lessons: [
    // New skill. Target: punctuation, so the two read-alouds carry the measurement.
    {
      slug: "breathe-low",
      title: "Breathe low",
      order: 1,
      isFree: true,
      body: md(
        "## Why it matters",
        "",
        "Your voice runs on air. When you are nervous, the breath climbs up into your chest. Chest breaths are small, so you run out halfway through a sentence, speed up and trail off.",
        "A low breath, down by your belt, gives you enough air for the whole sentence and a steadier sound.",
        "",
        "## Example",
        "",
        "High breath: “I wanted to talk about the budget because I think we might be…” (gasp) “…over.”",
        "Low breath: “I want to talk about the budget. (breath) I think we are over.”",
        "One breath per sentence. The full stop is where you refill.",
        "",
        "## Try this",
        "",
        "- Put one hand on your belly and one on your chest.",
        "- Breathe in through your nose for a count of three. Only the lower hand should move.",
        "- Speak one sentence on the way out.",
        "- At the full stop, close your mouth and let your belly fill again.",
      ),
      exercises: [
        read(
          "breathe-low-sentences",
          1,
          "Read this aloud with one hand on your belly. One sentence per breath: refill silently at every full stop. We measure how many full stops and commas get a pause. Target: 7 out of 10.",
          "I put one hand on my belly. I breathe in through my nose. The hand moves out. Now I " +
            "speak, and the air carries the words. At the full stop, I close my mouth. I wait. " +
            "The belly fills again. Then I start the next sentence. Nothing is rushed, and " +
            "nothing runs out. Each sentence gets its own breath.",
          45,
        ),
        read(
          "breathe-low-kitchen",
          2,
          "Longer sentences now. Take a low breath at each full stop and a short pause at each comma. Target: a pause at 7 out of 10 marks.",
          "On Saturday morning, the kitchen is quiet. I fill the kettle, set out two cups, and " +
            "open the window. The street below is waking up slowly. A neighbour walks his dog, " +
            "a van unloads bread, and somewhere a radio is playing. I pour the water, wait a " +
            "minute, and carry both cups to the table. Nobody is in a hurry today.",
          45,
        ),
        speak(
          "breathe-low-room",
          3,
          "Now your own words. Describe the room you are in, one sentence at a time, with a low, silent breath before each sentence. About 30 seconds. There is no text to compare with here, so look at the pauses in your report.",
          45,
        ),
      ],
    },
    // Mix: the low breath from lesson 1 with the pace from "Find your pace".
    {
      slug: "steady-start",
      title: "Steady start",
      order: 2,
      isFree: true,
      body: md(
        "## Why it matters",
        "",
        "The first ten seconds are where most people rush. Your pulse is at its highest, so the opening sentence comes out fastest.",
        "That opening sets your tempo for everything after it. Start fast and you stay fast.",
        "The fix joins two things you have already practised: a low breath, then a calm pace.",
        "",
        "## Example",
        "",
        "Rushed: “Hi, thanks for having me, I’ll jump straight in because there’s a lot to cover and…”",
        "Steady: “Good morning. (breath) Thanks for having me. (breath) I have one idea to share.”",
        "Three short sentences. Each one ends before the next begins.",
        "",
        "## Try this",
        "",
        "- Before you speak, breathe out fully. Then take one low breath.",
        "- Make your first sentence five words or fewer.",
        "- Say it slower than feels natural. To the listener it sounds normal.",
        "- Stop at the full stop. Refill. Then go on at the same speed.",
      ),
      exercises: [
        read(
          "steady-start-tour",
          1,
          "Read this welcome aloud. One low breath before the first word, then hold an even pace to the end. Target: 130 to 160 words a minute.",
          "Good morning, and welcome. My name is Dana, and I will be your guide today. We start " +
            "in the old market hall, which is the oldest building on the square. From there we " +
            "walk along the river to the stone bridge. The walk takes about forty minutes, and " +
            "there are two places to sit on the way. Please stay with the group at the " +
            "crossings. If you have a question, ask me at any time. We finish back here at noon.",
          45,
        ),
        speak(
          "steady-start-weekend",
          2,
          "Tell us what you did last weekend. Take one low breath, open with a sentence of five words or fewer, and keep that speed. About 40 seconds. Target: 130 to 160 words a minute.",
          60,
        ),
        speak(
          "steady-start-recommend",
          3,
          "Recommend a film, a book or a series to a friend. Breathe low first, start short, and do not speed up when you get to the part you love. About 45 seconds. Target: 130 to 160 words a minute.",
          60,
        ),
      ],
    },
    // Real scene: meeting someone new.
    {
      slug: "first-hello",
      title: "The first hello",
      order: 3,
      isFree: true,
      body: md(
        "## Why it matters",
        "",
        "You have said your own name thousands of times, so you say it faster than any other word. The other person is hearing it for the first time.",
        "A rushed hello sounds like you want it to be over. A steady one sounds like you are glad to be there.",
        "",
        "## Example",
        "",
        "Rushed: “Hi, I’m SamOkoro, I’m in finance, yeah, nice to meet you.”",
        "Steady: “Hi. I’m Sam… Okoro. I look after the budgets here. And you?”",
        "A small gap before the name, and another between first name and last. That is what makes a name stick.",
        "",
        "## Try this",
        "",
        "- Breathe low before you say hello.",
        "- Leave a small gap before your name, and say it slower than the rest.",
        "- Add one plain line about what you do or why you are here.",
        "- End with a question. Then stop and listen.",
      ),
      exercises: [
        speak(
          "first-hello-neighbour",
          1,
          "A new neighbour stops you in the hallway. Say hello, give your name slowly, say how long you have lived there and one thing you like about the area, then ask them a question. About 30 seconds. Target: 130 to 160 words a minute.",
          45,
        ),
        speak(
          "first-hello-team",
          2,
          "It is your first day on a new team, and the meeting opens with introductions. Give your name, what you will be working on, and one thing you are looking forward to. About 30 seconds. Target: 130 to 160 words a minute.",
          45,
        ),
        speak(
          "first-hello-call",
          3,
          "You join a video call with a client you have never met. Open the call: greet them, say your name and your role, and tell them in two sentences what the call is for. About 30 seconds. Target: 130 to 160 words a minute.",
          45,
        ),
      ],
    },
    {
      slug: "big-introduce-yourself",
      title: "Introduce yourself",
      order: 4,
      isFree: true,
      body: md(
        "## Your challenge",
        "",
        "Introduce yourself for one minute, as if to a room of people you have not met.",
        "Cover three things: who you are, what you do with your days, and one thing you enjoy outside work.",
        "Use the whole unit: a low breath before you start, a short first sentence, your name said slowly, and a full stop at the end of every thought.",
        "",
        "## What passes",
        "",
        "We look at two scores, pace and pauses. Their average must be 60 or more.",
        "In plain words: stay close to 130 to 160 words a minute, and leave a clear pause between your sentences.",
        "If you miss, try again. Any passing take counts, and it opens Unit 2.",
      ),
      exercises: [
        speak(
          "big-introduce-yourself-take",
          1,
          "Introduce yourself for about one minute: who you are, what you do with your days, and one thing you enjoy outside work. Breathe low, start with a short sentence, and pause at every full stop. Passes when your pace and pauses scores average 60 or more.",
          75,
        ),
      ],
    },
  ],
};
