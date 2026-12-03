/**
 * Path unit 3: Pauses and punctuation. Holds the unit's new lessons and its big lesson; the unit's reused
 * lessons stay in their Library courses. How to write it: the guide at the top of
 * `check-unit.ts`. Slugs, targets and the big exercise come from `PATH_UNITS` in
 * `@speakup/shared`.
 */
import { md, read, speak, type SeedCourse } from "../seed-data.js";

/** Said in every read-aloud prompt of a punctuation lesson: the drill's number and its limit. */
const MARKS_MEASURED =
  "We check how many commas and full stops got a pause you can hear. Aim for 7 out of 10.";

/** The hesitations drill's number and its limit. */
const STALLS_MEASURED =
  "We count the stops in the middle of a phrase. Aim for no more than two a minute.";

export const unit3: SeedCourse = {
  slug: "path-unit-3",
  title: "Unit 3 · Pauses and punctuation",
  summary: "Let commas and full stops do their work, and pause before the point that matters.",
  order: 103,
  lessons: [
    {
      slug: "comma-and-full-stop",
      title: "Comma, full stop",
      order: 1,
      isFree: false,
      body: md(
        "## Why it matters",
        "",
        "A comma says “there is more”. A full stop says “that thought is finished”.",
        "If both get the same pause, your listener cannot hear where one thought ends.",
        "Two lengths of silence fix that.",
        "",
        "## Example",
        "",
        "Run together: “We tested it on Monday it failed on Tuesday and we fixed it by Friday.”",
        "Marked: “We tested it on Monday. (one, two) It failed on Tuesday, (one) and we fixed it by Friday.”",
        "The words are the same. Now you can hear two thoughts.",
        "",
        "## Try this",
        "",
        "- At a comma, count “one” in your head. Keep your voice up.",
        "- At a full stop, let your voice drop, then count “one, two”.",
        "- Do not start the next sentence until the count is done.",
      ),
      exercises: [
        read(
          "comma-and-full-stop-stops",
          1,
          `Round one: short sentences. Count “one, two” in your head at every full stop. ${MARKS_MEASURED}`,
          "The kettle is on. The window is open. Outside, the street is still quiet. I have ten " +
            "minutes before the day begins. I do not check my phone. I do not open my laptop. I " +
            "pour the tea, and I sit down. Nothing is urgent yet. That is the best part of the " +
            "morning.",
          45,
        ),
        read(
          "comma-and-full-stop-both",
          2,
          `Round two: commas join in. Count “one” at each comma and “one, two” at each full stop. ${MARKS_MEASURED}`,
          "On Saturdays, the market opens at eight. By nine, the best bread is gone. I buy " +
            "tomatoes, a bag of apples, and whatever fish looks fresh. The man at the cheese stall " +
            "knows my order, so he starts cutting before I ask. I always plan to spend ten minutes " +
            "there. I always stay an hour, and I never mind.",
          45,
        ),
        read(
          "comma-and-full-stop-long",
          3,
          `Round three: long sentences, where it is tempting to run on. Keep both counts, right to the last line. ${MARKS_MEASURED}`,
          "When you leave the station, turn left, walk past the pharmacy, and cross at the " +
            "lights. The street climbs a little, then bends to the right, and that is where most " +
            "people get lost. Do not follow the bend. Take the narrow lane beside the bakery, " +
            "which looks private, but is not. Our door is the green one, halfway down, with a " +
            "bicycle chained outside. If you reach the river, you have gone too far, so turn " +
            "around and call me.",
          60,
        ),
      ],
    },
    {
      slug: "pause-before-the-point",
      title: "Pause before the point",
      order: 2,
      isFree: false,
      body: md(
        "## Why it matters",
        "",
        "Say your key point at full speed, and it sounds like every other sentence.",
        "Stop for a beat just before it, and people look up.",
        "The silence tells them that the next words are the ones to keep.",
        "",
        "## Example",
        "",
        "Rushed: “We ran the survey and the top complaint was the waiting time.”",
        "Set up: “We ran the survey. One complaint came first. (pause) The waiting time.”",
        "The pause does the work of “listen to this”.",
        "",
        "## Try this",
        "",
        "- Find the one number, name or decision your listener must remember.",
        "- End the sentence before it, so a full stop sits in front of the point.",
        "- Stop there for a full beat. Then say the point slowly.",
        "- Do it once or twice in a talk. Before every line, it stops working.",
      ),
      exercises: [
        read(
          "pause-before-the-point-read",
          1,
          `Read this out loud. The very short sentences are the points: stop for a full beat before each one. ${MARKS_MEASURED}`,
          "We spent a month looking for a new office. We saw eleven places, and most of them " +
            "were fine. Only one felt right. The old print shop. It has high windows, a kitchen " +
            "that fits everyone, and a lease we can afford. There is one problem. Parking. There " +
            "are four spaces, and we have nine cars. So here is what I suggest. We take it, and " +
            "we share lifts.",
          60,
        ),
        speak(
          "pause-before-the-point-reveal",
          2,
          "Describe the best thing you bought this year without naming it: what it does and why you like it. Then stop for a full beat, and name it in your last sentence. Your pauses are scored.",
          45,
        ),
      ],
    },
    {
      slug: "pause-and-breathe",
      title: "Pause and breathe",
      order: 3,
      isFree: false,
      body: md(
        "## Why it matters",
        "",
        "A pause is where you take in air. Skip it, and you run out in the middle of a sentence.",
        "Then you stop in the wrong place, and it sounds as if you have lost your words.",
        "The same breath also fills the gap where an “um” would go.",
        "",
        "## Example",
        "",
        "Out of air: “I want to thank everyone who stayed late this week and, (gasp) um, especially the support team who…”",
        "Breathed: “I want to thank everyone who stayed late this week. (breath) Especially the support team.”",
        "",
        "## Try this",
        "",
        "- Finish the sentence, and close your mouth.",
        "- Breathe in low and quietly, into your belly.",
        "- Stay silent until you know how the next sentence starts.",
        "- One breath per sentence. If a sentence needs two, cut it in two.",
      ),
      exercises: [
        read(
          "pause-and-breathe-read",
          1,
          `Read this out loud, one breath per sentence. Breathe in at every full stop, and nowhere else. ${STALLS_MEASURED}`,
          "I learned to swim at thirty four. For years, I told people I simply did not like " +
            "water. That was not true. I was afraid of looking silly in front of strangers. Then " +
            "my daughter asked me to come in with her. I could not say no, so I signed up for " +
            "lessons. The first week, I held the wall. The second week, I let go. By the summer, " +
            "we were racing each other, and she was winning.",
          60,
        ),
        speak(
          "pause-and-breathe-steps",
          2,
          `Explain how to make your favourite breakfast, one step per sentence. Breathe in after each step, before you start the next. ${STALLS_MEASURED}`,
          60,
        ),
        speak(
          "pause-and-breathe-answer",
          3,
          `No time to prepare: what is one rule you would add at your workplace or in your home, and why? Breathe in before your first word, and breathe at each full stop where an “um” would go. ${STALLS_MEASURED}`,
          45,
        ),
      ],
    },
    {
      slug: "read-the-announcement",
      title: "Read the announcement",
      order: 4,
      isFree: false,
      body: md(
        "## Why it matters",
        "",
        "Someone hands you a notice and says, “Can you read this out?”",
        "The room hears it once. Nobody can scroll back to check the time or the place.",
        "A pause after each fact gives people a moment to store it.",
        "",
        "## Example",
        "",
        "Run together: “The coach leaves at eight from the main gate bring lunch and a coat we will be back by five.”",
        "Announced: “The coach leaves at eight, from the main gate. (pause) Bring lunch and a coat. (pause) We will be back by five.”",
        "",
        "## Try this",
        "",
        "- Read it silently first, and find every comma and full stop.",
        "- Give one fact per breath: the time, then the place, then what to do.",
        "- At each full stop, look up at the room while you count “one, two”.",
        "- Say times and places slower than the rest.",
      ),
      exercises: [
        read(
          "read-the-announcement-building",
          1,
          `Monday meeting, twenty colleagues, and you are asked to read out this notice. Pause after every time and every place. ${MARKS_MEASURED}`,
          "Good morning, everyone. I have a short notice from the building team. This Thursday, " +
            "the lifts will be out of service from ten until two. If you have visitors, please " +
            "meet them in the lobby, and bring them up by the east stairs. Deliveries will go to " +
            "the back entrance, not the front desk. The lifts will be working again by two " +
            "thirty. If anything changes, I will let you know. Thank you.",
          60,
        ),
        read(
          "read-the-announcement-dinner",
          2,
          `A birthday dinner, sixty guests, and the room is noisy. Read the plan for the evening. Wait a full beat after the first question before you go on. ${MARKS_MEASURED}`,
          "Can I have your attention for a moment, please? Thank you. Dinner will be served in " +
            "about ten minutes, in the room on your left. There are name cards on the tables, so " +
            "please find your seat. After the main course, Daniel's sister will say a few words. " +
            "Then there is cake, there is music, and the dance floor is open until midnight. One " +
            "last thing. The taxis are booked for half past twelve, from the front gate.",
          60,
        ),
        speak(
          "read-the-announcement-yours",
          3,
          "Now make your own. Announce a change to a room of people, real or invented: what is changing, when, and what they should do. Three or four short sentences, with a pause after each fact. Your pauses are scored.",
          45,
        ),
      ],
    },
    {
      slug: "big-pause-at-every-mark",
      title: "Pause at every mark",
      order: 5,
      isFree: false,
      body: md(
        "## Your challenge",
        "",
        "Read one passage out loud, start to finish, and let every comma and full stop be heard.",
        "Take a short pause at each comma. Take a longer one, with a breath, at each full stop. Leave a full beat before the last sentence.",
        "You have 90 seconds, and a calm reading takes about 70. There is no reason to hurry.",
        "",
        "## What passes",
        "",
        "A pauses score of 70 or more out of 100.",
        "In plain words: you stop at most of the marks, your pauses fall at commas and full stops and not in the middle of a phrase, and you do not run one sentence into the next.",
        "If you miss, read the report and try again. You can take it as many times as you like.",
      ),
      exercises: [
        read(
          "big-pause-at-every-mark-take",
          1,
          "Read the passage out loud. Pause briefly at every comma and longer at every full stop, and leave a full beat before the last sentence. You pass with a pauses score of 70 or more.",
          "Before the town wakes up, the harbour belongs to the fishermen. They arrive in the " +
            "dark, one by one, and nobody says much. The boats are checked, the nets are folded, " +
            "and the engines cough into life. Then, for a minute or two, everything stops. The " +
            "men stand on the quay, hands around their coffee, and they look at the sky. They are " +
            "not admiring it. They are reading it. A red edge on the clouds means wind by noon, " +
            "so they will stay close to the shore. A flat grey morning means a long day, far out, " +
            "and a late return. No one votes, and no one argues. The oldest man nods, once, and " +
            "they go. I have watched this for years, and I still cannot tell you what he sees.",
          90,
        ),
      ],
    },
  ],
};
