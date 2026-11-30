// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const pathname = vi.hoisted(() => ({ current: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname.current }));

const { HideOnFunnel } = await import("./hide-on-funnel");

describe("HideOnFunnel", () => {
  beforeEach(() => {
    pathname.current = "/";
  });

  // The funnel (quiz and paywall) is a full-screen page from an ad: no site navbar on it.
  it.each(["/start", "/start/paywall", "/f/main", "/f/spring/paywall"])("hides on %s", (path) => {
    pathname.current = path;
    render(<HideOnFunnel>nav</HideOnFunnel>);
    expect(screen.queryByText("nav")).toBeNull();
  });

  it.each(["/", "/app", "/pricing", "/fun", "/startup"])("shows on %s", (path) => {
    pathname.current = path;
    render(<HideOnFunnel>nav</HideOnFunnel>);
    expect(screen.getByText("nav")).toBeInTheDocument();
  });
});
