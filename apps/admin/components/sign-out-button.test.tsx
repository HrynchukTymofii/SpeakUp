// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { SignOutButton } from "./sign-out-button";

afterEach(() => vi.unstubAllGlobals());

it("clears the session, then shows the login page", async () => {
  const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
  const assign = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("location", { ...window.location, assign });
  render(<SignOutButton />);
  await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
  expect(fetchMock).toHaveBeenCalledWith("/api/session", { method: "DELETE" });
  await vi.waitFor(() => expect(assign).toHaveBeenCalledWith("/login"));
});
