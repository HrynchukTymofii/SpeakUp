// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef, useState } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Dialog } from "./dialog";

// jsdom has no showModal()/close(). These stand-ins only toggle `open` and fire `close` like the
// browser; the real modal behaviour (inert page behind, focus kept inside, Escape → `cancel`)
// comes from the browser and is checked by hand at 375 px.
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

afterEach(() => vi.restoreAllMocks());

/** An opener button and a dialog with two actions, the way a caller uses it. */
function Harness({ focusSecond = false }: { focusSecond?: boolean }) {
  const [open, setOpen] = useState(false);
  const second = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Publish
      </button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="There's no paywall"
        description="Add one?"
        mascot="thinking"
        initialFocusRef={focusSecond ? second : undefined}
      >
        <button type="button" onClick={() => setOpen(false)}>
          Publish anyway
        </button>
        <button type="button" ref={second} onClick={() => setOpen(false)}>
          Add paywall
        </button>
      </Dialog>
    </>
  );
}

describe("Dialog", () => {
  it("opens as a modal, labelled by its title and described by its description", async () => {
    const showModal = vi.spyOn(HTMLDialogElement.prototype, "showModal");
    render(<Harness />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Publish" }));

    const dialog = screen.getByRole("dialog", {
      name: "There's no paywall",
      description: "Add one?",
    });
    expect(showModal).toHaveBeenCalledOnce();
    expect(dialog).toHaveAttribute("open");
  });

  it("calls onClose on Escape and keeps the dialog open until the caller closes it", () => {
    const onClose = vi.fn();
    render(
      <Dialog open onClose={onClose} title="Heads up">
        <button type="button">Got it</button>
      </Dialog>,
    );
    const dialog = screen.getByRole("dialog", { name: "Heads up" });

    // The browser turns Escape into a cancelable `cancel` event on the open modal.
    const cancel = new Event("cancel", { cancelable: true });
    fireEvent(dialog, cancel);

    expect(onClose).toHaveBeenCalledOnce();
    expect(cancel.defaultPrevented).toBe(true);
    expect(dialog).toHaveAttribute("open");
  });

  it("calls onClose when the browser closes it without asking", () => {
    const onClose = vi.fn();
    render(
      <Dialog open onClose={onClose} title="Heads up">
        <button type="button">Got it</button>
      </Dialog>,
    );
    (screen.getByRole("dialog") as HTMLDialogElement).close();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("focuses the first action, then gives focus back to the opener when closed", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const opener = screen.getByRole("button", { name: "Publish" });

    await user.click(opener);
    const first = screen.getByRole("button", { name: "Publish anyway" });
    expect(first).toHaveFocus();

    await user.click(first);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it("focuses initialFocusRef when given", async () => {
    render(<Harness focusSecond />);
    await userEvent.click(screen.getByRole("button", { name: "Publish" }));
    expect(screen.getByRole("button", { name: "Add paywall" })).toHaveFocus();
  });

  it("shows the mascot as decoration only", () => {
    const { container } = render(
      <Dialog open onClose={() => {}} title="Heads up" mascot="happy">
        <button type="button">Got it</button>
      </Dialog>,
    );
    const mascot = container.querySelector("svg.mascot");
    expect(mascot).toHaveClass("mascot-happy");
    expect(mascot).toHaveAttribute("aria-hidden", "true");
  });

  it("is wide when asked, for a form with a preview beside it", () => {
    render(
      <>
        <Dialog open onClose={() => {}} title="Small">
          <button type="button">Got it</button>
        </Dialog>
        <Dialog open onClose={() => {}} title="Edit screen" wide>
          <button type="button">Done</button>
        </Dialog>
      </>,
    );
    expect(screen.getByRole("dialog", { name: "Small" })).toHaveClass("w-[min(100%_-_2rem,28rem)]");
    expect(screen.getByRole("dialog", { name: "Edit screen" })).toHaveClass(
      "w-[min(100%_-_2rem,64rem)]",
    );
  });
});
