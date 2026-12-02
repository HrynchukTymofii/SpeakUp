"use client";

import { AdminLoginBodySchema, ApiErrorSchema } from "@speakup/shared";
import { useId, useState, type FormEvent } from "react";

const INPUT =
  "min-h-12 w-full rounded-2xl border border-line-2 bg-card px-4 text-base text-ink placeholder:text-muted";

/**
 * What to tell the admin. A wrong email and a wrong password get the same words, as the API gives
 * them the same 401: the form never says which emails are admins.
 */
function refusalText(status: number): string {
  if (status === 401) return "That email and password don’t match. Check both and try again.";
  if (status === 429) return "Too many sign-in attempts. Please try again later.";
  if (status === 503 || status === 502) {
    return "Admin sign-in isn’t available right now. Please try again later.";
  }
  return "Something went wrong. Please try again.";
}

/**
 * Email + shared admin password. POST /api/session (this app's server) checks them with the API
 * and sets the session cookie; the page then loads `next` in full, so proxy.ts sees the cookie.
 */
export function LoginForm({ next }: { next: string }) {
  const id = useId();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const body = AdminLoginBodySchema.safeParse({ email, password });
    if (!body.success) {
      const emailBad = body.error.issues.some((issue) => issue.path[0] === "email");
      setError(emailBad ? "Enter a valid email address." : "Enter your password.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body.data),
      });
      if (res.ok) {
        window.location.assign(next);
        return;
      }
      const refusal = ApiErrorSchema.safeParse(await res.json().catch(() => null));
      setError(refusalText(refusal.success ? res.status : 500));
    } catch {
      setError("Couldn’t reach the server. Check your connection and try again.");
    }
    setPassword("");
    setPending(false);
  }

  return (
    <form onSubmit={submit} noValidate aria-label="Sign in" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-email`} className="text-sm font-bold">
          Email
        </label>
        <input
          id={`${id}-email`}
          type="email"
          name="email"
          autoComplete="username"
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
          className={INPUT}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          aria-invalid={error === "Enter a valid email address." || undefined}
          required
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-password`} className="text-sm font-bold">
          Password
        </label>
        <input
          id={`${id}-password`}
          type="password"
          name="password"
          autoComplete="current-password"
          className={INPUT}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
        />
      </div>
      {error && (
        <p role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
      <button type="submit" className="btn btn-primary w-full" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
