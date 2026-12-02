"use client";

import { Header, PrimaryButton, TextLink, cx, ui } from "@/components/ui/ui";
import { ERRORS } from "@/content/errors";
import { resetFunnel } from "@/lib/store";

/** Friendly fallback for crashes and unknown links. Answers stay saved, so "Try again" usually lands back in place. */
export function ErrorScreen({ onRetry, notFound }: { onRetry?: () => void; notFound?: boolean }) {
  const c = notFound ? ERRORS.notFound : ERRORS.crash;
  return (
    <div className={ui.screen}>
      <Header />
      <div className={cx(ui.head, ui.stack)}>
        <h1 className={ui.title}>{c.title}</h1>
        <p className={cx(ui.body, ui.muted)}>{c.body}</p>
      </div>
      <div className={ui.cta}>
        {onRetry ? (
          <PrimaryButton onClick={onRetry}>{ERRORS.retry}</PrimaryButton>
        ) : (
          // Full reload on purpose: after a crash, start from a clean page instead of client navigation.
          // eslint-disable-next-line @next/next/no-location-assign-relative-destination
          <PrimaryButton onClick={() => (window.location.href = "/")}>
            {ERRORS.backToStart}
          </PrimaryButton>
        )}
        <TextLink
          onClick={() => {
            resetFunnel();
            // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full reload clears in-memory state
            window.location.href = "/";
          }}
        >
          {ERRORS.startOver}
        </TextLink>
      </div>
    </div>
  );
}
