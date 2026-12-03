// @vitest-environment jsdom
import { DEFAULT_FUNNEL_THEME, type FunnelDefinitionV2 } from "@speakup/shared";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { blockFunnel, TEST_THEME } from "./block-test-funnel";
import { ThemeEditor } from "./theme-editor";

/** The panel over a definition held in state, as the editor holds it; `seen` gets every change. */
function Harness({
  initial,
  seen,
}: {
  initial: FunnelDefinitionV2;
  seen: (definition: FunnelDefinitionV2) => void;
}) {
  const [definition, setDefinition] = useState(initial);
  return (
    <ThemeEditor
      definition={definition}
      onChange={(next) => {
        seen(next);
        setDefinition(next);
      }}
      onClose={() => {}}
    />
  );
}

function renderPanel(initial: FunnelDefinitionV2 = blockFunnel()) {
  const seen = vi.fn<(definition: FunnelDefinitionV2) => void>();
  render(<Harness initial={initial} seen={seen} />);
  const last = () => seen.mock.lastCall?.[0];
  return { seen, last };
}

/** Types a new value over a field's old one. */
function setField(name: string, value: string) {
  fireEvent.change(screen.getByRole("textbox", { name }), { target: { value } });
}

describe("ThemeEditor", () => {
  it("writes an edited colour into the definition's theme at once", () => {
    const { last } = renderPanel();
    setField("Primary", "#0a3fb0");
    expect(last()?.theme).toEqual({
      ...TEST_THEME,
      colors: { ...TEST_THEME.colors, primary: "#0a3fb0" },
    });
    // The other parts of the funnel are untouched.
    expect(last()?.nodes).toEqual(blockFunnel().nodes);
  });

  it("sets the colour from the native picker too, as #RRGGBB", () => {
    const { last } = renderPanel();
    fireEvent.input(screen.getByLabelText("Pick Accent"), { target: { value: "#123456" } });
    expect(last()?.theme?.colors.accent).toBe("#123456");
    expect(screen.getByRole("textbox", { name: "Accent" })).toHaveValue("#123456");
  });

  it("marks a hard-to-read muted text with its contrast ratio and keeps it out of the definition", () => {
    const { seen } = renderPanel();
    setField("Muted text", "#B0B0B0");
    const field = screen.getByRole("textbox", { name: "Muted text" });
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(field).toHaveAccessibleDescription(
      /Muted text on Background has contrast 1\.\d\d:1; needs at least 4\.5:1/,
    );
    // Only the token that needs changing is marked.
    expect(screen.getByRole("textbox", { name: "Background" })).not.toHaveAttribute("aria-invalid");
    expect(seen).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent(/board keeps the last theme that passed/);
  });

  it("says inline when a colour isn't #RRGGBB, and applies it once it is", () => {
    const { seen, last } = renderPanel();
    setField("Border", "#12");
    const field = screen.getByRole("textbox", { name: "Border" });
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(field).toHaveAccessibleDescription("Use a colour in #RRGGBB form");
    expect(seen).not.toHaveBeenCalled();
    setField("Border", "#123456");
    expect(field).not.toHaveAttribute("aria-invalid");
    expect(last()?.theme?.colors.border).toBe("#123456");
  });

  it("keeps spacing to whole px from 0 to 64", () => {
    const { seen, last } = renderPanel();
    const gap = screen.getByRole("spinbutton", { name: "Gap between blocks (px)" });
    fireEvent.change(gap, { target: { value: "80" } });
    expect(gap).toHaveAttribute("aria-invalid", "true");
    expect(gap).toHaveAccessibleDescription("Use a whole number of px from 0 to 64");
    expect(seen).not.toHaveBeenCalled();
    fireEvent.change(gap, { target: { value: "24" } });
    expect(last()?.theme?.spacing).toEqual({ ...TEST_THEME.spacing, blockGap: 24 });
  });

  it("picks the font, weights and corner radius from their fixed choices", async () => {
    const { last } = renderPanel();
    const font = screen.getByRole("combobox", { name: "Font" });
    expect(
      within(font)
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toEqual(["Inter", "Manrope"]);
    await userEvent.selectOptions(font, "Inter");
    expect(last()?.theme?.font).toBe("inter");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Heading weight" }), "800");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Body weight" }), "500");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Corners" }), "pill");
    expect(last()?.theme).toMatchObject({
      font: "inter",
      weights: { heading: 800, body: 500 },
      radius: "pill",
    });
  });

  it("resets to the default theme, and can drop the theme so the default applies", async () => {
    const { last } = renderPanel();
    setField("Muted text", "#B0B0B0");
    await userEvent.click(screen.getByRole("button", { name: "Reset to default" }));
    expect(last()?.theme).toEqual(DEFAULT_FUNNEL_THEME);
    expect(screen.getByRole("textbox", { name: "Muted text" })).toHaveValue(
      DEFAULT_FUNNEL_THEME.colors.mutedText,
    );
    expect(screen.getByRole("combobox", { name: "Font" })).toHaveValue("inter");

    await userEvent.click(screen.getByRole("button", { name: "Use the default theme" }));
    expect(last()).not.toHaveProperty("theme");
    expect(screen.getByText(/uses the default theme/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Use the default theme" })).not.toBeInTheDocument();
  });

  it("starts from the default for a funnel without a theme, and an edit gives it one", () => {
    const noTheme = blockFunnel();
    delete noTheme.theme;
    const { last } = renderPanel(noTheme);
    expect(screen.getByRole("textbox", { name: "Text" })).toHaveValue(
      DEFAULT_FUNNEL_THEME.colors.text,
    );
    setField("Text", "#000000");
    expect(last()?.theme).toEqual({
      ...DEFAULT_FUNNEL_THEME,
      colors: { ...DEFAULT_FUNNEL_THEME.colors, text: "#000000" },
    });
  });

  // Tabbing through ~60 stops is slow under jsdom when the whole suite runs in parallel, so it
  // stops once every field was reached and gets more time than the default 5 s.
  it("labels every field and reaches each one with Tab", { timeout: 15_000 }, async () => {
    const user = userEvent.setup();
    renderPanel();
    const panel = screen.getByRole("complementary", { name: "Theme" });
    const fields = (["textbox", "combobox", "spinbutton"] as const).flatMap((role) =>
      within(panel).getAllByRole(role),
    );
    // 14 colours, font, two weights, corners, two spacings.
    expect(fields).toHaveLength(20);
    for (const field of fields) expect(field).toHaveAccessibleName();
    // From the close button, Tab walks through the fields in order, skipping nothing.
    screen.getByRole("button", { name: "Close the theme" }).focus();
    const reached = new Set<Element>();
    const missing = () => fields.filter((field) => !reached.has(field));
    for (let i = 0; i < 60 && missing().length > 0; i += 1) {
      await user.tab();
      if (document.activeElement) reached.add(document.activeElement);
    }
    for (const field of fields) expect(reached.has(field)).toBe(true);
  });
});
