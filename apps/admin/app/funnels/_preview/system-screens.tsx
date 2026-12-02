"use client";

import type { SystemScreenProps, SystemScreens } from "@speakup/funnel-renderer/custom";
import { isBlockScreen, type FunnelScreenNodeDef } from "@speakup/shared";
import type { BlockFunnelDefinition } from "@speakup/funnel-renderer";
import { exitsOf } from "../[slug]/graph/model";
import { TemplatePlaceholder } from "./template-placeholder";

/**
 * A template screen in the test run: its placeholder, and one button per exit that leaves through
 * that exit, so an admin can walk every wire of the funnel. Nothing is asked or saved: the run
 * follows the wires, not the answers (routers and variations still read the answers given on block
 * screens).
 */
function TemplateScreen({ node, next }: SystemScreenProps) {
  // The player hands a system screen every screen that isn't a block screen: a template screen.
  const screenNode = node as FunnelScreenNodeDef;
  const exits = exitsOf(screenNode);
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 pt-5">
      <TemplatePlaceholder node={screenNode}>
        {exits.length > 0 ? (
          <div role="group" aria-label="Exits" className="flex flex-col gap-2">
            {exits.map((exit) => (
              <button
                key={exit.id}
                type="button"
                className="btn btn-primary min-h-11"
                onClick={() => next(exit.id)}
              >
                {exit.label}
              </button>
            ))}
          </div>
        ) : (
          <p className="text-sm font-semibold text-ink">The funnel ends here.</p>
        )}
      </TemplatePlaceholder>
    </div>
  );
}

/**
 * The player's system screens for a funnel: every template its screens use, drawn as
 * TemplateScreen (the player draws block screens itself).
 */
export function templateSystemScreens(definition: BlockFunnelDefinition): SystemScreens {
  const screens: SystemScreens = {};
  for (const node of Object.values(definition.nodes)) {
    if (!isBlockScreen(node)) screens[node.template] = TemplateScreen;
  }
  return screens;
}
