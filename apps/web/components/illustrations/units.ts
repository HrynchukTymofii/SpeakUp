import type { ComponentType } from "react";
import type { IllustrationProps } from "./types";
import { Unit1Baseline } from "./unit-1-baseline";
import { Unit2Fillers } from "./unit-2-fillers";
import { Unit3Pauses } from "./unit-3-pauses";
import { Unit4Pace } from "./unit-4-pace";
import { Unit5Voice } from "./unit-5-voice";
import { Unit6Structure } from "./unit-6-structure";
import { Unit7Story } from "./unit-7-story";
import { Unit8Words } from "./unit-8-words";

/**
 * The picture for each Path unit, keyed by the unit's number (1..8). Every unit picture is drawn on
 * a 120 × 120 canvas, so one can be replaced by swapping its file and keeping the export name.
 */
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
