"use client";

import { useRef, useState, type FormEvent } from "react";
import { Icon } from "@/funnel/quiz/components/ui/Icon";
import { Img, PrimaryButton, Rich, cx, fill, obj, ui } from "@/funnel/quiz/components/ui/ui";
import { youPortrait } from "@/funnel/quiz/content/images";
import { COMMON, EMAIL } from "@/funnel/quiz/content/screens";
import { ranking } from "@/funnel/quiz/lib/quiz/logic";
import { getState, update } from "@/funnel/quiz/lib/store";
import { services } from "@/funnel/quiz/services";
import { Frame, visited, type ScreenProps } from "./shared/Frame";
import sh from "./shared/shared.module.css";
import x from "./Email.module.css";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** EMAIL · Gate before the result: blurred result card, domain chips, typo fix, lead saved before moving on. */
export function Email({ st, next }: ScreenProps) {
  const [email, setEmail] = useState(st.email ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const [local = "", domain = ""] = email.split("@");
  const fix = EMAIL.typos[domain.toLowerCase()];

  const addDomain = (d: string) => {
    setEmail(`${local.trim()}@${d}`);
    setError(null);
    inputRef.current?.focus();
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const v = email.trim().toLowerCase();
    if (!EMAIL_RE.test(v)) {
      services.tracking.event("email_invalid");
      return setError(EMAIL.invalid);
    }
    setBusy(true);
    const s = getState();
    const { primary } = ranking(s.answers, visited(s));
    try {
      const { leadId } = await services.leads.saveLead({
        email: v,
        sessionId: s.sessionId,
        answers: s.answers,
        profile: primary,
        attribution: s.attribution,
        variants: s.variants,
      });
      update((x) => ({ ...x, email: v, leadId }));
      services.tracking.identify(v);
      services.tracking.track(
        "Lead",
        { content_name: "quiz_result", profile: primary },
        { eventId: `lead.${s.sessionId}`, email: v },
      );
      inputRef.current?.blur();
      next();
    } catch (err) {
      services.monitoring.captureException(err, { where: "saveLead" });
      setBusy(false);
      setError(EMAIL.failed);
    }
  };

  return (
    <Frame st={st}>
      <div className={cx(ui.navy, x.locked)} aria-hidden="true">
        <div className={x.blurred}>
          <Img src={youPortrait(st.answers)} className={x.portrait} />
          <span className={cx(x.fake, x.fakeName)} />
          <span className={cx(x.fake, x.fakeTag)} />
          <span className={cx(x.fake, x.fakeChip)} />
        </div>
        <span className={x.shimmer} />
        <span className={x.yourResults}>{EMAIL.yourResults}</span>
        <Img src={obj("padlock-open")} className={x.padlock} />
        <span className={x.readyPill}>
          <Icon name="lock" size={14} stroke={2.2} />
          {EMAIL.ready}
        </span>
      </div>

      <div className={cx(ui.head, x.head)}>
        <h1 className={ui.title}>{EMAIL.title}</h1>
        <p className={ui.sub}>{EMAIL.sub}</p>
      </div>

      <form onSubmit={submit} noValidate className={x.form}>
        <label className={ui.field}>
          <span className={ui.fieldLabel}>{EMAIL.label}</span>
          <input
            ref={inputRef}
            className={cx(ui.input, error && ui.inputError)}
            type="email"
            name="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            placeholder={EMAIL.placeholder}
            value={email}
            aria-invalid={!!error}
            aria-describedby={error ? "email-error" : undefined}
            onChange={(e) => {
              setEmail(e.target.value);
              if (error) setError(null);
            }}
          />
        </label>
        {error && (
          <p id="email-error" role="alert" className={ui.error}>
            <span className={ui.lineIcon}>
              <Icon name="alert" size={18} stroke={2.2} />
            </span>
            {error}
          </p>
        )}
        {fix ? (
          <button
            type="button"
            className={cx(x.domain, x.fix)}
            onClick={() => setEmail(`${local}@${fix}`)}
          >
            <Rich text={fill(EMAIL.didYouMean, { domain: fix })} />
          </button>
        ) : (
          !domain.includes(".") && (
            <div className={x.domains} aria-label="Email domains">
              {EMAIL.domains.map((d) => (
                <button
                  key={d}
                  type="button"
                  className={x.domain}
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={() => addDomain(d)}
                >
                  {d}
                </button>
              ))}
            </div>
          )
        )}
        <p className={x.privacy}>
          <span className={ui.noShrink}>
            <Icon name="lock" size={16} stroke={2.2} />
          </span>
          {EMAIL.privacy}
        </p>
        <PrimaryButton type="submit" busy={busy} disabled={busy} className={x.submit}>
          {busy ? EMAIL.saving : EMAIL.cta}
        </PrimaryButton>
      </form>

      <p className={sh.legal}>
        {EMAIL.legal} <a href="/terms">{COMMON.terms}</a> {EMAIL.and}{" "}
        <a href="/privacy">{COMMON.privacyPolicy}</a>.
      </p>
    </Frame>
  );
}
