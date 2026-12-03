import type { FunnelDefinitionV2 } from "@speakup/shared";
import json from "./unmuted-v1-blocks.json";

/**
 * The Unmuted v1 block funnel (apps/funnel-blocks/src/funnels/unmuted-v1/definition.ts,
 * UNMUTED_V1) as JSON, theme included: what an admin pastes into the editor's JSON dialog. The
 * admin app never imports another app, so unmuted-v1-blocks.json is a copy, made by writing
 * `JSON.stringify(UNMUTED_V1, null, 2)` to it from a throwaway funnel-blocks test (then
 * prettier); make it again the same way when that definition changes. Tests only.
 */
export const UNMUTED_V1_JSON: string = JSON.stringify(json, null, 2);

/** The same funnel, parsed (a fresh copy each time, so a test may change it). */
export const unmutedV1 = (): FunnelDefinitionV2 =>
  JSON.parse(UNMUTED_V1_JSON) as FunnelDefinitionV2;
