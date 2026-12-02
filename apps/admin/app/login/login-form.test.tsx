// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LoginForm } from "./login-form";

const fetchMock = vi.fn();
const assign = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("location", { ...window.location, assign });
});
afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
  assign.mockReset();
});

const answer = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const refusal = (status: number, code: string, message: string) =>
  answer(status, { error: { code, message, requestId: "r" } });

async function signIn(email = "admin@example.com", password = "correct horse") {
  await userEvent.type(screen.getByLabelText("Email"), email);
  await userEvent.type(screen.getByLabelText("Password"), password);
  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
}

describe("LoginForm", () => {
  it("signs in through /api/session and goes to the page asked for", async () => {
    fetchMock.mockResolvedValue(
      answer(200, { email: "admin@example.com", expiresAt: new Date().toISOString() }),
    );
    render(<LoginForm next="/plans" />);
    await signIn();
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/session");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({
      email: "admin@example.com",
      password: "correct horse",
    });
    await vi.waitFor(() => expect(assign).toHaveBeenCalledWith("/plans"));
  });

  it("says one generic thing for a wrong email or password", async () => {
    fetchMock.mockResolvedValue(refusal(401, "UNAUTHORIZED", "Wrong email or password"));
    render(<LoginForm next="/" />);
    await signIn();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That email and password don’t match. Check both and try again.",
    );
    expect(screen.getByLabelText("Password")).toHaveValue("");
    expect(assign).not.toHaveBeenCalled();
  });

  it("asks to try again later after too many tries", async () => {
    fetchMock.mockResolvedValue(refusal(429, "RATE_LIMITED", "Too many requests"));
    render(<LoginForm next="/" />);
    await signIn();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Too many sign-in attempts. Please try again later.",
    );
  });

  it("says when the login isn't set up or the API can't be reached", async () => {
    fetchMock.mockResolvedValueOnce(refusal(503, "UNAVAILABLE", "Admin login is not configured"));
    render(<LoginForm next="/" />);
    await signIn();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Admin sign-in isn’t available right now. Please try again later.",
    );
  });

  it("checks the fields before sending", async () => {
    render(<LoginForm next="/" />);
    await signIn("not-an-email", "x");
    expect(await screen.findByRole("alert")).toHaveTextContent("Enter a valid email address.");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
