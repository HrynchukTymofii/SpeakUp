/**
 * Path unit 2: Fillers into pauses. Holds the unit's new lessons and its big lesson; the unit's reused
 * lessons stay in their Library courses. How to write it: the guide at the top of
 * `check-unit.ts`. Slugs, targets and the big exercise come from `PATH_UNITS` in
 * `@speakup/shared`.
 */
import { md, read, speak, type SeedCourse } from "../seed-data.js";

export const unit2: SeedCourse = {
  slug: "path-unit-2",
  title: "Unit 2 · Fillers into pauses",
  summary: "Hear your filler words, then swap each one for a short, silent pause.",
  order: 102,
  lessons: [
    // Drill: one skill, three rounds, each longer under the same limit.
    {
      slug: "catch-your-fillers",
      title: "Catch your fillers",
      order: 1,
      isFree: false,
      body: md(
        "## Why it matters",
        "",
        "You cannot drop a habit you do not hear. Most people have one or two favourite fillers and no idea how often they use them.",
        "This drill is short on purpose. You speak, you look at the count, you go again. Each round is a little longer, and the limit stays the same.",
        "",
        "## Example",
        "",
        "First take: “So, my commute is, um, about forty minutes, and, like, I usually take the tram.”",
        "Second take: “My commute is about forty minutes. (pause) I usually take the tram.”",
        "Three fillers, then none. The only changes are a full stop and a closed mouth.",
        "",
        "## Try this",
        "",
        "- After each take, check which filler you used most. That is the one to hunt.",
        "- Speak in short sentences. Fillers hide in long ones.",
        "- When you feel one coming, close your lips. A closed mouth cannot say “um”.",
        "- Slow down by a notch. The count drops when the pace does.",
      ),
      exercises: [
        speak(
          "catch-your-fillers-commute",
          1,
          "Round 1, 30 seconds. Describe how you get to work or school, step by step. We count your fillers. Target: no more than 2 a minute, so one at most in this round.",
          45,
        ),
        speak(
          "catch-your-fillers-breakfast",
          2,
          "Round 2, 45 seconds. Explain how to make your usual breakfast to someone who has never made it. Same target: no more than 2 fillers a minute.",
          60,
        ),
        speak(
          "catch-your-fillers-phone",
          3,
          "Round 3, a full minute. Talk about the app you use most on your phone and what you use it for. Still no more than 2 fillers a minute, so two in the whole take.",
          75,
        ),
      ],
    },
    // New skill: the clean first two seconds of a sentence.
    {
      slug: "start-clean",
      title: "Start clean",
      order: 2,
      isFree: false,
      body: md(
        "## Why it matters",
        "",
        "Most fillers sit in the first two seconds of a sentence. Your mouth has started and your thought has not, so out comes “so, um, basically”.",
        "Listeners judge a sentence by how it opens. A clean start sounds prepared, even when you are not.",
        "",
        "## Example",
        "",
        "Filled: “So, um, yeah, basically the delivery is going to be late.”",
        "Clean: “The delivery is going to be late.”",
        "The clean version starts on its subject. Nothing was lost but the run-up.",
        "",
        "## Try this",
        "",
        "- Before you speak, choose your first three words in your head.",
        "- Take one low breath with your lips together.",
        "- Start on the subject or on the answer, never on “so” or “well”.",
        "- Do the same at the start of every new sentence, not only the first.",
      ),
      exercises: [
        read(
          "start-clean-train",
          1,
          "Read this aloud to feel what a clean start is like. Every sentence begins on its subject. Close your lips at each full stop, then start the next one with no run-up. Target: no more than 2 fillers a minute.",
          "The train leaves at seven. I need to be at the station by ten to. My bag is packed, " +
            "and my ticket is on my phone. The journey takes three hours. I will read for the " +
            "first hour and work for the second. Lunch is at the other end. My sister is " +
            "meeting me on the platform. We have not seen each other since spring.",
          45,
        ),
        speak(
          "start-clean-season",
          2,
          "Which season do you like best, and why? Choose your first three words before you open your mouth, and begin on the answer. About 30 seconds. Target: no more than 2 fillers a minute.",
          45,
        ),
        speak(
          "start-clean-skill",
          3,
          "Name a skill you would like to learn and say how you would begin. Stop before every new sentence and start it clean. About 45 seconds. Target: no more than 2 fillers a minute.",
          60,
        ),
      ],
    },
    // Mix: the silent pause from this unit, placed at the breath points from unit 1.
    {
      slug: "think-then-speak",
      title: "Think, then speak",
      order: 3,
      isFree: false,
      body: md(
        "## Why it matters",
        "",
        "Dropping “um” leaves a gap. If the gap lands in the middle of a sentence, you still sound stuck.",
        "The same silence at a full stop sounds calm. So do your thinking there. It is the breath point you learned in Unit 1, with a job added.",
        "",
        "## Example",
        "",
        "Stuck: “I think the best option is… to… wait until Friday.”",
        "Planned: “I have an answer. (breath, one, two) We should wait until Friday.”",
        "Both lines hold the same amount of silence. Only the second one sounds sure.",
        "",
        "## Try this",
        "",
        "- End your sentence and close your mouth.",
        "- Breathe low and count a silent one, two.",
        "- In that gap, choose the whole next sentence.",
        "- Say it straight through to its full stop.",
        "- Keep sentences short. A short sentence is easy to hold in your head.",
      ),
      exercises: [
        read(
          "think-then-speak-dinner",
          1,
          "Read this aloud. Count a silent one, two at each full stop, then say the next sentence in one go. We count hesitations: the silences inside a phrase. Target: no more than 2 a minute.",
          "I am cooking for six on Friday. The menu is simple. We start with soup, because it " +
            "can be made the day before. The main course is roast chicken with lemon and " +
            "potatoes. Dessert comes from the bakery on the corner. I will shop on Thursday " +
            "evening. The table needs two extra chairs. Everything else is ready.",
          45,
        ),
        speak(
          "think-then-speak-object",
          2,
          "Pick an object within reach and describe it: what it is, what it looks like, where you got it. One short sentence at a time, with a silent count of two between them. About 40 seconds. Target: no more than 2 hesitations a minute.",
          60,
        ),
        speak(
          "think-then-speak-decision",
          3,
          "Talk about a small decision you made this week and why you made it. Do your thinking at the full stops, never inside a sentence. About 45 seconds. Target: no more than 2 hesitations a minute.",
          60,
        ),
      ],
    },
    // Real scene: an unplanned question, at work and outside it.
    {
      slug: "answer-on-the-spot",
      title: "Answer on the spot",
      order: 4,
      isFree: false,
      body: md(
        "## Why it matters",
        "",
        "A question you did not expect is where fillers come back. Everyone is looking at you, so you start making sound before you have an answer.",
        "Two seconds of silence feels long to you. To the room it looks like you are taking the question seriously.",
        "",
        "## Example",
        "",
        "The question: “When can we launch?”",
        "Filled: “Um, so, I mean, it kind of depends, like, on testing…”",
        "Clean: (two seconds) “We can launch in three weeks. Testing ends on the tenth, and we need one week after that.”",
        "The clean answer borrows its first words from the question. Your mouth has something to say while the thought arrives.",
        "",
        "## Try this",
        "",
        "- Hear the whole question. Close your mouth. Count one, two.",
        "- Start with the question’s own words: “We can launch…”, “The biggest risk is…”.",
        "- Give the answer in one sentence, then one reason.",
        "- Stop. Do not fill the silence after your answer either.",
      ),
      exercises: [
        speak(
          "answer-on-the-spot-meeting",
          1,
          "You are in a team meeting and someone turns to you: “What is slowing you down most this week?” Wait two seconds, start with the question’s own words, then give one answer and one reason. About 30 seconds. Target: no more than 2 fillers a minute.",
          45,
        ),
        speak(
          "answer-on-the-spot-visitor",
          2,
          "A visitor stops you in the street: “What is the one thing I should see in this town?” Pause first. Name one place, say why, and tell them how to get there. About 30 seconds. Target: no more than 2 fillers a minute.",
          45,
        ),
        speak(
          "answer-on-the-spot-interview",
          3,
          "An interviewer asks: “Tell me about a mistake you learned from.” Take your two seconds. Then say what happened and what you do differently now. About 45 seconds. Target: no more than 2 fillers a minute.",
          60,
        ),
      ],
    },
    {
      slug: "big-one-minute-clean",
      title: "One minute, clean",
      order: 5,
      isFree: false,
      body: md(
        "## Your challenge",
        "",
        "Speak for one minute about a place you know well: a street, a kitchen, the town you grew up in.",
        "No script. Use what this unit gave you: start each sentence clean, think at the full stops, and when a filler is on its way, close your mouth and count to two.",
        "Silence is allowed. “Um” is what we count.",
        "",
        "## What passes",
        "",
        "One score decides it: fillers. You need 80 or more.",
        "In plain words, that is about three fillers in the whole minute. Pauses cost you nothing.",
        "If you miss, try again. Any passing take counts, and it opens Unit 3.",
      ),
      exercises: [
        speak(
          "big-one-minute-clean-take",
          1,
          "Talk for one minute about a place you know well: what it looks like, what happens there, and why it matters to you. Pause instead of filling. Passes when your fillers score is 80 or more, about three fillers in the whole minute.",
          75,
        ),
      ],
    },
  ],
};
