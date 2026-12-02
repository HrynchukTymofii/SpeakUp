import type { CUSTOM_BLOCKS, FunnelAnswerValue } from "@speakup/shared";
import { describe, expect, expectTypeOf, it } from "vitest";
import {
  customBlocks,
  type CustomBlockComponents,
  type CustomBlockProps,
  type SystemScreenProps,
} from "./index";

describe("custom block contract", () => {
  it("has a component slot for every custom block, none filled yet", () => {
    expectTypeOf<keyof CustomBlockComponents>().toEqualTypeOf<keyof typeof CUSTOM_BLOCKS>();
    expect(Object.keys(customBlocks)).toEqual([]);
  });

  it("gives each component its own props, checked by its schema, and the session", () => {
    expectTypeOf<CustomBlockProps<"minutes_dials">["props"]["minutes"]>().toEqualTypeOf<number[]>();
    expectTypeOf<CustomBlockProps<"science_quote">["props"]["from"]>().toEqualTypeOf<string>();
    expectTypeOf<CustomBlockProps<"friend_says">["setAnswer"]>().toEqualTypeOf<
      (key: string, value: FunnelAnswerValue | undefined) => void
    >();
    expectTypeOf<SystemScreenProps["next"]>().toEqualTypeOf<(exit?: string) => void>();
  });
});
