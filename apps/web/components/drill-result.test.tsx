// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { DrillResultView } from "@/learn/drill-result";
import { DrillResult } from "./drill-result";

const drill: DrillResultView = {
  label: "Pace",
  valueText: "148 words/min",
  targetText: "target 130 to 160",
  met: true,
  sentence: "Your pace stayed inside the target range.",
  retryHref: "/app/lessons/find-your-pace?step=3",
  nextHref: "/app/lessons/find-your-pace?step=4",
};

const report = <p>The full report</p>;

describe("DrillResult", () => {
  it("shows one metric, one sentence, Retry and Next; the full report appears on request", async () => {
    render(<DrillResult drill={drill}>{report}</DrillResult>);

    const result = screen.getByRole("region", { name: "Pace" });
    expect(within(result).getByText("148 words/min")).toBeInTheDocument();
    expect(within(result).getByText("target 130 to 160")).toBeInTheDocument();
    expect(
      within(result).getByText("Your pace stayed inside the target range."),
    ).toBeInTheDocument();

    expect(screen.getByRole("link", { name: "Retry" })).toHaveAttribute(
      "href",
      "/app/lessons/find-your-pace?step=3",
    );
    expect(screen.getByRole("link", { name: "Next" })).toHaveAttribute(
      "href",
      "/app/lessons/find-your-pace?step=4",
    );

    expect(screen.queryByText("The full report")).not.toBeInTheDocument();
    const toggle = screen.getByRole("button", { name: "See full report" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");

    await userEvent.click(toggle);
    expect(screen.getByText("The full report")).toBeVisible();
    expect(screen.getByRole("button", { name: "Hide full report" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    // The drill result stays on top of the report.
    expect(screen.getByRole("region", { name: "Pace" })).toBeInTheDocument();
  });

  it("says in words whether the target was met, and makes the matching button the primary one", () => {
    const { unmount } = render(<DrillResult drill={drill}>{report}</DrillResult>);
    expect(screen.getByText("Target met")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Next" })).toHaveClass("btn-primary");
    expect(screen.getByRole("link", { name: "Retry" })).toHaveClass("btn-secondary");
    unmount();

    render(<DrillResult drill={{ ...drill, met: false }}>{report}</DrillResult>);
    expect(screen.getByText("Not yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Retry" })).toHaveClass("btn-primary");
    expect(screen.getByRole("link", { name: "Next" })).toHaveClass("btn-secondary");
  });

  it("has one page heading and no emoji", () => {
    const { container } = render(<DrillResult drill={drill}>{report}</DrillResult>);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(container.textContent).not.toMatch(/\p{Extended_Pictographic}/u);
  });
});
