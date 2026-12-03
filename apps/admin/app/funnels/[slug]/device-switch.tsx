"use client";

import { Icon, type IconName } from "@/components/icons";
import type { Device } from "./device-frame";

const DEVICE_BUTTONS = [
  { device: "phone", label: "Phone", icon: "phone" },
  { device: "web", label: "Desktop", icon: "monitor" },
] as const satisfies readonly { device: Device; label: string; icon: IconName }[];

/**
 * Phone / Desktop toggle for a funnel preview: two 44 px icon buttons, the current device in
 * `btn-primary`. Used by the test run's dock and the editor's preview panel. `className` sets the
 * layout (a vertical or horizontal row, hidden below `sm`…), since each place lays it out its own way.
 */
export function DeviceSwitch({
  device,
  onChange,
  className,
}: {
  device: Device;
  onChange: (device: Device) => void;
  className?: string;
}) {
  return (
    <div role="group" aria-label="Preview device" className={className}>
      {DEVICE_BUTTONS.map((b) => (
        <button
          key={b.device}
          type="button"
          aria-label={b.label}
          aria-pressed={device === b.device}
          onClick={() => onChange(b.device)}
          className={`btn btn-sm size-11 min-h-11 px-0 ${device === b.device ? "btn-primary" : "btn-secondary"}`}
        >
          <Icon name={b.icon} className="size-5" />
        </button>
      ))}
    </div>
  );
}
