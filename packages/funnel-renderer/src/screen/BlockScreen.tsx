import {
  CUSTOM_BLOCKS,
  walkBlocks,
  type BlockScreenContent,
  type FunnelAnswerValue,
  type FunnelSessionAnswers,
  type InputBlock,
} from "@speakup/shared";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { headingId } from "../blocks/content";
import {
  BlockContext,
  colorVar,
  cx,
  defaultAssetUrl,
  toneVars,
  type BlockContextValue,
} from "../blocks/context";
import { LineIcon } from "../blocks/icons";
import { Blocks } from "../blocks/index";
import { EMAIL_PATTERN } from "../blocks/Input";
import type { FunnelPlayerEvent } from "../core/session";
import type { Chapter } from "../core/walk";
import type { CustomBlockComponents } from "../custom";
import s from "./screen.module.css";

/**
 * One block screen: its background, the header (Back and the progress bar), and its blocks in a
 * column that fills the screen, so a block with `margin.top: "auto"` sits at the bottom. The
 * screen knows whether its answers are complete; where it leads is the player's business.
 */

export interface BlockScreenSubmission {
  /** The exit button pressed; none when the screen is submitted (its answers pick the exit). */
  exit?: string;
  /** The lead's email, when the screen has an email input and the visitor typed one. */
  email?: string;
}

export interface BlockScreenProps {
  nodeId: string;
  /** The content to draw (the variation's, already merged: `blockVariantContent`). */
  content: BlockScreenContent;
  answers: FunnelSessionAnswers;
  setAnswer: (key: string, value: FunnelAnswerValue | undefined) => void;
  onSubmit: (submission: BlockScreenSubmission) => void;
  /** Fills a plain piece of text for this visitor (`fillText`). */
  fill: (text: string) => string;
  sessionId: string;
  onEvent: (event: FunnelPlayerEvent) => void;
  custom?: Partial<CustomBlockComponents>;
  assetUrl?: (id: string) => string;
  /** Goes back a screen; no Back button without it (or when the screen turns it off). */
  onBack?: () => void;
  /** 0..1 for the header's bar; no bar without it (nor with a chapter, whose rail replaces it). */
  progress?: number;
  /** The chapter the screen is in: its name heads the screen and a rail shows every chapter. */
  chapter?: Chapter;
  /** The app's logo, in the middle of the header. */
  logo?: ReactNode;
}

/** Whether an input block holds what it needs: a valid email, a required text typed. */
function inputComplete(block: InputBlock, answers: FunnelSessionAnswers, email: string): boolean {
  if (block.kind === "email") {
    const typed = email.trim();
    return block.required || typed !== "" ? EMAIL_PATTERN.test(typed) : true;
  }
  if (!block.required || !block.question) return true;
  const answer = Object.hasOwn(answers, block.question.key)
    ? answers[block.question.key]
    : undefined;
  return typeof answer === "string" && answer.trim() !== "";
}

/** Whether every input on the screen holds what it needs (what any submit needs). */
function inputsComplete(
  content: BlockScreenContent,
  answers: FunnelSessionAnswers,
  email: string,
): boolean {
  let complete = true;
  walkBlocks(content.blocks, (block) => {
    if (block.type === "input") complete &&= inputComplete(block, answers, email);
  });
  return complete;
}

/** Whether every answer the screen asks for is there (what a `next` button needs). */
export function screenComplete(
  content: BlockScreenContent,
  answers: FunnelSessionAnswers,
  email: string,
): boolean {
  let complete = true;
  const has = (key: string) => (Object.hasOwn(answers, key) ? answers[key] : undefined);
  walkBlocks(content.blocks, (block) => {
    if (block.type === "options") {
      const answer = has(block.question.key);
      if (block.mode === "multi") {
        complete &&= Array.isArray(answer) && answer.length > 0;
        return;
      }
      const option = block.options.find((o) => o.value === answer);
      complete &&= option !== undefined;
      if (option?.pickDate) complete &&= typeof has(`${block.question.key}-date`) === "string";
    } else if (block.type === "input") {
      complete &&= inputComplete(block, answers, email);
    } else if (block.type === "custom" && block.component === "minutes_dials") {
      const props = CUSTOM_BLOCKS.minutes_dials.safeParse(block.props);
      if (props.success) complete &&= has(props.data.question.key) !== undefined;
    }
  });
  return complete;
}

/** The screen's title: its first level-1 heading, else its first heading. Names its questions. */
function firstHeading(content: BlockScreenContent): string | undefined {
  let title: string | undefined;
  let any: string | undefined;
  walkBlocks(content.blocks, (block) => {
    if (block.type !== "heading") return;
    any ??= block.id;
    if (!title && (block.level ?? 1) === 1) title = block.id;
  });
  return title ?? any;
}

const isDarkTone = (background: BlockScreenContent["background"]) =>
  background === "dark" || background === "text";

/**
 * One rail across the funnel's chapters with a circle at each boundary (v1's header): passed
 * chapters filled, the one being worked towards ringed, the rail filled to here.
 */
function ChapterRail({ chapter }: { chapter: Chapter }) {
  const { label, index, count, fill } = chapter;
  const at = index + Math.min(1, fill);
  return (
    <div
      className={s.rail}
      role="progressbar"
      aria-label="Progress"
      aria-valuemin={0}
      aria-valuemax={count}
      aria-valuenow={Math.round(at * 100) / 100}
      aria-valuetext={`Stage ${index + 1} of ${count}: ${label}`}
    >
      <span className={s.railTrack}>
        <span className={s.railFill} style={{ transform: `scaleX(${at / count})` }} />
      </span>
      {Array.from({ length: count + 1 }, (_, k) => {
        const state = k <= index ? "done" : k === index + 1 ? "now" : "next";
        return (
          <span
            key={k}
            data-chapter-node={state}
            className={cx(s.railNode, state === "done" && s.railDone, state === "now" && s.railNow)}
            style={{ left: `${(k * 100) / count}%` }}
          />
        );
      })}
    </div>
  );
}

interface Reaction {
  heading?: string;
  body: string;
  then?: () => void;
}

/** The drawer a pick's reaction opens ("You're not alone…"), closed with Continue. */
function ReactionSheet({
  reaction,
  onClose,
}: {
  reaction: Reaction;
  onClose: (go: boolean) => void;
}) {
  const titleId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Focus moves into the drawer; when it closes it goes back to what opened it (the option).
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    button.current?.focus();
    return () => {
      if (opener?.isConnected) opener.focus();
    };
  }, []);
  /** Tab and Shift+Tab go round the drawer's own controls while it's open (a modal). */
  const trap = (event: KeyboardEvent) => {
    if (event.key !== "Tab" || !dialog.current) return;
    const focusable = [
      ...dialog.current.querySelectorAll<HTMLElement>(
        "button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])",
      ),
    ];
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };
  return (
    <div className={s.sheetWrap}>
      <div className={s.scrim} aria-hidden="true" onClick={() => onClose(false)} />
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby={reaction.heading ? titleId : undefined}
        aria-label={reaction.heading ? undefined : reaction.body}
        className={s.sheet}
        onKeyDown={(event) => {
          if (event.key === "Escape") onClose(false);
          trap(event);
        }}
      >
        <span className={s.grabber} aria-hidden="true" />
        {reaction.heading && (
          <h2 id={titleId} className={s.sheetTitle}>
            {reaction.heading}
          </h2>
        )}
        <p className={s.sheetBody}>{reaction.body}</p>
        <button ref={button} type="button" className={s.sheetButton} onClick={() => onClose(true)}>
          Continue
        </button>
      </div>
    </div>
  );
}

export function BlockScreen({
  nodeId,
  content,
  answers,
  setAnswer,
  onSubmit,
  fill,
  sessionId,
  onEvent,
  custom = {},
  assetUrl = defaultAssetUrl,
  onBack,
  progress,
  chapter,
  logo,
}: BlockScreenProps) {
  const [email, setEmail] = useState("");
  const [reaction, setReaction] = useState<Reaction | undefined>();
  const canSubmit = screenComplete(content, answers, email);
  const inputsDone = inputsComplete(content, answers, email);
  const title = firstHeading(content);

  // Every way of submitting (the next button, a progress that moves on, a custom block's next)
  // goes through here, so a screen whose inputs aren't valid can't be left this way: on the email
  // gate that would leave without the email. Only the inputs are checked: a pick that leaves on
  // its own submits before its answer is back in `answers`. Exit buttons don't submit.
  const submit = useCallback(() => {
    if (!inputsDone) return;
    onSubmit(email.trim() === "" ? {} : { email: email.trim() });
  }, [onSubmit, email, inputsDone]);
  const leave = useCallback((exit: string) => onSubmit({ exit }), [onSubmit]);

  const context = useMemo<BlockContextValue>(
    () => ({
      nodeId,
      answers,
      setAnswer,
      fill,
      assetUrl,
      submit,
      leave,
      canSubmit,
      email,
      setEmail,
      react: (shown, then) => setReaction({ ...shown, then }),
      titleId: title && headingId(nodeId, title),
      custom,
      sessionId,
      onEvent,
    }),
    [
      nodeId,
      answers,
      setAnswer,
      fill,
      assetUrl,
      submit,
      leave,
      canSubmit,
      email,
      title,
      custom,
      sessionId,
      onEvent,
    ],
  );

  const header = content.chrome?.header !== false;
  const back = content.chrome?.back !== false && onBack;
  const image = content.backgroundImage;
  const imageSrc = image && (image.src ?? (image.asset ? assetUrl(image.asset) : undefined));
  return (
    <BlockContext.Provider value={context}>
      <div
        className={cx(s.screen, isDarkTone(content.background) && s.onDark)}
        data-node-id={nodeId}
        // The app may paint the window around the column to match (CSS :has on data-tone).
        data-tone={isDarkTone(content.background) ? "dark" : "light"}
        style={{
          ...toneVars(content.background),
          backgroundColor: colorVar(content.background ?? "background"),
          color: "var(--fb-on)",
        }}
      >
        {imageSrc && (
          <img src={imageSrc} alt={image.alt} className={s.backgroundImage} decoding="async" />
        )}
        <div className={cx(s.column, content.width === "full" && s.full)}>
          {header && (back || progress !== undefined || logo || chapter) && (
            <div className={s.header}>
              <div className={s.headerRow}>
                {back && (
                  <button type="button" className={s.back} aria-label="Back" onClick={back}>
                    <LineIcon name="back" size={24} />
                  </button>
                )}
                {logo ? (
                  <div className={s.logo}>{logo}</div>
                ) : (
                  chapter && <span className={s.chapterTitle}>{chapter.label}</span>
                )}
              </div>
              {chapter ? (
                <ChapterRail chapter={chapter} />
              ) : (
                progress !== undefined && (
                  <div
                    role="progressbar"
                    aria-label="Progress"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(progress * 100)}
                    className={s.track}
                  >
                    <span className={s.trackFill} style={{ transform: `scaleX(${progress})` }} />
                  </div>
                )
              )}
            </div>
          )}
          <div className={s.body} data-screen-body="">
            <Blocks blocks={content.blocks} />
          </div>
        </div>
        {reaction && (
          <ReactionSheet
            reaction={reaction}
            onClose={(go) => {
              setReaction(undefined);
              if (go) reaction.then?.();
            }}
          />
        )}
      </div>
    </BlockContext.Provider>
  );
}
