"use client";

import { isUnionNode, toV2, type FunnelDefinitionV2, type FunnelStepDef } from "@speakup/shared";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { NO_BACK_STEP_TYPES, PROGRESS_STEP_TYPES } from "@/funnel/config";
import { contextOf, progressOf } from "@/funnel/engine";
import { FunnelPreviewScope } from "@/funnel/funnel-context";
import { FunnelProgressBar } from "@/funnel/funnel-shell";
import { FunnelScreen } from "@/funnel/templates";
import type { FunnelStep } from "@/funnel/types";
import { DEVICES, DeviceFrame, FRAME_SIZE } from "./device-frame";
import { fitScale } from "./fit-scale";
import { VisitorHeader } from "./visitor-header";

const noop = () => {};

/** The desktop preview is a laptop browser this wide, scaled down to the box. */
const DESKTOP_WIDTH = DEVICES.web.width;

/** What to draw: a screen of the editor's graph, or a screen of a list (the gallery). */
type PreviewSource =
  | {
      definition: FunnelDefinitionV2;
      nodeId: string;
      /** A content variant to show instead of the screen's own copy (null: its own). */
      variant?: string | null;
      steps?: undefined;
      step?: undefined;
    }
  | {
      steps: FunnelStepDef[];
      step: FunnelStepDef;
      definition?: undefined;
      nodeId?: undefined;
      variant?: undefined;
    };

type ScreenPreviewProps = { slug: string } & PreviewSource &
  (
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
 * header, the progress bar and the funnel's own column, laid out at the device's real size. The
 * screen is `definition.nodes[nodeId]` drawn through its template (with `variant`'s copy when one
 * is asked for), or a screen of a v1 list, drawn as the chain it plays as.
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
  const { slug, device = "phone" } = props;
  const { steps, definition: given } = props;
  const graph = useMemo(() => given ?? toV2({ version: 1, steps: steps ?? [] }), [given, steps]);
  const nodeId = props.nodeId ?? props.step?.id ?? "";
  const variant = props.variant ?? null;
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
    <DeviceFrame framed device={device} address={`/f/${slug}`} scrollResetKey={nodeId}>
      <PreviewContent slug={slug} graph={graph} nodeId={nodeId} variant={variant} />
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

/**
 * The shortest way from the start to `id` (node ids, `id` last): the path the preview's progress
 * bar and Back assume. Just `[id]` for a screen the start doesn't reach.
 */
export function pathTo(graph: FunnelDefinitionV2, id: string): string[] {
  const before = new Map<string, string | null>([[graph.start, null]]);
  const queue = [graph.start];
  for (let at = queue.shift(); at !== undefined; at = queue.shift()) {
    if (at === id) break;
    for (const edge of graph.edges) {
      if (edge.from !== at || before.has(edge.to)) continue;
      before.set(edge.to, at);
      queue.push(edge.to);
    }
  }
  if (!before.has(id)) return [id];
  const path: string[] = [];
  for (let at: string | null | undefined = id; at != null; at = before.get(at)) path.unshift(at);
  return path;
}

/**
 * The screen as the runtime draws it, with `variant`'s copy merged in (and no variants left to
 * pick from), or its own copy.
 */
function previewStep(graph: FunnelDefinitionV2, id: string, variant: string | null) {
  const node = Object.hasOwn(graph.nodes, id) ? graph.nodes[id] : undefined;
  if (!node || isUnionNode(node)) return undefined;
  const chosen = node.variants?.find((v) => v.id === variant);
  if (!chosen) return { ...node, id };
  // A variant only holds slots of its own template (the schema checks), so the merge is the
  // same screen with other copy; TypeScript can't pair the two through the template union.
  const { variants: _variants, ...rest } = node;
  void _variants;
  return { ...rest, id, content: { ...node.content, ...chosen.content } } as FunnelStep;
}

/** What the viewport holds: the same pieces as the test run (try/try-funnel.tsx). */
function PreviewContent({
  slug,
  graph,
  nodeId,
  variant,
}: {
  slug: string;
  graph: FunnelDefinitionV2;
  nodeId: string;
  variant: string | null;
}) {
  const step = previewStep(graph, nodeId, variant);
  if (!step) return null;
  const path = pathTo(graph, nodeId);
  const { template } = step;
  const showProgress = PROGRESS_STEP_TYPES.has(template);
  const canGoBack = path.length > 1 && !NO_BACK_STEP_TYPES.has(template) && template !== "paywall";
  const ctx = contextOf(graph, { answers: {}, topIssues: [] });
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
        <FunnelPreviewScope slug={slug} graph={graph}>
          <div key={`${nodeId}:${variant ?? ""}`} className="flex flex-1 flex-col gap-5">
            {showProgress && (
              <FunnelProgressBar
                value={progressOf(graph, path, step, ctx)}
                canGoBack={canGoBack}
                onBack={noop}
              />
            )}
            <div className="flex flex-1 flex-col">
              {/* No answers yet: personalized copy shows its fallback. */}
              <FunnelScreen
                step={step}
                ctx={{ answers: {}, questionAnswers: {}, topIssues: [] }}
                onNext={noop}
              />
            </div>
          </div>
        </FunnelPreviewScope>
      </div>
    </>
  );
}
