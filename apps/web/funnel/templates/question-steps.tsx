"use client";

import {
  VOICE_CHECK_KEY,
  type FunnelTemplateOption,
  type MultiChoiceTemplateId,
  type SingleChoiceTemplateId,
} from "@speakup/shared";
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react";
import { Mascot } from "@/components/mascot";
import { publicEnv } from "@/lib/env";
import { track } from "../analytics";
import { LessonVideo } from "../lesson-video";
import { OPTIONS_PROVIDERS, PERSONALIZERS, renderText } from "../personalize";
import { useIsFunnelStill } from "../preview";
import { useFunnelStore } from "../store";
import {
  Card,
  ContinueButton,
  FunnelSheet,
  OPTION_LIST_CLASS,
  OptionButton,
  QuoteCard,
  StepHeading,
  Tick,
} from "../ui";
import { ScreenArt, ScreenImage } from "./art";
import type { FunnelNode } from "../types";
import type { StepProps } from "./props";
import { Icon } from "@/components/icons";

/** Tiny haptic tick on phones that support it (like the reference funnel). */
function vibrate() {
  try {
    navigator.vibrate?.(8);
  } catch {
    // Not supported or blocked: no-op.
  }
}

type Reaction = NonNullable<FunnelTemplateOption["reaction"]>;
/** A choice's option: its own (with looks) or one from an options provider (label and value). */
type ChoiceOption = Pick<FunnelTemplateOption, "value" | "label"> &
  Partial<Omit<FunnelTemplateOption, "value" | "label">>;

/** An option's photo, filling its grid card. */
const optionMedia = (option: ChoiceOption) =>
  option.image && <ScreenImage image={option.image} className="size-full object-cover" />;

/** Today as YYYY-MM-DD in the visitor's time zone: the earliest date the picker offers. */
const today = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
};

/**
 * One answer; tapping it saves and moves on immediately (no Continue needed). An option with a
 * reaction first opens its drawer, and one that picks a date opens a date picker; Continue there
 * moves on.
 */
export function SingleChoiceStep<T extends SingleChoiceTemplateId>({
  step,
  content,
  ctx,
  onNext,
}: StepProps<T>) {
  // A generic step can't be read field by field; it is one of the SingleChoiceTemplateId templates' nodes.
  const node = step as FunnelNode<SingleChoiceTemplateId>;
  const { question } = content;
  const options: ChoiceOption[] = Array.isArray(content.options)
    ? content.options
    : OPTIONS_PROVIDERS[content.options.provider](ctx);
  const current = ctx.questionAnswers[question.key];
  const dateKey = `${question.key}-date`;
  // The pick whose drawer or date picker is open.
  const [open, setOpen] = useState<ChoiceOption | null>(null);
  const [date, setDate] = useState(() => {
    const own = ctx.questionAnswers[dateKey];
    return typeof own === "string" ? own : "";
  });
  const reaction: Reaction | undefined = open?.reaction;
  const reactionHeading = reaction?.heading && renderText(reaction.heading, ctx.answers);
  const reactionBody = reaction && renderText(reaction.body, ctx.answers);
  const look = content.layout ?? "list";
  const bottom = node.template === "single_choice_bottom";
  return (
    // single_choice_bottom: the question at the top, the options at the bottom in thumb reach.
    <div
      className={
        bottom
          ? "flex flex-1 flex-col gap-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
          : "flex flex-col gap-6"
      }
    >
      <ScreenArt mascot={content.mascot} image={content.image} />
      <StepHeading
        title={renderText(content.heading, ctx.answers)}
        subtitle={content.subtitle && renderText(content.subtitle, ctx.answers)}
      />
      {content.quote && <QuoteCard>{renderText(content.quote, ctx.answers)}</QuoteCard>}
      <div className={`${bottom ? "mt-auto " : ""}${OPTION_LIST_CLASS[look]}`}>
        {options.map((option, i) => (
          <OptionButton
            key={option.value}
            index={i}
            look={look}
            label={option.label}
            hint={option.hint}
            media={optionMedia(option)}
            selected={current === option.value || open?.value === option.value}
            onClick={() => {
              vibrate();
              track("funnel_answer", { step: node.id, value: option.value });
              if (option.reaction || option.pickDate) setOpen(option);
              else onNext({ [question.key]: option.value });
            }}
          />
        ))}
      </div>
      {open?.pickDate && (
        <FunnelSheet label={open.label}>
          <p className="mb-4 font-display text-xl leading-snug font-semibold">{open.label}</p>
          <label className="mb-6 flex flex-col gap-2 text-sm font-semibold text-muted">
            Date
            <input
              type="date"
              min={today()}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="min-h-12 rounded-2xl border-[1.5px] border-line bg-page px-4 text-base text-ink"
            />
          </label>
          <button
            type="button"
            disabled={date === ""}
            className="btn btn-primary min-h-14 w-full text-[17px]"
            onClick={() => onNext({ [question.key]: open.value, [dateKey]: date })}
          >
            Continue
          </button>
        </FunnelSheet>
      )}
      {open && !open.pickDate && reactionBody && (
        <FunnelSheet label={reactionHeading || reactionBody}>
          {reactionHeading && (
            <p className="mb-2 font-display text-xl leading-snug font-semibold">
              {reactionHeading}
            </p>
          )}
          <p className="mb-6 text-base leading-relaxed text-muted">{reactionBody}</p>
          <button
            type="button"
            className="btn btn-primary min-h-14 w-full text-[17px]"
            onClick={() => onNext({ [question.key]: open.value })}
          >
            Continue
          </button>
        </FunnelSheet>
      )}
    </div>
  );
}

/**
 * Several answers, then Continue. Where it goes next can depend on the pick (`route`). With a
 * `max`, the other options are disabled once that many are picked.
 */
export function MultiChoiceStep<T extends MultiChoiceTemplateId>({
  step,
  content,
  ctx,
  onNext,
}: StepProps<T>) {
  // A generic step can't be read field by field; it is one of the MultiChoiceTemplateId templates' nodes.
  const node = step as FunnelNode<MultiChoiceTemplateId>;
  const { question } = content;
  const [picked, setPicked] = useState<string[]>(() => {
    const own = ctx.questionAnswers[question.key];
    return Array.isArray(own) ? own : [];
  });
  const toggle = (value: string) =>
    setPicked((p) => (p.includes(value) ? p.filter((v) => v !== value) : [...p, value]));
  const full = content.max !== undefined && picked.length >= content.max;
  const look = content.layout ?? "list";
  // multi_choice_bottom: options and Continue together at the bottom, in thumb reach.
  const bottom = node.template === "multi_choice_bottom";
  return (
    <div className="flex flex-1 flex-col gap-6">
      <ScreenArt mascot={content.mascot} image={content.image} />
      <StepHeading
        title={renderText(content.heading, ctx.answers)}
        subtitle={content.subtitle && renderText(content.subtitle, ctx.answers)}
      />
      <AtBottom on={bottom}>
        <div className={OPTION_LIST_CLASS[look]}>
          {content.options.map((option, i) => {
            const selected = picked.includes(option.value);
            return (
              <OptionButton
                key={option.value}
                index={i}
                multi
                look={look}
                label={option.label}
                hint={option.hint}
                media={optionMedia(option)}
                selected={selected}
                disabled={full && !selected}
                onClick={() => {
                  vibrate();
                  toggle(option.value);
                }}
              />
            );
          })}
        </div>
        <ContinueButton
          disabled={picked.length === 0}
          onClick={() => {
            track("funnel_answer", { step: node.id, value: picked });
            onNext({ [question.key]: picked });
          }}
        >
          {content.buttonLabel ?? "Continue"}
        </ContinueButton>
      </AtBottom>
    </div>
  );
}

/** Pushes its children to the bottom of the step when `on`; otherwise adds no element at all. */
function AtBottom({ on, children }: { on: boolean; children: ReactNode }) {
  return on ? <div className="mt-auto flex flex-col gap-6">{children}</div> : <>{children}</>;
}

/** 1–5 rating with a native range input (keyboard + screen-reader friendly). */
export function SliderStep({ step, content, ctx, onNext }: StepProps<"slider">) {
  const { question } = content;
  const [value, setValue] = useState(() => {
    const own = ctx.questionAnswers[question.key];
    return typeof own === "number" ? own : 3;
  });
  const title = renderText(content.heading, ctx.answers);
  return (
    <div className="flex flex-1 flex-col gap-8">
      <ScreenArt mascot={content.mascot} image={content.image} />
      <StepHeading title={title} />
      <Card className="flex flex-col gap-4 py-7">
        <p
          className="text-center font-display text-7xl leading-none font-semibold text-brand tabular-nums"
          aria-hidden
        >
          {value}
        </p>
        <input
          type="range"
          min={1}
          max={5}
          step={1}
          value={value}
          onChange={(e) => setValue(Number(e.target.value))}
          aria-label={title}
          aria-valuetext={`${value} out of 5`}
          className="range"
          // WebKit has no ::-moz-range-progress, so `.range` paints the filled part from this.
          style={{ "--range-fill": `${((value - 1) / 4) * 100}%` } as CSSProperties}
        />
        <div className="flex justify-between text-sm font-semibold text-muted">
          <span>{renderText(content.lowLabel, ctx.answers)}</span>
          <span>{renderText(content.highLabel, ctx.answers)}</span>
        </div>
      </Card>
      <ContinueButton
        onClick={() => {
          track("funnel_answer", { step: step.id, value });
          onNext({ [question.key]: value });
        }}
      >
        {content.buttonLabel ?? "Continue"}
      </ContinueButton>
    </div>
  );
}

/**
 * A calm screen between questions. A personalizer writes the copy from an earlier answer; a
 * heading or body in the content (or a variant) is used instead where given.
 */
export function StatementStep({ step, content, ctx, onNext }: StepProps<"statement">) {
  const markCompleted = useFunnelStore((s) => s.markCompleted);
  const personalized = content.personalizer ? PERSONALIZERS[content.personalizer](ctx) : undefined;
  const title = content.heading ? renderText(content.heading, ctx.answers) : personalized?.title;
  const body = content.body ? renderText(content.body, ctx.answers) : personalized?.body;
  return (
    <div className="flex flex-1 flex-col gap-6">
      <div className="flex flex-1 flex-col justify-center gap-4 py-8">
        <ScreenArt
          mascot={content.mascot}
          image={content.image}
          video={content.video}
          mascotSize={112}
        />
        <h1 className="font-display text-[30px] leading-[1.1] font-semibold text-balance">
          {title}
        </h1>
        <p className="text-lg leading-relaxed text-muted">{body}</p>
      </div>
      <ContinueButton
        onClick={() => {
          markCompleted(step.id);
          onNext();
        }}
      >
        {content.buttonLabel ?? "Continue"}
      </ContinueButton>
    </div>
  );
}

/** Mini-lesson: Continue unlocks after `unlockAfterSec` or when the video ends. */
export function VideoStep({ step, content, ctx, onNext }: StepProps<"video">) {
  const markCompleted = useFunnelStore((s) => s.markCompleted);
  const alreadyDone = useFunnelStore((s) => s.completed.includes(step.id));
  const [unlocked, setUnlocked] = useState(alreadyDone);
  const [secondsLeft, setSecondsLeft] = useState(content.unlockAfterSec);
  const videoUrl = publicEnv.NEXT_PUBLIC_FUNNEL_LESSON_VIDEO_URL;
  const label = content.buttonLabel ?? "Continue";
  // Held still (the editor's board): no countdown and no player, a picture of the screen.
  const still = useIsFunnelStill();

  useEffect(() => {
    if (unlocked || still) return;
    const timer = setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          setUnlocked(true);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [unlocked, still]);

  return (
    <div className="flex flex-1 flex-col gap-6">
      <StepHeading title={renderText(content.heading, ctx.answers)} />
      {still ? (
        <div className="flex aspect-video w-full flex-col items-center justify-center gap-2 rounded-3xl bg-ink text-sm font-semibold text-card">
          <Icon name="play" className="size-10" />
          Lesson video
        </div>
      ) : videoUrl ? (
        <LessonVideo src={videoUrl} onEnded={() => setUnlocked(true)} />
      ) : (
        <div className="flex aspect-video w-full flex-col items-center justify-center gap-2 rounded-3xl border border-line bg-card text-sm font-semibold text-muted">
          <Mascot mood="thinking" size={64} />
          Video coming soon
        </div>
      )}
      <ul className="flex flex-col gap-3">
        {content.takeaways.map((t) => (
          <li key={t} className="flex gap-3 text-ink/90">
            <Tick />
            {renderText(t, ctx.answers)}
          </li>
        ))}
      </ul>
      <ContinueButton
        disabled={!unlocked}
        onClick={() => {
          markCompleted(step.id);
          onNext();
        }}
      >
        {unlocked ? label : `${label} in ${secondsLeft}s`}
      </ContinueButton>
    </div>
  );
}

type MicState = "idle" | "asking" | "denied" | "unsupported";

/** Per-browser help for re-enabling a blocked microphone. */
function micHelp(): string {
  const ua = navigator.userAgent;
  if (/iPhone|iPad/.test(ua))
    return "On iPhone: Settings → Safari → Microphone → Allow, then reload this page.";
  if (/Firefox/.test(ua))
    return "In Firefox: click the microphone icon in the address bar and remove the block, then try again.";
  if (/Safari/.test(ua) && !/Chrome/.test(ua))
    return "In Safari: Safari menu → Settings for This Website → Microphone → Allow.";
  return "Click the lock or microphone icon next to the address bar, set Microphone to Allow, then try again.";
}

/** Explains why we need the mic, then asks the browser. The stream is closed right away. */
export function MicPermissionStep({ step, content, ctx, onNext }: StepProps<"mic_permission">) {
  const markCompleted = useFunnelStore((s) => s.markCompleted);
  const [state, setState] = useState<MicState>("idle");
  const done = useRef(false);

  const ask = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      track("mic_permission_result", { result: "unsupported" });
      setState("unsupported");
      return;
    }
    setState("asking");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop()); // just checking permission
      if (done.current) return;
      done.current = true;
      track("mic_permission_result", { result: "granted" });
      markCompleted(step.id);
      // A skippable check saves the choice: it picks the screen's exit.
      onNext(content.skipLabel ? { [VOICE_CHECK_KEY]: "taken" } : undefined);
    } catch (err) {
      const name = err instanceof DOMException ? err.name : "";
      const result = name === "NotFoundError" ? "unsupported" : "denied";
      track("mic_permission_result", { result });
      setState(result);
    }
  };

  return (
    <div className="flex flex-1 flex-col gap-6">
      <Mascot mood="listening" size={104} className="-ml-2" />
      <StepHeading
        title={
          content.heading
            ? renderText(content.heading, ctx.answers)
            : "Next: a 45-second speaking check"
        }
        subtitle={
          content.subtitle
            ? renderText(content.subtitle, ctx.answers)
            : "You’ll read a short paragraph out loud. We need your microphone to record it."
        }
      />
      <Card className="flex flex-col gap-1.5 bg-lav text-on-pastel">
        <p className="flex items-center gap-2 font-bold">
          <Icon name="lock" className="size-[18px] text-brand" />
          Your recording is private
        </p>
        <p className="text-sm text-on-pastel-muted">
          It’s used only to analyze your speaking, and it’s deleted if you don’t create an account.
        </p>
      </Card>
      {state === "denied" && (
        <p role="alert" className="font-medium text-danger">
          Microphone access is blocked. {micHelp()}
        </p>
      )}
      {state === "unsupported" && (
        <p role="alert" className="font-medium text-danger">
          We couldn’t find a microphone, or this browser can’t record audio. Try a recent Chrome,
          Safari, Firefox or Edge.
        </p>
      )}
      <ContinueButton onClick={() => void ask()} disabled={state === "asking"}>
        {state === "asking"
          ? "Waiting for permission…"
          : state === "idle"
            ? (content.buttonLabel ?? "Allow microphone")
            : "Try again"}
      </ContinueButton>
      {content.skipLabel && (
        // The voice check is optional here: always visible, never blocked by the microphone.
        <button
          type="button"
          onClick={() => {
            done.current = true;
            track("funnel_voice_check_skipped", { step: step.id });
            markCompleted(step.id);
            onNext({ [VOICE_CHECK_KEY]: "skipped" });
          }}
          className="btn btn-secondary -mt-2 min-h-12 w-full"
        >
          {content.skipLabel}
        </button>
      )}
    </div>
  );
}
