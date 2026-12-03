// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { DeviceSwitch } from "./device-switch";

describe("DeviceSwitch", () => {
  it("marks the current device as pressed", () => {
    render(<DeviceSwitch device="phone" onChange={() => {}} />);
    const group = screen.getByRole("group", { name: "Preview device" });
    expect(group).toContainElement(screen.getByRole("button", { name: "Phone" }));
    expect(screen.getByRole("button", { name: "Phone" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Desktop" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("reports the device the user picks", async () => {
    const onChange = vi.fn();
    render(<DeviceSwitch device="phone" onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: "Desktop" }));
    expect(onChange).toHaveBeenCalledWith("web");
  });

  it("takes its layout from className", () => {
    render(<DeviceSwitch device="web" onChange={() => {}} className="flex gap-1" />);
    expect(screen.getByRole("group", { name: "Preview device" })).toHaveClass("flex", "gap-1");
  });
});
