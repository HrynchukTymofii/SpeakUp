// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AppTabBar } from "./app-tab-bar";

const pathname = vi.hoisted(() => ({ current: "/app" }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname.current }));

describe("AppTabBar", () => {
  it("shows every tab with a visible label", () => {
    render(<AppTabBar />);
    const labels = screen.getAllByRole("link").map((link) => link.textContent);
    // Visible text, not just an aria-label: the Glow tab bar labels its icons.
    expect(labels).toEqual(["Path", "Practice", "Challenges", "Profile"]);
    for (const label of labels) expect(screen.getByText(label)).toBeVisible();
  });

  it("the Path tab is the home screen", () => {
    render(<AppTabBar />);
    expect(screen.getByRole("link", { name: "Path" })).toHaveAttribute("href", "/app");
  });

  it("marks only the tab for the current section as the current page", () => {
    pathname.current = "/app/practice/one-minute";
    render(<AppTabBar />);
    expect(screen.getByRole("link", { name: "Practice" })).toHaveAttribute("aria-current", "page");
    for (const other of ["Path", "Challenges", "Profile"]) {
      expect(screen.getByRole("link", { name: other })).not.toHaveAttribute("aria-current");
    }
  });

  it("treats billing as part of the profile tab", () => {
    pathname.current = "/app/billing";
    render(<AppTabBar />);
    expect(screen.getByRole("link", { name: "Profile" })).toHaveAttribute("aria-current", "page");
  });

  it.each(["/app", "/app/library", "/app/warm-up", "/app/lessons/breathe-low", "/app/courses/x"])(
    "Path is active on %s",
    (path) => {
      pathname.current = path;
      render(<AppTabBar />);
      expect(screen.getByRole("link", { name: "Path" })).toHaveAttribute("aria-current", "page");
    },
  );
});
