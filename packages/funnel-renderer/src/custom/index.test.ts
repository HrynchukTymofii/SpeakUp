import { CUSTOM_BLOCKS, type FunnelAnswerValue } from "@speakup/shared";
import { describe, expect, expectTypeOf, it } from "vitest";
import * as custom from "./index";
import {
  customBlocks,
  type CustomBlockComponents,
  type CustomBlockProps,
  type SystemScreenProps,
} from "./index";

describe("custom block contract", () => {
  it("has a component slot for every custom block", () => {
    expectTypeOf<keyof CustomBlockComponents>().toEqualTypeOf<keyof typeof CUSTOM_BLOCKS>();
  });

  it("every custom block id has a component", () => {
    expectTypeOf(customBlocks).toEqualTypeOf<CustomBlockComponents>();
    expect(Object.keys(customBlocks).sort()).toEqual(Object.keys(CUSTOM_BLOCKS).sort());
    for (const component of Object.values(customBlocks)) expect(component).toBeTypeOf("function");
  });

  it("gives each component its own props, checked by its schema, and the session", () => {
    expectTypeOf<CustomBlockProps<"minutes_dials">["props"]["minutes"]>().toEqualTypeOf<number[]>();
    expectTypeOf<CustomBlockProps<"science_quote">["props"]["from"]>().toEqualTypeOf<string>();
    expectTypeOf<CustomBlockProps<"friend_says">["setAnswer"]>().toEqualTypeOf<
      (key: string, value: FunnelAnswerValue | undefined) => void
    >();
    expectTypeOf<SystemScreenProps["next"]>().toEqualTypeOf<(exit?: string) => void>();
  });

  it("shares the Unmuted answer keys and profile logic with the app's system screens", () => {
    // One source of truth: the loader and paywall read the same keys the custom blocks do.
    expect(custom.UNMUTED_KEYS).toMatchObject({
      bigMoment: "big-moment",
      momentDate: "moment-date",
      replay: "l-replay",
      warmup: "l-warmup",
      practice: "l-practice",
    });
    const answers = custom.readAnswers({ [custom.UNMUTED_KEYS.voiceNow]: ["flat"] });
    expect(custom.archetype(answers)).toBe("monotone");
  });
});
