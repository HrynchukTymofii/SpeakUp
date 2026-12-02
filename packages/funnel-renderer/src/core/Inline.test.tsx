// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Inline } from "./Inline";
import { fillText, type TextContext } from "./text";

const ctx = (answers: TextContext["answers"]): TextContext => ({
  answers,
  appAnswers: {},
  labels: {},
});

describe("Inline", () => {
  it("renders bold, accent and site links", () => {
    const { container } = render(
      <p>
        <Inline text="Read **the** *terms* [here](/legal/terms)." />
      </p>,
    );
    expect(container.querySelector("strong")).toHaveTextContent("the");
    expect(container.querySelector("em")).toHaveTextContent("terms");
    expect(screen.getByRole("link", { name: "here" })).toHaveAttribute("href", "/legal/terms");
    expect(container).toHaveTextContent("Read the terms here.");
  });

  it("an interpolated answer containing [x](/y) or *x* renders as plain text", () => {
    const answer = "[x](/y) and *x* and **b**";
    const { container } = render(
      <p>
        <Inline
          text="You said: {{q:name}}"
          fill={(text) => fillText(text, ctx({ name: answer }))}
        />
      </p>,
    );
    expect(screen.queryByRole("link")).toBeNull();
    expect(container.querySelector("em, strong")).toBeNull();
    expect(container).toHaveTextContent(`You said: ${answer}`);
  });

  it("fills placeholders inside a link's label and inside markup", () => {
    render(
      <p>
        <Inline
          text="*{{q:name}}*, see [{{q:name}}'s plan](/plan)"
          fill={(text) => fillText(text, ctx({ name: "Ann" }))}
        />
      </p>,
    );
    expect(screen.getByRole("link", { name: "Ann's plan" })).toHaveAttribute("href", "/plan");
    expect(screen.getByText("Ann", { selector: "em" })).toBeInTheDocument();
  });

  it("renders no links when links are off", () => {
    render(
      <p>
        <Inline text="[here](/legal/terms)" links={false} />
      </p>,
    );
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText("[here](/legal/terms)")).toBeInTheDocument();
  });
});
