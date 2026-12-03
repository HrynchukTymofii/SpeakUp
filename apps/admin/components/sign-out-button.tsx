"use client";

import { useState } from "react";

/** Clears the session cookie on this browser (DELETE /api/session), then shows the login page. */
export function SignOutButton() {
  const [pending, setPending] = useState(false);
  return (
    <button
      type="button"
      className="btn btn-sm btn-secondary min-h-11"
      disabled={pending}
      onClick={async () => {
        setPending(true);
        await fetch("/api/session", { method: "DELETE" }).catch(() => null);
        // A full page load, so nothing of the signed-in session (query cache) stays in memory.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.assign("/login");
      }}
    >
      Sign out
    </button>
  );
}
