"use client";

import { useCallback, useSyncExternalStore } from "react";
import { z } from "zod";

/*
 * Whether the editor's preview is shown or hidden (the arrow tab on its edge), remembered in this
 * browser so the editor opens the way the admin last left it. A convenience, not a record:
 * storage can be blocked or cleared, so every access is wrapped and falls back to shown.
 */

const KEY = "speakup.funnel-preview-shown";
const EVENT = "speakup:funnel-preview-shown";
const DEFAULT = true;
const storedSchema = z.enum(["true", "false"]).transform((value) => value === "true");
// Used when storage throws (blocked site data), so the tab still works on this page.
let unsaved = DEFAULT;

function read(): boolean {
  try {
    const parsed = storedSchema.safeParse(window.localStorage.getItem(KEY));
    return parsed.success ? parsed.data : DEFAULT;
  } catch {
    return unsaved;
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/**
 * Whether the preview is shown, and a setter. The server snapshot is "shown", so the server
 * render and hydration agree; a stored "hidden" applies right after.
 */
export function usePreviewShown(): [boolean, (shown: boolean) => void] {
  const shown = useSyncExternalStore(subscribe, read, () => DEFAULT);
  const setShown = useCallback((next: boolean) => {
    unsaved = next;
    try {
      window.localStorage.setItem(KEY, String(next));
    } catch {
      // Storage blocked: `unsaved` keeps the choice for this page; it just isn't remembered.
    }
    window.dispatchEvent(new Event(EVENT));
  }, []);
  return [shown, setShown];
}
