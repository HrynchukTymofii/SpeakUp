import type { FunnelBlock, FunnelBlockType, RowBlock, StackBlock } from "@speakup/shared";
import type { ComponentType } from "react";
import { RADIUS_PX } from "../core/theme";
import s from "./blocks.module.css";
import { boxProps, colorVar, cx, toneVars } from "./context";
import { ChartView } from "./Chart";
import { ButtonView, HeadingView, ImageView, SpacerView, TextView, VideoView } from "./content";
import { CustomView } from "./Custom";
import { InputView } from "./Input";
import { OptionsView } from "./Options";
import { ProgressView } from "./Progress";

/**
 * One component per block type. The map's type lists every FunnelBlockType, so a block type
 * added to the schema doesn't compile here until it can be drawn.
 */

type BlockComponents = {
  [T in FunnelBlockType]: ComponentType<{ block: Extract<FunnelBlock, { type: T }> }>;
};

const ROW_ALIGN = { start: "flex-start", center: "center", end: "flex-end", stretch: "stretch" };
const ROW_JUSTIFY = {
  start: "flex-start",
  center: "center",
  end: "flex-end",
  between: "space-between",
};

/**
 * Blocks side by side. On a phone they stack unless `stackOnMobile` is false; `fullBleed` runs
 * edge to edge past the screen's padding; `expandOnDesktop` widens past the column.
 */
function RowView({ block }: { block: RowBlock }) {
  return (
    <div
      className={cx(
        s.row,
        block.stackOnMobile !== false && s.stackOnMobile,
        block.fullBleed && s.fullBleed,
        block.expandOnDesktop && s.expandOnDesktop,
        block.wrap && s.wrap,
      )}
      {...boxProps(block, {
        gap: block.gap === undefined ? undefined : `${block.gap}px`,
        alignItems: block.align && ROW_ALIGN[block.align],
        justifyContent: block.justify && ROW_JUSTIFY[block.justify],
      })}
    >
      <Blocks blocks={block.blocks} />
    </div>
  );
}

/**
 * Blocks one under another. With a background it is a card, its text toned for it; without one
 * it is transparent and its text keeps the tone of what it sits on.
 */
function StackView({ block }: { block: StackBlock }) {
  const { background, radius } = block;
  return (
    <div
      className={cx(s.stack, background && s.card, block.border && s.bordered)}
      {...boxProps(block, {
        // No background: a transparent box that keeps the tone of what it sits on.
        ...(background && toneVars(background)),
        gap: block.gap === undefined ? undefined : `${block.gap}px`,
        backgroundColor: background && colorVar(background),
        color: background && "var(--fb-on)",
        borderRadius: radius && `${RADIUS_PX[radius]}px`,
      })}
    >
      <Blocks blocks={block.blocks} />
    </div>
  );
}

export const BLOCK_COMPONENTS: BlockComponents = {
  heading: HeadingView,
  text: TextView,
  image: ImageView,
  video: VideoView,
  button: ButtonView,
  options: OptionsView,
  input: InputView,
  chart: ChartView,
  progress: ProgressView,
  spacer: SpacerView,
  custom: CustomView,
  row: RowView,
  stack: StackView,
};

/** One block, drawn by its type's component. */
export function Block({ block }: { block: FunnelBlock }) {
  // The map pairs each type with its component, which TypeScript can't follow through a union.
  const Component = BLOCK_COMPONENTS[block.type] as ComponentType<{ block: FunnelBlock }>;
  return <Component block={block} />;
}

/** Blocks in order (a screen's, a row's or a card's). */
export function Blocks({ blocks }: { blocks: readonly FunnelBlock[] }) {
  return (
    <>
      {blocks.map((block) => (
        <Block key={block.id} block={block} />
      ))}
    </>
  );
}
