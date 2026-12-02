import { CUSTOM_BLOCKS, type CustomBlock, type CustomBlockName } from "@speakup/shared";
import type { ComponentType } from "react";
import type { CustomBlockProps } from "../custom";
import { boxProps, useBlocks } from "./context";

/**
 * A custom block: the component the app (or the renderer's own registry) gives for its name,
 * with its props checked again by its CUSTOM_BLOCKS schema. A name with no component draws
 * nothing, so a funnel never breaks on a block the app doesn't ship.
 */
export function CustomView({ block }: { block: CustomBlock }) {
  const { custom, answers, setAnswer, submit, leave, sessionId, onEvent } = useBlocks();
  // Indexing the registry by a union of names gives a union of component types, which JSX can't
  // call; each component takes the props of its own name, which `parsed` is.
  const Component = custom[block.component] as
    ComponentType<CustomBlockProps<CustomBlockName>> | undefined;
  const parsed = CUSTOM_BLOCKS[block.component].safeParse(block.props);
  if (!Component || !parsed.success) return null;
  return (
    <div {...boxProps(block)}>
      <Component
        blockId={block.id}
        props={parsed.data}
        answers={answers}
        setAnswer={setAnswer}
        next={(exit) => (exit === undefined ? submit() : leave(exit))}
        sessionId={sessionId}
        onEvent={onEvent}
      />
    </div>
  );
}
