/**
 * Path unit 4: Pace. Holds the unit's new lessons and its big lesson; the unit's reused
 * lessons stay in their Library courses. How to write it: the guide at the top of
 * `check-unit.ts`. Slugs, targets and the big exercise come from `PATH_UNITS` in
 * `@speakup/shared`.
 */
import { md, read, speak, type SeedCourse } from "../seed-data.js";

/**
 * The pace bands the prompts name. They repeat the catalog's drill targets (`slow-lane` 100-130,
 * `one-minute-left` 130-170, the default 130-160 elsewhere): change both together.
 */
const SLOW_PACE = "We measure your pace. The target is 100 to 130 words a minute.";
const USUAL_PACE = "We measure your overall pace. The target is 130 to 160 words a minute.";
const BRISK_PACE = "We measure your pace. The target is 130 to 170 words a minute.";

export const unit4: SeedCourse = {
  slug: "path-unit-4",
  title: "Unit 4 · Pace",
  summary: "Slow down where it counts, move quickly through detail, and change gear on purpose.",
  order: 104,
  lessons: [
    {
      slug: "slow-lane",
      title: "The slow lane",
      order: 1,
      isFree: false,
      body: md(
        "## Why it matters",
        "",
        "Names, numbers, instructions and hard news need your slowest speed.",
        "Your listener is writing them down, or deciding how to feel about them.",
        "Most people believe they have slowed down when they have not. The right speed feels too slow from the inside.",
        "",
        "## Example",
        "",
        "Usual speed: “Your appointment is on the fourteenth at nine fifteen with Doctor Hale.” (three seconds)",
        "Slow lane: “Your appointment is on the fourteenth. At nine fifteen. With Doctor Hale.” (six seconds)",
        "",
        "## Try this",
        "",
        "- Finish every word. Say its last sound before you start the next one.",
        "- Stretch the word that matters, not all of them.",
        "- Hold each pause a little longer than feels polite.",
        "- Aim for 100 to 130 words a minute.",
      ),
      exercises: [
        read(
          "slow-lane-notes",
          1,
          `Round one: instructions for a house-sitter who is writing them down. Short sentences, one fact in each. ${SLOW_PACE}`,
          "Thank you for looking after the house. Here is what you need to know. The key is " +
            "under the blue pot, by the back door. The alarm code is four, seven, one, nine. The " +
            "cat eats twice a day, at eight and at six. Please water the tomatoes every evening. " +
            "The bins go out on Wednesday night. If anything goes wrong, call my sister, not me.",
          60,
        ),
        read(
          "slow-lane-news",
          2,
          `Round two: unwelcome news, in long sentences that pull you faster. Stay slow all the way to the end. ${SLOW_PACE}`,
          "I want to tell you about a change before you hear it from anyone else. From the first " +
            "of next month, training will move from Tuesday to Thursday evening, and we will " +
            "share the pitch with the under twelves. I know that Thursdays are harder for some " +
            "families, and I know that changes like this are tiring. Nothing about the team, the " +
            "coaches or the match days will be different. I asked for this move because the " +
            "children need the bigger pitch, and I believe that they will play better for it.",
          75,
        ),
        speak(
          "slow-lane-directions",
          3,
          `Round three: no text to hold you back. Give directions from your front door to the nearest shop, to someone who is writing them down. ${SLOW_PACE}`,
          45,
        ),
      ],
    },
    {
      slug: "speed-through-detail",
      title: "Speed through detail",
      order: 2,
      isFree: false,
      body: md(
        "## Why it matters",
        "",
        "Not every sentence deserves the same time.",
        "Background, lists and steps are the route to your point. If you say them at the speed of the point, the point gets lost.",
        "A quick, light run tells your listener: you do not need to hold on to this part.",
        "",
        "## Example",
        "",
        "Even: “I called the supplier, and then I emailed the warehouse, and then I checked the tracking page, and the order is arriving tomorrow.”",
        "Shaped: “I called the supplier, emailed the warehouse, checked the tracking page. (quick, one breath) The order arrives tomorrow. (slow)”",
        "",
        "## Try this",
        "",
        "- Sort it first: what must they remember, and what is only the route there?",
        "- Say the route in one breath. Quick is not mumbled: keep every word clear.",
        "- Stop. Then say the result at half the speed.",
        "- Across the whole take, stay between 130 and 160 words a minute.",
      ),
      exercises: [
        read(
          "speed-through-detail-read",
          1,
          `Read the two long lists quickly, one breath each. Read the short sentences slowly. ${USUAL_PACE}`,
          "The trip did not start well. We missed the first train, waited an hour for the " +
            "second, changed twice, lost a bag, found the bag, and reached the coast after dark. " +
            "Then we opened the door. The whole room looked out over the sea. The next morning we " +
            "swam before breakfast, walked to the lighthouse, ate lunch on the rocks, slept in " +
            "the sun, and forgot what day it was. I have one piece of advice. Go in September.",
          60,
        ),
        speak(
          "speed-through-detail-journey",
          2,
          `Tell us how you got to work, to class or to the shops today. Run through the steps of the journey quickly, then slow down for the one thing you noticed on the way. ${USUAL_PACE}`,
          60,
        ),
        speak(
          "speed-through-detail-verdict",
          3,
          `Sum up a film or series you watched recently. Go through the plot quickly, in two or three breaths. Then slow right down for your verdict: should we watch it? ${USUAL_PACE}`,
          45,
        ),
      ],
    },
    {
      slug: "three-gears",
      title: "Three gears",
      order: 3,
      isFree: false,
      body: md(
        "## Why it matters",
        "",
        "Most of us talk in one gear. With three, your listener can hear what kind of thing you are saying.",
        "Slow is for the point. Steady is for the reason. Quick is for the detail.",
        "The pauses from Unit 3 are where you change.",
        "",
        "## Example",
        "",
        "One gear: “We should move the launch because the help pages are not written and we need a week for the pages and two days for training so ten working days.”",
        "Three gears: “We should move the launch. (slow) The app works, but the help pages are not written. (steady) A week for the pages, two days for training, a day to test. (quick) Ten working days. (slow)”",
        "",
        "## Try this",
        "",
        "- Slow for what you want or what you found.",
        "- Steady for why.",
        "- Quick for steps, lists and examples.",
        "- Change gear only at a full stop: pause, then start the next sentence at the new speed.",
      ),
      exercises: [
        read(
          "three-gears-read",
          1,
          `Read this in three gears. Slow for the first sentence and the last two. Steady for the reasons. Quick for the list of things you would need. Pause at the full stop each time you change. ${USUAL_PACE}`,
          "I think we should turn the empty lot into a garden. Nobody uses it now, the council " +
            "has no plans for it, and three neighbours have already asked me about it. We would " +
            "need soil, seeds, a water tap, a few tools, a lock for the gate, and someone to hold " +
            "the key. None of that is expensive. Most of it can be borrowed. What we really need " +
            "is one free Saturday, and twenty people who are willing to get their hands dirty. So " +
            "here is my question. Will you come?",
          60,
        ),
        speak(
          "three-gears-recommend",
          2,
          `Recommend a place near where you live: a café, a park, a shop. Slow: name it. Steady: say why it is worth the trip. Quick: list what to order, see or do there. Slow: name it again. ${USUAL_PACE}`,
          60,
        ),
        speak(
          "three-gears-request",
          3,
          `Ask for something you really want: a day off, help with a chore, a quieter desk. Slow for the request, steady for the reason, quick for the practical details. Then pause, and repeat the request slowly. ${USUAL_PACE}`,
          60,
        ),
      ],
    },
    {
      slug: "one-minute-left",
      title: "One minute left",
      order: 4,
      isFree: false,
      body: md(
        "## Why it matters",
        "",
        "The meeting runs over, and the chair turns to you: “We have a minute. Go ahead.”",
        "The instinct is to keep everything and talk faster. Your listeners stop catching the words, and you sound rattled.",
        "Cut the content, and keep the air.",
        "",
        "## Example",
        "",
        "Crammed: “So-really-quickly-because-I-know-we-are-out-of-time-I-had-five-things-and-the-first-is…”",
        "Cut: “One thing. The venue is confirmed for the ninth. I need your guest lists by Friday.”",
        "",
        "## Try this",
        "",
        "- Say the one thing they must know, first.",
        "- Add one reason, and what you need from them.",
        "- Park the rest out loud: “The details are in my notes.”",
        "- Speak briskly, 130 to 170 words a minute, and keep a pause at each full stop.",
        "- Stop when you are done, even if there is time left.",
      ),
      exercises: [
        read(
          "one-minute-left-update",
          1,
          `The committee meeting has run over, and people are reaching for their coats. Read this update briskly, and keep a short pause at every full stop. ${BRISK_PACE}`,
          "I know we are short of time, so I will give you the one thing that matters. The " +
            "spring fair made four thousand pounds, which is double last year. That pays for the " +
            "new library shelves, with some left over. The reason is simple. We moved the fair " +
            "indoors, so the rain did not keep anyone away. I need one decision from this group " +
            "today. Do we book the hall again for next year? The price goes up after Friday. " +
            "Everything else is in the notes I sent this morning. Thank you.",
          60,
        ),
        speak(
          "one-minute-left-yours",
          2,
          `You planned five minutes on something you are working on, at work or at home. You now have one. Give the headline, one reason, and what you need from your listeners. Cut, do not rush. ${BRISK_PACE}`,
          60,
        ),
        speak(
          "one-minute-left-doorway",
          3,
          `Now half of that: people are already standing up. In 30 seconds, tell them the one thing to remember about a plan you have this month, and what you need from them. Then stop. ${BRISK_PACE}`,
          45,
        ),
      ],
    },
    {
      slug: "big-story-slow-where-it-matters",
      title: "A story, slow where it matters",
      order: 5,
      isFree: false,
      body: md(
        "## Your challenge",
        "",
        "Tell a true story about a first time: your first day in a job, your first time driving, your first night in a new city.",
        "You have 90 seconds. Use all three gears.",
        "Move quickly through how it started. Go steady while things unfold. Slow right down for the moment that mattered, and for your last sentence.",
        "Pause each time you change gear.",
        "",
        "## What passes",
        "",
        "Your pace score and your voice score must average 65 or more out of 100.",
        "Pace: your overall speed stays easy to follow, and you never race.",
        "Voice: you do not sound flat. Your speed and your tone change with the story.",
        "The story does not have to be dramatic. Only the way you tell it counts.",
      ),
      exercises: [
        speak(
          "big-story-slow-where-it-matters-take",
          1,
          "Tell a true story about a first time: a first day, a first drive, a first night somewhere new. Go quickly through the set-up, and slow right down for the moment that mattered and for your last sentence. You pass when your pace and voice scores average 65 or more.",
          90,
        ),
      ],
    },
  ],
};
