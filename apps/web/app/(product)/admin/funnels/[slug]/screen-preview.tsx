"use client";

import { stepToNode, toV2, type FunnelStepDef } from "@speakup/shared";
import { useLayoutEffect, useRef, useState, type ComponentType } from "react";
import { NO_BACK_STEP_TYPES, PROGRESS_STEP_TYPES } from "@/funnel/config";
import { contextOf, progressOf } from "@/funnel/engine";
import { FunnelPreviewScope } from "@/funnel/funnel-context";
import { FunnelProgressBar } from "@/funnel/funnel-shell";
import { STEP_COMPONENTS } from "@/funnel/steps";
import type { StepProps } from "@/funnel/steps/props";
import { DEVICES, DeviceFrame, FRAME_SIZE } from "./device-frame";
import { fitScale } from "./fit-scale";
import { VisitorHeader } from "./visitor-header";

const noop = () => {};

/** The desktop preview is a laptop browser this wide, scaled down to the box. */
const DESKTOP_WIDTH = DEVICES.web.width;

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
 * - Web: a laptop browser window, DESKTOP_WIDTH (1280 px) wide and as tall as the box allows at
 *   that scale, scaled down as a whole (browser bar included) to the box's width, never above real
 *   size. So a wider box shows a bigger window, and the funnel's column sits in it as on a laptop.
 *   The window fills the box, so the parent must give it a definite height (`fitHeight`).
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
  // The web stage's height: the box's height before scaling, so the scaled window fills the box.
  const [webHeight, setWebHeight] = useState<number>(DEVICES.web.height);
  const isPhone = device === "phone";
  // Re-runs on a device switch: each device fits the box its own way.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const fit = () => {
      if (isPhone) {
        setScale(
          fitScale(
            fitHeight
              ? { width: el.clientWidth, height: el.clientHeight }
              : { width: el.clientWidth },
            FRAME_SIZE.phone,
          ),
        );
        return;
      }
      // By width only: the window is as tall as the box allows at this scale.
      const next = fitScale({ width: el.clientWidth }, DEVICES.web);
      setScale(next);
      setWebHeight(next > 0 ? el.clientHeight / next : 0);
    };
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

  // The stage is laid out at full size and scaled from its top-left corner as a whole.
  const { width, height } = isPhone
    ? FRAME_SIZE.phone
    : { width: DESKTOP_WIDTH, height: webHeight };
  return (
    <div ref={box} className={`w-full ${fitHeight ? "h-full" : ""}`}>
      {/* The space the scaled stage takes in the layout: phone 414×868, web 1280 wide. */}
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
                value={listProgress(steps, step)}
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

/** The progress bar on a list's screen: the same engine, on the list as a chain of screens. */
function listProgress(steps: FunnelStepDef[], step: FunnelStepDef) {
  const graph = toV2({ version: 1, steps });
  const path = steps.slice(0, steps.indexOf(step) + 1).map((s) => s.id);
  const ctx = contextOf(graph, { answers: {}, topIssues: [] });
  return progressOf(graph, path, { ...stepToNode(step), id: step.id }, ctx);
}

function LiveScreen({ step }: { step: FunnelStepDef }) {
  // Same widening as FunnelShell's StepView: the map pairs each type with its component.
  const Component = STEP_COMPONENTS[step.type] as ComponentType<StepProps<typeof step.type>>;
  const node = { ...stepToNode(step), id: step.id };
  return (
    <Component
      step={node as never}
      ctx={{ answers: {}, questionAnswers: {}, topIssues: [] }}
      onNext={noop}
    />
  );
}
