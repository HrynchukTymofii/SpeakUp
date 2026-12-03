import type { ComponentType } from "react";
import { Unit1Baseline } from "./unit-1-baseline";
import { Unit2Fillers } from "./unit-2-fillers";
import { Unit3Pauses } from "./unit-3-pauses";
import { Unit4Pace } from "./unit-4-pace";
import { Unit5Voice } from "./unit-5-voice";
import { Unit6Structure } from "./unit-6-structure";
import { Unit7Story } from "./unit-7-story";
import { Unit8Words } from "./unit-8-words";

/**
 * What every illustration takes. Each picture is one file drawn on a 120 × 120 canvas with theme
 * tokens only, so a picture can be replaced by swapping its file and keeping the export name.
 */
export type IllustrationProps = {
  /** Width and height in px (the canvas is square). */
  size?: number;
  className?: string;
  /** Accessible name; without it the picture is decorative (hidden from screen readers). */
  label?: string;
};

/** The picture for each Path unit, keyed by the unit's number (1..8). */
export const UNIT_ILLUSTRATION: Record<number, ComponentType<IllustrationProps>> = {
  1: Unit1Baseline,
  2: Unit2Fillers,
  3: Unit3Pauses,
  4: Unit4Pace,
  5: Unit5Voice,
  6: Unit6Structure,
  7: Unit7Story,
  8: Unit8Words,
};
