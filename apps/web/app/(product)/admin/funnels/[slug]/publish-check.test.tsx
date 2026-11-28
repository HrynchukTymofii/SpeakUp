// @vitest-environment jsdom
import { FUNNEL_SCREEN_LIBRARY, type FunnelStepDef } from "@speakup/shared";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { MissingScreens, usePublishGate } from "./publish-check";

// jsdom has no showModal()/close(): the same stand-ins as components/dialog.test.tsx.
beforeAll(() => {
  const proto = HTMLDialogElement.prototype;
  if (typeof proto.showModal !== "function") {
    proto.showModal = function (this: HTMLDialogElement) {
      this.setAttribute("open", "");
    };
  }
  if (typeof proto.close !== "function") {
    proto.close = function (this: HTMLDialogElement) {
      if (!this.hasAttribute("open")) return;
      this.removeAttribute("open");
      this.dispatchEvent(new Event("close"));
    };
  }
});

afterEach(() => vi.clearAllMocks());

const order = (...ids: string[]): FunnelStepDef[] =>
  ids.map((id) => {
    const found = FUNNEL_SCREEN_LIBRARY.find((s) => s.id === id);
    if (!found) throw new Error(`no screen ${id}`);
    return found;
  });

const NO_SIGN_UP = order("goal", "mic", "exercise");
const NO_PAYWALL = order("goal", "mic", "exercise", "auth");
const COMPLETE = order("goal", "mic", "exercise", "auth", "paywall");

/** The editor's Publish button, going through the gate. */
function Harness({
  steps,
  onPublish,
  onAddPaywall = () => {},
}: {
  steps: readonly FunnelStepDef[];
  onPublish: () => void;
  onAddPaywall?: () => void;
}) {
  const { requestPublish, dialog } = usePublishGate({ steps, onPublish, onAddPaywall });
  return (
    <>
      <button type="button" onClick={requestPublish}>
        Publish
      </button>
      {dialog}
    </>
  );
}

describe("usePublishGate", () => {
  it("blocks publishing without a sign-up screen", async () => {
    const onPublish = vi.fn();
    render(<Harness steps={NO_SIGN_UP} onPublish={onPublish} />);
    await userEvent.click(screen.getByRole("button", { name: "Publish" }));

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent(
      "You forgot to add a sign-up screen. You can't publish without it.",
    );
    expect(screen.getAllByRole("button", { hidden: true })).toHaveLength(2); // Publish + Got it
    const gotIt = screen.getByRole("button", { name: "Got it" });
    expect(gotIt).toHaveClass("btn", "btn-primary");
    expect(gotIt).toHaveFocus();

    await userEvent.click(gotIt);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(onPublish).not.toHaveBeenCalled();
  });

  it("warns about a missing paywall: Publish anyway publishes", async () => {
    const onPublish = vi.fn();
    const onAddPaywall = vi.fn();
    render(<Harness steps={NO_PAYWALL} onPublish={onPublish} onAddPaywall={onAddPaywall} />);
    await userEvent.click(screen.getByRole("button", { name: "Publish" }));

    expect(screen.getByRole("dialog")).toHaveTextContent("There's no paywall. Add one?");
    const add = screen.getByRole("button", { name: "Add paywall" });
    expect(add).toHaveClass("btn", "btn-primary");
    expect(add).toHaveFocus();
    const anyway = screen.getByRole("button", { name: "Publish anyway" });
    expect(anyway).toHaveClass("btn", "btn-secondary");

    await userEvent.click(anyway);
    expect(onPublish).toHaveBeenCalledTimes(1);
    expect(onAddPaywall).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("warns about a missing paywall: Add paywall adds it and doesn't publish", async () => {
    const onPublish = vi.fn();
    const onAddPaywall = vi.fn();
    render(<Harness steps={NO_PAYWALL} onPublish={onPublish} onAddPaywall={onAddPaywall} />);
    await userEvent.click(screen.getByRole("button", { name: "Publish" }));
    await userEvent.click(screen.getByRole("button", { name: "Add paywall" }));

    expect(onAddPaywall).toHaveBeenCalledTimes(1);
    expect(onPublish).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("publishes straight away when sign-up and paywall are there", async () => {
    const onPublish = vi.fn();
    render(<Harness steps={COMPLETE} onPublish={onPublish} />);
    await userEvent.click(screen.getByRole("button", { name: "Publish" }));

    expect(onPublish).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("MissingScreens", () => {
  it("lists what's missing: sign-up needed to publish, the paywall suggested", () => {
    render(<MissingScreens steps={NO_SIGN_UP} />);
    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent(/sign-up/i);
    expect(items[0]).toHaveTextContent(/needed to publish/i);
    expect(items[1]).toHaveTextContent(/paywall/i);
    expect(items[1]).toHaveTextContent(/suggested/i);
    expect(items[1]).not.toHaveTextContent(/needed to publish/i);
  });

  it("only suggests the paywall when sign-up is there", () => {
    render(<MissingScreens steps={NO_PAYWALL} />);
    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveTextContent(/paywall/i);
  });

  it("renders nothing for a complete funnel", () => {
    const { container } = render(<MissingScreens steps={COMPLETE} />);
    expect(container).toBeEmptyDOMElement();
  });
});
