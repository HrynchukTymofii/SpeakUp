// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PRICE_SETS, PROGRESS_KEY_PREFIX } from "@/config/funnel";
import { UNMUTED_V1_STORAGE_KEY, UnmutedV1 } from "./UnmutedV1";

beforeEach(() => {
  localStorage.clear();
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});
afterEach(cleanup);

describe("Unmuted v1 page", () => {
  it("opens on the hero, drawn with the v1 theme's variables", () => {
    render(<UnmutedV1 plans={PRICE_SETS.control} />);
    const title = screen.getByRole("heading", { level: 1 });
    expect(title.textContent).toBe("You’re smarter than you sound.");
    const themed = title.closest<HTMLElement>("[style*='--fb-color-primary']");
    expect(themed?.style.getPropertyValue("--fb-color-primary")).toBe("#1F4FD8");
    expect(themed?.style.getPropertyValue("--fb-color-background")).toBe("#F5F5F4");
    expect(screen.getByRole("radio", { name: "Man" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Woman" })).toBeTruthy();
  });

  it("keeps the run under the app's progress prefix, so start over clears it", () => {
    render(<UnmutedV1 plans={PRICE_SETS.control} />);
    expect(UNMUTED_V1_STORAGE_KEY.startsWith(PROGRESS_KEY_PREFIX)).toBe(true);
    expect(localStorage.getItem(UNMUTED_V1_STORAGE_KEY)).toContain('"path":["hero"]');
  });
});
