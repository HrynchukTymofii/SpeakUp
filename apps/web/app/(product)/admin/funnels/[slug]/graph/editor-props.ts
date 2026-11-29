import type { FunnelDefinitionV2 } from "@speakup/shared";

/**
 * What every part of the graph editor takes (the canvas, the inspector, question settings,
 * the screen pop-up, the template picker). The page owns the definition and the selection; each part is
 * controlled: it shows `definition` and reports every edit as a whole new definition.
 */
export type GraphEditorProps = {
  definition: FunnelDefinitionV2;
  onChange: (definition: FunnelDefinitionV2) => void;
  /** The screen being edited, if any. */
  selectedId: string | null;
  onSelect: (id: string | null) => void;
};
