"use client";

import type { FunnelStepDef } from "@speakup/shared";
import { useLayoutEffect, useRef, useState, type ComponentType } from "react";
import { NO_BACK_STEP_TYPES, PROGRESS_STEP_TYPES } from "@/funnel/config";
import { progressOf } from "@/funnel/engine";
import { FunnelPreviewScope } from "@/funnel/funnel-context";
import { FunnelProgressBar } from "@/funnel/funnel-shell";
import { STEP_COMPONENTS } from "@/funnel/steps";
import type { StepProps } from "@/funnel/steps/props";
import { DeviceFrame, FRAME_SIZE } from "./device-frame";
import { fitScale } from "./fit-scale";
import { VisitorHeader } from "./visitor-header";

const noop = () => {};

type ScreenPreviewProps = {
  slug: string;
  steps: FunnelStepDef[];
  step: FunnelStepDef;
} & (
  | {
      /** The device to draw. The gallery's thumbnails keep the default, a phone. */
      device?: "phone";
      /**
       * Fit the box's height as well as its width: the parent must give the box a definite
       * height (the editor's preview panel). Without it the phone fits the width only.
       */
      fitHeight?: boolean;
    }
  | {
      device: "web";
      /** A browser window always fills its box, so the box needs a definite height. */
      fitHeight: true;
    }
);

/**
 * One screen of the funnel as visitors see it, in the same frame as the test run: the visitor
 * header, the progress bar and the funnel's own column, laid out at the device's real size.
 *
 * - Phone: the 414×868 framed phone, scaled down as a whole to fit the box (by width, and by
 *   height too with `fitHeight`), so proportions and line breaks match a real phone.
 * - Web: a browser window at real size (scale 1) that fills the box, so the parent must give the
 *   box a definite height (`fitHeight` is required). The funnel is a narrow column on desktop too,
 *   so there is nothing to shrink.
 *
 * Steps run in preview mode (FunnelPreviewScope): sample data, no API calls for the visitor's
 * session, no analytics, no store writes. The content is `inert`: nothing can be tapped or
 * focused, but the viewport still scrolls (mouse or touch) for long screens.
 */
export function ScreenPreview(props: ScreenPreviewProps) {
  const { slug, steps, step, device = "phone" } = props;
  const fitHeight = props.fitHeight ?? false;
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const isPhone = device === "phone";
  useLayoutEffect(() => {
    const el = box.current;
    // The web frame is never scaled, so there's nothing to measure.
    if (!isPhone || !el || typeof ResizeObserver === "undefined") return;
    const fit = () =>
      setScale(
        fitScale(
          fitHeight
            ? { width: el.clientWidth, height: el.clientHeight }
            : { width: el.clientWidth },
          FRAME_SIZE.phone,
        ),
      );
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, [isPhone, fitHeight]);

  const frame = (
    <DeviceFrame framed device={device} address={`/f/${slug}`} scrollResetKey={step.id}>
      <PreviewContent slug={slug} steps={steps} step={step} />
    </DeviceFrame>
  );

  if (!isPhone) {
    return <div className="h-full w-full">{frame}</div>;
  }

  const { width, height } = FRAME_SIZE.phone;
  return (
    <div ref={box} className={`w-full ${fitHeight ? "h-full" : ""}`}>
      {/* The space the scaled phone takes in the layout; the stage itself stays 414×868. */}
      <div className="mx-auto" style={{ width: width * scale, height: height * scale }}>
        <div style={{ width, height, transform: `scale(${scale})`, transformOrigin: "top left" }}>
          {frame}
        </div>
      </div>
    </div>
  );
}

/** What the viewport holds: the same pieces as the test run (try/try-funnel.tsx). */
function PreviewContent({
  slug,
  steps,
  step,
}: {
  slug: string;
  steps: FunnelStepDef[];
  step: FunnelStepDef;
}) {
  const index = steps.findIndex((s) => s.id === step.id);
  const showProgress = PROGRESS_STEP_TYPES.has(step.type);
  const canGoBack = index > 0 && !NO_BACK_STEP_TYPES.has(step.type) && step.type !== "paywall";
  return (
    <>
      {/* The viewport's own child, so it stays put while a long screen scrolls, as on the site. */}
      <div inert className="sticky top-0 z-20">
        <VisitorHeader />
      </div>
      {/* The same column as the real funnel's layout (app/(product)/start/layout.tsx). */}
      <div
        inert
        className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 pt-5"
        data-testid="live-preview"
      >
        <FunnelPreviewScope slug={slug} steps={steps}>
          <div key={step.id} className="flex flex-1 flex-col gap-5">
            {showProgress && (
              <FunnelProgressBar
                value={progressOf(steps, step)}
                canGoBack={canGoBack}
                onBack={noop}
              />
            )}
            <div className="flex flex-1 flex-col">
              <LiveScreen step={step} />
            </div>
          </div>
        </FunnelPreviewScope>
      </div>
    </>
  );
}

function LiveScreen({ step }: { step: FunnelStepDef }) {
  // Same widening as FunnelShell's StepView: the map pairs each type with its component.
  const Component = STEP_COMPONENTS[step.type] as ComponentType<StepProps<typeof step.type>>;
  return <Component step={step as never} ctx={{ answers: {}, topIssues: [] }} onNext={noop} />;
}
