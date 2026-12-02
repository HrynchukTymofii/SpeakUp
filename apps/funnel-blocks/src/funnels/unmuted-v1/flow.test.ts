import { nextScreen, startScreen } from "@speakup/funnel-renderer";
import { UNMUTED_KEYS as K } from "@speakup/funnel-renderer/custom";
import type { FunnelSessionAnswers } from "@speakup/shared";
import { describe, expect, it } from "vitest";
import { UNMUTED_V1, V1_SCREENS } from "./definition";

/**
 * The block definition walks the same screens as apps/funnel's v1 for the same answers. v1's order
 * and its one skip rule (logic.ts `visible`: quiet_cost unless "Never", quiet_never only then) are
 * copied here as of the port; the answer sets are those v1's flow.test.ts walks, plus every branch.
 */
const V1_ORDER = [
  "hero",
  "age",
  "situation",
  "difficulties",
  "science",
  "personality",
  "personality_fit",
  "q_write",
  "q_repeat",
  "q_fillers",
  "own_voice",
  "group",
  "talked_over",
  "quiet",
  "quiet_cost",
  "quiet_never",
  "native",
  "voice_now",
  "voice_perception",
  "voice_goal",
  "leaders",
  "leader_line",
  "minutes",
  "predict",
  "loader",
  "email",
  "plan",
  "commit",
  "paywall",
];

function v1Path(quiet: string): string[] {
  return V1_ORDER.filter((id) =>
    id === "quiet_cost" ? quiet !== "never" : id === "quiet_never" ? quiet === "never" : true,
  );
}

const V1_ID: Record<string, string> = Object.fromEntries(
  Object.entries(V1_SCREENS).flatMap(([v1, ids]) => ids.map((id) => [id, v1])),
);

/** The nodes a visitor with these answers goes through, start to end. */
function walk(answers: FunnelSessionAnswers): string[] {
  const path: string[] = [];
  let at = startScreen(UNMUTED_V1, { answers, path, splits: {} });
  while (at && path.length <= Object.keys(UNMUTED_V1.nodes).length) {
    path.push(at.id);
    at = nextScreen(UNMUTED_V1, at.id, { answers, path, splits: {} });
  }
  return path;
}

const visitor = (o: { gender: string; personality: string; quiet: string; leader: string }) => ({
  [K.gender]: o.gender,
  [K.personality]: o.personality,
  [K.quietCount]: o.quiet,
  [K.roleModel]: o.leader,
});

describe("Unmuted v1 flow, as blocks", () => {
  it.each([
    { gender: "man", personality: "extrovert", quiet: "never", leader: "jobs" },
    { gender: "woman", personality: "introvert", quiet: "lots", leader: "obama" },
    { gender: "woman", personality: "both", quiet: "1-3", leader: "nadella" },
    { gender: "man", personality: "both", quiet: "4-10", leader: "williams" },
  ])("visits v1's screens in v1's order: $gender, $personality, quiet $quiet", (o) => {
    expect(walk(visitor(o)).map((id) => V1_ID[id])).toEqual(v1Path(o.quiet));
  });

  it("asks age and situation in the gender's own screen", () => {
    const man = walk(
      visitor({ gender: "man", personality: "both", quiet: "lots", leader: "jobs" }),
    );
    const woman = walk(
      visitor({ gender: "woman", personality: "both", quiet: "lots", leader: "jobs" }),
    );
    expect(man.slice(0, 3)).toEqual(["hero", "age-man", "situation-man"]);
    expect(woman.slice(0, 3)).toEqual(["hero", "age-woman", "situation-woman"]);
  });

  it("stops where v1 waits for an answer that picks the way on", () => {
    expect(walk({})).toEqual(["hero"]);
  });
});
