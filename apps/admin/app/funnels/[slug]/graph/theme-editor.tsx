"use client";

import {
  DEFAULT_FUNNEL_THEME,
  FunnelThemeSchema,
  THEME_MIN_CONTRAST,
  THEME_SPACING_PX_MAX,
  ThemeColorTokenSchema,
  ThemeFontSchema,
  ThemeRadiusSchema,
  type FunnelDefinitionV2,
  type FunnelTheme,
  type ThemeColorToken,
} from "@speakup/shared";
import { useId, useState } from "react";
import { Icon } from "@/components/icons";

/** Each palette token in the editor's words, in the schema's order. */
const COLOR_LABELS: Record<ThemeColorToken, string> = {
  background: "Background",
  surface: "Surface",
  text: "Text",
  mutedText: "Muted text",
  primary: "Primary",
  primaryText: "Text on primary",
  accent: "Accent",
  border: "Border",
  dark: "Dark",
  darkText: "Text on dark",
  darkMutedText: "Muted text on dark",
  darkAccent: "Accent on dark",
  success: "Success",
  danger: "Danger",
};
const COLOR_TOKENS = ThemeColorTokenSchema.options;

const FONT_LABELS: Record<FunnelTheme["font"], string> = { inter: "Inter", manrope: "Manrope" };
const RADIUS_LABELS: Record<FunnelTheme["radius"], string> = {
  none: "Square",
  sm: "Small",
  md: "Medium",
  lg: "Large",
  pill: "Pill",
};
const HEADING_WEIGHTS = [600, 700, 800] as const;
const BODY_WEIGHTS = [400, 500] as const;
const WEIGHT_LABELS: Record<number, string> = {
  400: "Regular (400)",
  500: "Medium (500)",
  600: "Semibold (600)",
  700: "Bold (700)",
  800: "Extra bold (800)",
};
const SPACING_LABELS: Record<keyof FunnelTheme["spacing"], string> = {
  screenPadding: "Screen padding (px)",
  blockGap: "Gap between blocks (px)",
};

/**
 * The theme as the form holds it: every field as typed, so a half-typed colour or an empty
 * number stays in its field while the board keeps the last theme that passed.
 */
type ThemeForm = {
  colors: Record<ThemeColorToken, string>;
  font: string;
  heading: string;
  body: string;
  radius: string;
  spacing: Record<keyof FunnelTheme["spacing"], string>;
};

function toForm(theme: FunnelTheme): ThemeForm {
  return {
    colors: { ...theme.colors },
    font: theme.font,
    heading: String(theme.weights.heading),
    body: String(theme.weights.body),
    radius: theme.radius,
    spacing: {
      screenPadding: String(theme.spacing.screenPadding),
      blockGap: String(theme.spacing.blockGap),
    },
  };
}

/** An empty or non-numeric field is NaN, which the schema refuses like any other bad number. */
const toNumber = (text: string) => (text.trim() === "" ? Number.NaN : Number(text));

/** What the form would be as a theme, for the shared schema to check. */
const fromForm = (form: ThemeForm) => ({
  colors: form.colors,
  font: form.font,
  weights: { heading: toNumber(form.heading), body: toNumber(form.body) },
  radius: form.radius,
  spacing: {
    screenPadding: toNumber(form.spacing.screenPadding),
    blockGap: toNumber(form.spacing.blockGap),
  },
});

const CONTRAST_MESSAGE = /^(\w+) on (\w+) has contrast ([\d.]+):1/;
const isToken = (key: string | undefined): key is ThemeColorToken =>
  key !== undefined && Object.hasOwn(COLOR_LABELS, key);

/** The schema's contrast message with the tokens in the editor's words; others as they are. */
function colorMessage(message: string): string {
  const match = CONTRAST_MESSAGE.exec(message);
  const [, text, on, ratio] = match ?? [];
  if (!isToken(text) || !isToken(on) || ratio === undefined) return message;
  return `${COLOR_LABELS[text]} on ${COLOR_LABELS[on]} has contrast ${ratio}:1; needs at least ${THEME_MIN_CONTRAST}:1`;
}

/**
 * Checks the form with `FunnelThemeSchema` (the rules Save and Publish use): the theme if it
 * passes, else each problem on the field to change, by its path ("colors.mutedText").
 */
function checkForm(
  form: ThemeForm,
): { ok: true; theme: FunnelTheme } | { ok: false; errors: Map<string, string[]> } {
  const parsed = FunnelThemeSchema.safeParse(fromForm(form));
  if (parsed.success) return { ok: true, theme: parsed.data };
  const errors = new Map<string, string[]>();
  for (const issue of parsed.error.issues) {
    const [group, key] = issue.path.map(String);
    const path = key === undefined ? (group ?? "") : `${group}.${key}`;
    const message =
      group === "colors"
        ? colorMessage(issue.message)
        : group === "spacing"
          ? `Use a whole number of px from 0 to ${THEME_SPACING_PX_MAX}`
          : issue.message;
    const list = errors.get(path) ?? [];
    if (!list.includes(message)) list.push(message);
    errors.set(path, list);
  }
  return { ok: false, errors };
}

/** The definition with this theme, or with none (the default applies). */
function withTheme(definition: FunnelDefinitionV2, theme: FunnelTheme | undefined) {
  const rest = { ...definition };
  delete rest.theme;
  return theme ? { ...rest, theme } : rest;
}

const FIELD =
  "min-h-11 w-full rounded-xl border border-line-2 bg-card px-3 text-sm text-ink aria-invalid:border-danger";

/**
 * "Theme": the funnel's look (`FunnelThemeSchema`), beside the board. Every change is checked
 * with the shared schema as it's made; a theme that passes goes into the definition at once, so
 * the board and the preview redraw in it, and is saved with the draft like any edit. One that
 * doesn't (a colour not in #RRGGBB form, text too faint on its background, spacing out of range)
 * stays in the form, each problem on the field to change, and the board keeps the last theme
 * that passed: the draft never holds a theme Save would refuse.
 */
export function ThemeEditor({
  definition,
  onChange,
  onClose,
}: {
  definition: FunnelDefinitionV2;
  onChange: (definition: FunnelDefinitionV2) => void;
  onClose: () => void;
}) {
  const ids = useId();
  const theme = definition.theme;
  const [form, setForm] = useState(() => toForm(theme ?? DEFAULT_FUNNEL_THEME));
  // The theme the form was last filled from or wrote. Another one arriving (undo, JSON) refills it.
  const [basis, setBasis] = useState(theme);
  if (theme !== basis) {
    setBasis(theme);
    setForm(toForm(theme ?? DEFAULT_FUNNEL_THEME));
  }

  const check = checkForm(form);
  const errorsAt = (path: string) => (check.ok ? [] : (check.errors.get(path) ?? []));

  const apply = (next: FunnelTheme | undefined) => {
    setBasis(next);
    onChange(withTheme(definition, next));
  };
  const edit = (change: (form: ThemeForm) => ThemeForm) => {
    const next = change(form);
    setForm(next);
    const result = checkForm(next);
    if (result.ok) apply(result.theme);
  };

  /** The props that tie a field to its problems. */
  const described = (path: string) => {
    const errors = errorsAt(path);
    return errors.length > 0
      ? { "aria-invalid": true as const, "aria-describedby": `${ids}-${path}-error` }
      : {};
  };
  const problems = (path: string) => {
    const errors = errorsAt(path);
    if (errors.length === 0) return null;
    return (
      <p id={`${ids}-${path}-error`} className="text-xs font-medium text-danger">
        {errors.join(". ")}
      </p>
    );
  };

  return (
    <aside
      aria-label="Theme"
      className="flex w-80 shrink-0 flex-col gap-4 overflow-y-auto border-r border-line bg-page p-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-bold">Theme</h2>
        <button
          type="button"
          aria-label="Close the theme"
          className="btn btn-sm min-h-11 min-w-11 btn-secondary px-2"
          onClick={onClose}
        >
          <Icon name="close" className="size-4" />
        </button>
      </div>
      <p className="text-xs text-muted">
        {theme
          ? "The look of this funnel’s block screens. Changes show on the board at once; save to keep them."
          : "This funnel uses the default theme. Change anything to give it its own."}
      </p>
      <p role="status" className={check.ok ? "sr-only" : "text-xs font-medium text-danger"}>
        {check.ok
          ? ""
          : "Fix the marked fields. Until then the board keeps the last theme that passed."}
      </p>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 text-sm font-bold">Colours</legend>
        {COLOR_TOKENS.map((token) => {
          const path = `colors.${token}`;
          const value = form.colors[token];
          const setColor = (color: string) =>
            edit((f) => ({ ...f, colors: { ...f.colors, [token]: color } }));
          return (
            <div key={token} className="flex flex-col gap-1">
              <label htmlFor={`${ids}-${path}`} className="text-xs font-bold">
                {COLOR_LABELS[token]}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label={`Pick ${COLOR_LABELS[token]}`}
                  // The picker needs a valid colour: while the text isn't one, it shows the last
                  // colour that was.
                  value={
                    /^#[0-9A-Fa-f]{6}$/.test(value)
                      ? value.toLowerCase()
                      : (basis ?? DEFAULT_FUNNEL_THEME).colors[token].toLowerCase()
                  }
                  onChange={(event) => setColor(event.target.value.toUpperCase())}
                  className="h-11 w-11 shrink-0 cursor-pointer rounded-xl border border-line-2 bg-card p-1"
                />
                <input
                  id={`${ids}-${path}`}
                  type="text"
                  value={value}
                  spellCheck={false}
                  autoComplete="off"
                  onChange={(event) => setColor(event.target.value.trim())}
                  className={`${FIELD} font-mono`}
                  {...described(path)}
                />
              </div>
              {problems(path)}
            </div>
          );
        })}
      </fieldset>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 text-sm font-bold">Type</legend>
        <Select
          id={`${ids}-font`}
          label="Font"
          value={form.font}
          options={ThemeFontSchema.options.map((font) => [font, FONT_LABELS[font]])}
          onChange={(font) => edit((f) => ({ ...f, font }))}
        />
        <Select
          id={`${ids}-heading`}
          label="Heading weight"
          value={form.heading}
          options={HEADING_WEIGHTS.map((w) => [String(w), WEIGHT_LABELS[w] ?? String(w)])}
          onChange={(heading) => edit((f) => ({ ...f, heading }))}
        />
        <Select
          id={`${ids}-body`}
          label="Body weight"
          value={form.body}
          options={BODY_WEIGHTS.map((w) => [String(w), WEIGHT_LABELS[w] ?? String(w)])}
          onChange={(body) => edit((f) => ({ ...f, body }))}
        />
      </fieldset>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 text-sm font-bold">Shape and spacing</legend>
        <Select
          id={`${ids}-radius`}
          label="Corners"
          value={form.radius}
          options={ThemeRadiusSchema.options.map((r) => [r, RADIUS_LABELS[r]])}
          onChange={(radius) => edit((f) => ({ ...f, radius }))}
        />
        {(Object.keys(SPACING_LABELS) as (keyof FunnelTheme["spacing"])[]).map((key) => {
          const path = `spacing.${key}`;
          return (
            <div key={key} className="flex flex-col gap-1">
              <label htmlFor={`${ids}-${path}`} className="text-xs font-bold">
                {SPACING_LABELS[key]}
              </label>
              <input
                id={`${ids}-${path}`}
                type="number"
                inputMode="numeric"
                min={0}
                max={THEME_SPACING_PX_MAX}
                step={1}
                value={form.spacing[key]}
                onChange={(event) =>
                  edit((f) => ({ ...f, spacing: { ...f.spacing, [key]: event.target.value } }))
                }
                className={FIELD}
                {...described(path)}
              />
              {problems(path)}
            </div>
          );
        })}
      </fieldset>

      <div className="flex flex-col gap-2 border-t border-line pt-3">
        <button
          type="button"
          className="btn btn-sm min-h-11 btn-secondary"
          onClick={() => {
            setForm(toForm(DEFAULT_FUNNEL_THEME));
            apply(structuredClone(DEFAULT_FUNNEL_THEME));
          }}
        >
          <Icon name="refresh" className="size-4" />
          Reset to default
        </button>
        {theme && (
          <button
            type="button"
            className="btn btn-sm min-h-11 btn-secondary"
            onClick={() => {
              setForm(toForm(DEFAULT_FUNNEL_THEME));
              apply(undefined);
            }}
          >
            Use the default theme
          </button>
        )}
      </div>
    </aside>
  );
}

function Select({
  id,
  label,
  value,
  options,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  options: readonly (readonly [string, string])[];
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-xs font-bold">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={FIELD}
      >
        {options.map(([optionValue, optionLabel]) => (
          <option key={optionValue} value={optionValue}>
            {optionLabel}
          </option>
        ))}
      </select>
    </div>
  );
}
