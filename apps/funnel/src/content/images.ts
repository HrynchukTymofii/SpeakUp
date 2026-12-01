/** Which pictures each screen shows (design sources), used by screens and for prefetching one screen ahead. */
import { optsOf } from "./quiz.ts";
import type { Answers, Gender, Goal, ScreenId } from "../lib/quiz/types.ts";

export const PORTRAIT: Record<Gender, string> = {
  man: "/img/people/p-man-mid.webp?v=2",
  woman: "/img/people/p-woman-blonde-mid.webp?v=2",
};

/** "You" portrait. No neutral portrait exists: default to the woman (HANDOFF). */
export const youPortrait = (a: Answers) => PORTRAIT[a.Q1 ?? "woman"];

const SCENE = {
  meeting: [
    "/img/scenes/meeting-pos.webp",
    "A woman making her point at a meeting table while two colleagues listen",
  ],
  call: ["/img/scenes/call-man-pos.webp", "A man smiling and talking on a video call"],
  flip: [
    "/img/scenes/flipchart-woman.webp",
    "A woman presenting at a flipchart to an engaged team",
  ],
  stage: ["/img/scenes/presenter-man.webp", "A man presenting on stage with a microphone"],
  coffee: ["/img/scenes/coffee-pos.webp", "Two people laughing over coffee"],
  group: ["/img/scenes/group-man.webp", "A young man telling a story to laughing friends"],
  podium: ["/img/scenes/podium-woman.webp", "A woman speaking from a podium to a warm audience"],
} as const;

const I1_MAP: Record<Goal, Record<Gender, keyof typeof SCENE>> = {
  work: { woman: "meeting", man: "call" },
  interview: { woman: "meeting", man: "call" },
  presentation: { woman: "flip", man: "stage" },
  english: { woman: "meeting", man: "call" },
  friends: { woman: "coffee", man: "group" },
  dates: { woman: "coffee", man: "coffee" },
  confidence: { woman: "podium", man: "stage" },
};

export function i1Scene(a: Answers): readonly [string, string] {
  return SCENE[I1_MAP[a.Q3 ?? "presentation"][a.Q1 ?? "woman"]];
}

export const I4_VARIANTS = {
  listen: {
    scene: "/img/scenes/meeting-pos.webp",
    alt: "A woman making her point at a meeting table while colleagues listen",
    badge: "hand-to-ear",
  },
  talk: {
    scene: "/img/scenes/group-man.webp",
    alt: "A young man telling a story while friends laugh",
    badge: "megaphone",
  },
  depends: {
    scene: "/img/scenes/coffee-pos.webp",
    alt: "Two people laughing over coffee",
    badge: "masks",
  },
} as const;

export function i8Kind(a: Answers): "nervous" | "excited" | "calm" {
  return a.Q18 === "very" || a.Q18 === "out" ? "nervous" : a.Q18 === "excited" ? "excited" : "calm";
}

export const I8_VARIANTS = {
  nervous: {
    scene: "/img/scenes/phone-woman-neg.webp",
    alt: "A woman looking tense during a phone call",
    badge: "lungs",
  },
  excited: {
    scene: "/img/scenes/phone-woman-pos.webp",
    alt: "A woman smiling and talking on the phone",
    badge: "bubble-star",
  },
  calm: {
    scene: "/img/scenes/phone-woman-pos.webp",
    alt: "A woman smiling and talking on the phone",
    badge: "bubble-check",
  },
} as const;

const o = (n: string) => `/img/objects/${n}.webp`;

/** Images a screen will show with these answers. Unknown answers → every variant (cheap: one screen ahead). */
export function imagesFor(id: ScreenId, a: Answers): string[] {
  const objs = optsOf(id, a)
    .map((x) => x.img)
    .filter(
      (x): x is string =>
        !!x &&
        !["palm", "question", "dots", "ff", "trend", "eyeSlash", "loop", "dashed"].includes(x),
    )
    .map(o);
  switch (id) {
    case "Q1":
      return [PORTRAIT.man, PORTRAIT.woman];
    case "I1":
      return [i1Scene(a)[0]];
    case "I2":
      return [o("cue-cards"), o("mouth-waves")];
    case "Q7":
      return ["/img/scenes/group-man.webp", ...objs];
    case "I4": {
      const v = a.Q7 as keyof typeof I4_VARIANTS | undefined;
      const list = v && I4_VARIANTS[v] ? [I4_VARIANTS[v]] : Object.values(I4_VARIANTS);
      return list.flatMap((x) => [x.scene, o(x.badge)]);
    }
    case "Q11":
      return ["/img/scenes/meeting-neg.webp"];
    case "I5":
      return [o("hourglass"), o("megaphone"), o("trophy")];
    case "Q13":
      return ["/img/people/p-woman-young.webp?v=2"];
    case "I6":
      return [o("larynx"), o("mouth-waves"), o("ear-waves")];
    case "I8": {
      const list = a.Q18 ? [I8_VARIANTS[i8Kind(a)]] : Object.values(I8_VARIANTS);
      return list.flatMap((x) => [x.scene, o(x.badge)]);
    }
    case "I9":
      return [o("bubble-dots"), o("target")];
    case "LOAD":
      return [o("book-sound")];
    case "EMAIL":
      return [PORTRAIT[a.Q1 ?? "woman"], o("padlock-open")];
    case "CONSENT":
      return [o("paper-plane")];
    case "RESULT":
      return [PORTRAIT[a.Q1 ?? "woman"], o("book-sound")];
    case "PLAN":
      return [o("target")];
    default:
      return objs;
  }
}
