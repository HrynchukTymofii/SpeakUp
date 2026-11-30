import { create } from "zustand";

/**
 * Which way the last navigation went, so the next step slides in from the right (forward) or the
 * left (back). Set in the click handlers; not persisted (it only matters for the next animation).
 */
export const useSlideDirection = create<{
  dir: "forward" | "back";
  set: (dir: "forward" | "back") => void;
}>((set) => ({ dir: "forward", set: (dir) => set({ dir }) }));
