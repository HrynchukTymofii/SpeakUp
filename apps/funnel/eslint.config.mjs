// Next.js flat configs: core-web-vitals (React, hooks, a11y, Next rules) + TypeScript rules.
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const config = [
  { ignores: [".next/**", "node_modules/**", "next-env.d.ts", "handoff/**"] },
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Illustrations are pre-sized WebP files; next/image would add an optimizer round-trip
      // (see src/components/ui/ui.tsx Img).
      "@next/next/no-img-element": "off",
      // Legal pages and the quiz are plain links on purpose: full page loads keep the static
      // opener fast.
      "@next/next/no-html-link-for-pages": "off",
    },
  },
];

export default config;
