"use client";

import { useEffect } from "react";
import { services } from "@/services";

/**
 * Last resort when the root layout itself fails. It renders its own document without the app's styles,
 * so it stays plain and inline-styled on purpose.
 */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    services.monitoring.captureException(error, { boundary: "global-error" });
  }, [error]);
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          fontFamily: "-apple-system, system-ui, sans-serif",
          background: "#F5F5F4",
          color: "#18181B",
        }}
      >
        <title>Unmuted</title>
        <main
          style={{
            maxWidth: 430,
            margin: "0 auto",
            padding: "64px 20px",
            display: "flex",
            flexDirection: "column",
            gap: 16,
          }}
        >
          <h1 style={{ fontSize: 26, margin: 0 }}>Something went wrong.</h1>
          <p style={{ margin: 0, color: "#52525B" }}>
            Your answers are saved. Try again, and you’ll pick up where you left off.
          </p>
          <button
            type="button"
            onClick={() => retry()}
            style={{
              height: 56,
              border: 0,
              borderRadius: 12,
              background: "#1F4FD8",
              color: "#fff",
              fontSize: 17,
              fontWeight: 600,
            }}
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
