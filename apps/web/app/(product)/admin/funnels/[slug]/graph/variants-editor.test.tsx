// @vitest-environment jsdom
import { FUNNEL_TEMPLATE_IDS, FUNNEL_TEMPLATES, type FunnelDefinitionV2 } from "@speakup/shared";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { testFunnel } from "./graph-test-funnel";
import { SLOTS } from "./screen-inspector";
import { VariantsEditor } from "./variants-editor";

function setup(selectedId: string | null, definition: FunnelDefinitionV2 = testFunnel()) {
  const onChange = vi.fn<(def: FunnelDefinitionV2) => void>();
  const onPreviewVariant = vi.fn<(id: string | null) => void>();
  function Host() {
    const [def, setDef] = useState(definition);
    const [preview, setPreview] = useState<string | null>(null);
    return (
      <VariantsEditor
        definition={def}
        onChange={(next) => {
          setDef(next);
          onChange(next);
        }}
        selectedId={selectedId}
        onSelect={() => {}}
        previewVariant={preview}
        onPreviewVariant={(id) => {
          setPreview(id);
          onPreviewVariant(id);
        }}
      />
    );
  }
  render(<Host />);
  const variants = () => onChange.mock.lastCall?.[0].nodes[selectedId ?? ""]?.variants;
  return { onChange, onPreviewVariant, variants, user: userEvent.setup() };
}

const variant = (n: number) => screen.getByRole("group", { name: `Variant ${n}` });

describe("VariantsEditor", () => {
  it("shows a variant's rule and what it changes", () => {
    setup("intro");
    const first = variant(1);
    expect(within(first).getByRole("textbox", { name: "Variant id" })).toHaveValue("pitch");
    expect(within(first).getByRole("combobox", { name: "Answer" })).toHaveDisplayValue("Goal");
    expect(within(first).getByRole("combobox", { name: "Comparison" })).toHaveDisplayValue("is");
    expect(within(first).getByRole("combobox", { name: "Value" })).toHaveDisplayValue(
      "Pitching (investors, clients, demo day)",
    );
    expect(within(first).getByRole("checkbox", { name: "Change heading" })).toBeChecked();
    expect(within(first).getByRole("textbox", { name: "Heading" })).toHaveValue("Pitch time");
    expect(within(first).getByRole("checkbox", { name: "Change body" })).not.toBeChecked();
  });

  it("edits the slots a variant changes", async () => {
    const { variants, user } = setup("intro");
    const first = variant(1);
    const heading = within(first).getByRole("textbox", { name: "Heading" });
    await user.clear(heading);
    await user.type(heading, "Pitch day");
    expect(variants()?.[0]?.content).toEqual({ heading: "Pitch day" });

    // A slot switched on starts from the screen's own copy.
    await user.click(within(first).getByRole("checkbox", { name: "Change body" }));
    expect(variants()?.[0]?.content).toEqual({
      heading: "Pitch day",
      body: "A short check first.",
    });
    await user.click(within(first).getByRole("checkbox", { name: "Change heading" }));
    expect(variants()?.[0]?.content).toEqual({ body: "A short check first." });
  });

  it("needs a variant to change something", async () => {
    const { onChange, user } = setup("intro");
    await user.click(within(variant(1)).getByRole("checkbox", { name: "Change heading" }));
    expect(within(variant(1)).getByText("A variant changes at least one thing")).toBeVisible();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("builds the rule from earlier questions", async () => {
    const { variants, user } = setup("intro");
    const first = variant(1);
    // Only fields an earlier screen saves are offered: `goal` (the `where` question saves nothing).
    const answer = within(first).getByRole("combobox", { name: "Answer" });
    expect(
      within(answer)
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toEqual(["Goal"]);

    await user.selectOptions(within(first).getByRole("combobox", { name: "Value" }), "meetings");
    expect(variants()?.[0]?.when).toEqual({ answer: "goal", op: "equals", value: "meetings" });

    await user.selectOptions(
      within(first).getByRole("combobox", { name: "Comparison" }),
      "is answered",
    );
    expect(variants()?.[0]?.when).toEqual({ answer: "goal", op: "answered" });
    expect(within(first).queryByRole("combobox", { name: "Value" })).toBeNull();

    await user.click(within(first).getByRole("button", { name: "Add condition" }));
    expect(variants()?.[0]?.when).toEqual({
      all: [
        { answer: "goal", op: "answered" },
        { answer: "goal", op: "equals", value: "job-interviews" },
      ],
    });
    await user.click(within(first).getByRole("button", { name: "Remove condition 1" }));
    expect(variants()?.[0]?.when).toEqual({
      answer: "goal",
      op: "equals",
      value: "job-interviews",
    });
  });

  it("adds a variant, and removes it", async () => {
    const { onChange, variants, user } = setup("intro");
    await user.click(screen.getByRole("button", { name: "Add variant" }));
    expect(variants()?.[1]).toEqual({
      id: "variant",
      when: { answer: "goal", op: "answered" },
      content: { heading: "Let's start" },
    });

    await user.click(within(variant(2)).getByRole("button", { name: "Remove variant 2" }));
    await user.click(within(variant(1)).getByRole("button", { name: "Remove variant 1" }));
    // No variants left: the screen has none, not an empty list.
    expect(onChange.mock.lastCall?.[0].nodes.intro).not.toHaveProperty("variants");
    expect(screen.queryByRole("group", { name: "Variant 1" })).toBeNull();
  });

  it("checks the variant id", async () => {
    const { onChange, user } = setup("intro");
    const id = within(variant(1)).getByRole("textbox", { name: "Variant id" });
    await user.type(id, " X");
    expect(id).toHaveAccessibleDescription("Use lowercase letters, digits and -");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("switches the preview to a variant and back", async () => {
    const { onPreviewVariant, user } = setup("intro");
    const preview = within(variant(1)).getByRole("button", { name: "Preview variant 1" });
    expect(preview).toHaveAttribute("aria-pressed", "false");
    await user.click(preview);
    expect(onPreviewVariant).toHaveBeenLastCalledWith("pitch");
    expect(preview).toHaveAttribute("aria-pressed", "true");
    await user.click(preview);
    expect(onPreviewVariant).toHaveBeenLastCalledWith(null);
  });

  it("can't add a variant before any question saves an answer", () => {
    setup("goal");
    expect(screen.getByRole("button", { name: "Add variant" })).toBeDisabled();
    expect(screen.getByText(/needs an earlier question/)).toBeInTheDocument();
  });

  it("says when a screen has no copy to vary", () => {
    setup("paywall");
    expect(screen.getByText("This screen has no copy a variant could change.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Add variant" })).toBeNull();
  });

  it("offers exactly the slots each template lets a variant change", () => {
    for (const template of FUNNEL_TEMPLATE_IDS) {
      const editable = SLOTS[template].filter((slot) => slot.variant).map((slot) => slot.key);
      const allowed = Object.keys(FUNNEL_TEMPLATES[template].variantSchema.shape);
      expect(editable.sort(), template).toEqual(allowed.sort());
    }
  });
});
