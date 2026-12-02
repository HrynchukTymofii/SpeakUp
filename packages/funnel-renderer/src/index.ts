// Public entry point of @speakup/funnel-renderer: the pure core, then the blocks, the block
// screen and the player. Custom block components live behind "@speakup/funnel-renderer/custom".
export * from "./core/graph";
export * from "./core/theme";
export * from "./core/text";
export * from "./core/markup";
export * from "./core/Inline";
export * from "./core/walk";
export * from "./core/session";
export { Block, Blocks, BLOCK_COMPONENTS } from "./blocks/index";
export { LineIcon, type BlockIcon } from "./blocks/icons";
export { prefersReducedMotion, toneVars, useReducedMotion } from "./blocks/context";
export { EMAIL_PATTERN } from "./blocks/Input";
export {
  BlockScreen,
  screenComplete,
  type BlockScreenProps,
  type BlockScreenSubmission,
} from "./screen/BlockScreen";
export { LEAVE_MS, Player, type PlayerProps } from "./player/Player";
export {
  createPlayerStore,
  memoryStorage,
  type PlayerSnapshot,
  type PlayerStore,
  type PlayerStoreOptions,
  type SessionStorage,
} from "./player/store";
