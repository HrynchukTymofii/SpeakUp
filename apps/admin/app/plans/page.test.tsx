// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import PlansPage from "./page";

vi.mock("./plans-view", () => ({ PlansView: () => null }));

describe("PlansPage", () => {
  it("links back to the funnels list, the admin app's home", () => {
    render(<PlansPage />);
    expect(screen.getByRole("link", { name: "All funnels" })).toHaveAttribute("href", "/funnels");
  });
});
