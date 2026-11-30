// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import FunnelLayout from "./layout";

describe("FunnelLayout", () => {
  it("makes the full window width the funnel's width container, around the phone column", () => {
    render(
      <FunnelLayout>
        <p>step</p>
      </FunnelLayout>,
    );
    const column = screen.getByRole("main");
    expect(column).toHaveClass("max-w-md");
    // The paywall goes wide by this container (not the window), as it does in the previews.
    expect(column.parentElement).toHaveClass("@container/funnel");
  });
});
