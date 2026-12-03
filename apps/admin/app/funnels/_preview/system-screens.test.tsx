// @vitest-environment jsdom
import { memoryStorage, Player } from "@speakup/funnel-renderer";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { testFunnel } from "../[slug]/graph/graph-test-funnel";
import { templateSystemScreens } from "./system-screens";

beforeEach(() => {
  window.history.replaceState(null, "");
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});

describe("templateSystemScreens", () => {
  it("a template screen offers one button per exit and follows the wire", async () => {
    const user = userEvent.setup();
    const definition = testFunnel();
    // `where` routes "Calls or Talks" to the lesson, everything else to the intro.
    definition.edges = definition.edges.map((edge) =>
      edge.from === "where" && edge.exit === "route" ? { ...edge, to: "lesson" } : edge,
    );
    render(
      <Player
        definition={definition}
        storageKey="admin-try:spring"
        storage={memoryStorage()}
        system={templateSystemScreens(definition)}
      />,
    );

    expect(screen.getByRole("heading", { name: "What's your goal?" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByRole("heading", { name: "Where is it hard?" })).toBeInTheDocument();
    expect(
      within(screen.getByRole("group", { name: "Exits" }))
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["Calls or Talks", "Else"]);
    await user.click(screen.getByRole("button", { name: "Calls or Talks" }));
    expect(await screen.findByRole("heading", { name: "Slow down" })).toBeInTheDocument();
  });

  it("says so on a screen with no way on", async () => {
    const definition = testFunnel();
    definition.start = "paywall";
    render(
      <Player
        definition={definition}
        storageKey="admin-try:end"
        storage={memoryStorage()}
        system={templateSystemScreens(definition)}
      />,
    );
    expect(screen.getByText("The funnel ends here.")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
