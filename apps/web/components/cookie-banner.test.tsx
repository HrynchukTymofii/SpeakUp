// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CONSENT_COOKIE, CONSENT_EVENT, REGION_COOKIE } from "@/lib/consent";
import { CookieBanner } from "./cookie-banner";

afterEach(() => {
  for (const name of [CONSENT_COOKIE, REGION_COOKIE]) {
    document.cookie = `${name}=; Max-Age=0; Path=/`;
  }
});

describe("CookieBanner", () => {
  it("asks where consent is needed; Accept saves it and tells analytics", async () => {
    document.cookie = `${REGION_COOKIE}=ask; Path=/`;
    const heard = vi.fn();
    window.addEventListener(CONSENT_EVENT, heard);
    render(<CookieBanner />);
    await userEvent.click(await screen.findByRole("button", { name: "Accept" }));
    expect(document.cookie).toContain(`${CONSENT_COOKIE}=granted`);
    expect(heard).toHaveBeenCalled();
    expect(screen.queryByRole("region", { name: "Cookies" })).toBeNull();
    window.removeEventListener(CONSENT_EVENT, heard);
  });

  it("Decline saves the refusal and goes away", async () => {
    document.cookie = `${REGION_COOKIE}=ask; Path=/`;
    render(<CookieBanner />);
    await userEvent.click(await screen.findByRole("button", { name: "Decline" }));
    expect(document.cookie).toContain(`${CONSENT_COOKIE}=denied`);
    expect(screen.queryByRole("region", { name: "Cookies" })).toBeNull();
  });

  it("shows nothing where no consent is needed, or once decided", () => {
    document.cookie = `${REGION_COOKIE}=none; Path=/`;
    const { unmount } = render(<CookieBanner />);
    expect(screen.queryByRole("region", { name: "Cookies" })).toBeNull();
    unmount();
    document.cookie = `${REGION_COOKIE}=ask; Path=/`;
    document.cookie = `${CONSENT_COOKIE}=denied; Path=/`;
    render(<CookieBanner />);
    expect(screen.queryByRole("region", { name: "Cookies" })).toBeNull();
  });
});
