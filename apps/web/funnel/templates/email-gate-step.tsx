"use client";

import { SetFunnelEmailBodySchema } from "@speakup/shared";
import { useState } from "react";
import { track } from "../analytics";
import { funnelApi } from "../api";
import { renderText } from "../personalize";
import { useIsFunnelPreview } from "../preview";
import { useFunnelStore } from "../store";
import { ContinueButton, StepHeading } from "../ui";
import type { StepProps } from "./props";

/** The chips under the field: one tap finishes the address. */
const DOMAINS = ["gmail.com", "icloud.com", "outlook.com", "yahoo.com", "hotmail.com"] as const;

/** Common typos of the big domains, and what was meant. */
const TYPOS: Record<string, string> = {
  "gmial.com": "gmail.com",
  "gmal.com": "gmail.com",
  "gmai.com": "gmail.com",
  "gnail.com": "gmail.com",
  "gmail.co": "gmail.com",
  "gmail.con": "gmail.com",
  "gmail.cm": "gmail.com",
  "icloud.co": "icloud.com",
  "icoud.com": "icloud.com",
  "iclod.com": "icloud.com",
  "outlok.com": "outlook.com",
  "outlook.co": "outlook.com",
  "hotmial.com": "hotmail.com",
  "hotmail.co": "hotmail.com",
  "hotmai.com": "hotmail.com",
  "yaho.com": "yahoo.com",
  "yahoo.co": "yahoo.com",
};

/** The address with its domain's typo fixed ("anna@gmial.com" → "anna@gmail.com"), or null. */
export function emailSuggestion(email: string): string | null {
  const at = email.lastIndexOf("@");
  if (at < 1) return null;
  const fixed = TYPOS[email.slice(at + 1).toLowerCase()];
  return fixed ? `${email.slice(0, at)}@${fixed}` : null;
}

const isEmail = (email: string) => SetFunnelEmailBodySchema.shape.email.safeParse(email).success;

/**
 * The email gate (Unmuted v1, screen 26): only an email before the paywall, no password and no
 * account (that's made after payment). Domain chips finish the address, a typo gets a one-tap
 * fix, and an optional checkbox asks for the weekly tip. Saved on the guest session; the funnel
 * moves on only once it's stored.
 */
export function EmailGateStep({ step, content, ctx, onNext }: StepProps<"email_gate">) {
  const preview = useIsFunnelPreview();
  const token = useFunnelStore((s) => s.guestToken);
  const markCompleted = useFunnelStore((s) => s.markCompleted);
  const [email, setEmail] = useState("");
  const [optIn, setOptIn] = useState(false);
  const [state, setState] = useState<"idle" | "saving" | "failed">("idle");
  const trimmed = email.trim();
  const suggestion = emailSuggestion(trimmed);
  const local = trimmed.split("@")[0] ?? "";

  const submit = async () => {
    if (preview) return;
    setState("saving");
    try {
      if (!token) throw new Error("No guest session yet");
      await funnelApi.setEmail(token, { email: trimmed, marketingOptIn: optIn });
      track("funnel_email_submitted", {
        step: step.id,
        domain: trimmed.split("@")[1]?.toLowerCase() ?? "",
        opt_in: optIn,
      });
      markCompleted(step.id);
      onNext();
    } catch {
      setState("failed");
    }
  };

  return (
    <div className="flex flex-1 flex-col gap-6">
      <StepHeading
        title={
          content.heading
            ? renderText(content.heading, ctx.answers)
            : "Your plan is ready. Where should we send it?"
        }
        subtitle={content.subtitle && renderText(content.subtitle, ctx.answers)}
      />
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-2 text-sm font-semibold text-muted">
          Email
          <input
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setState("idle");
            }}
            placeholder="you@example.com"
            className="min-h-14 rounded-2xl border-[1.5px] border-line bg-card px-4 text-[17px] text-ink"
          />
        </label>
        {suggestion ? (
          <button
            type="button"
            onClick={() => setEmail(suggestion)}
            className="self-start text-sm font-semibold text-brand underline underline-offset-2"
          >
            Did you mean {suggestion}?
          </button>
        ) : (
          !trimmed.includes("@") &&
          local !== "" && (
            <div className="flex flex-wrap gap-2">
              {DOMAINS.map((domain) => (
                <button
                  key={domain}
                  type="button"
                  onClick={() => setEmail(`${local}@${domain}`)}
                  className="min-h-10 rounded-full bg-card px-3.5 text-sm font-semibold text-ink shadow-soft-sm"
                >
                  @{domain}
                </button>
              ))}
            </div>
          )
        )}
        {content.optInLabel && (
          <label className="flex items-start gap-3 text-[15px] text-ink">
            <input
              type="checkbox"
              checked={optIn}
              onChange={(e) => setOptIn(e.target.checked)}
              className="mt-0.5 size-5 shrink-0 accent-brand"
            />
            {content.optInLabel}
          </label>
        )}
        <p className="text-sm text-muted">We&apos;ll only use it to save your plan. No spam.</p>
        {state === "failed" && (
          <p role="alert" className="font-medium text-danger">
            We couldn&apos;t save your email. Check your connection and try again.
          </p>
        )}
      </div>
      <ContinueButton
        onClick={() => void submit()}
        disabled={!isEmail(trimmed) || state === "saving"}
      >
        {content.buttonLabel ?? "Show my plan"}
      </ContinueButton>
    </div>
  );
}
