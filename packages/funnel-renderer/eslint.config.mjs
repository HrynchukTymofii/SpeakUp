// The renderer is plain React: the root rules (strict TypeScript) plus the rules of hooks, and
// imports that would tie it to one app are refused, so any app (or the admin preview) can use it.
import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["node_modules/**"] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  reactHooks.configs.flat.recommended,
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      "@typescript-eslint/consistent-type-imports": "error",
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["next", "next/*"],
              message: "The renderer is plain React: the app passes in what it needs from Next.",
            },
            {
              group: ["@clerk/*"],
              message: "The renderer has no auth: funnels are public.",
            },
            {
              group: [
                "**/apps/**",
                "@speakup/web",
                "@speakup/web/*",
                "@speakup/funnel",
                "@speakup/funnel/*",
                "@speakup/funnel-blocks",
                "@speakup/funnel-blocks/*",
              ],
              message: "Never import from an app: apps import the renderer, not the other way.",
            },
          ],
        },
      ],
    },
  },
);
