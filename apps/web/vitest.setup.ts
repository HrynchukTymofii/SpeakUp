// Adds DOM matchers (toBeInTheDocument, toHaveAttribute, toBeDisabled…) to `expect`.
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// Unmount rendered components between tests so one test's DOM can't leak into the next.
afterEach(() => cleanup());

// next/font only works inside Next's compiler: tests get a font that names a CSS variable.
vi.mock("next/font/google", () => ({
  Inter: () => ({ variable: "font-inter", className: "font-inter" }),
}));
