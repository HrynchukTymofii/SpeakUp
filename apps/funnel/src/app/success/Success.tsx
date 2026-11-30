"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import {
  Bars,
  Header,
  Img,
  PrimaryButton,
  Rich,
  SecondaryButton,
  cx,
  fill,
  jit,
  obj,
  ui,
} from "@/components/ui/ui";
import { SUCCESS } from "@/content/paywall";
import { chromeIntentUrl, inAppName, isAndroid, isInAppBrowser, safariUrl } from "@/lib/device";
import { appHandoffUrl } from "@/lib/handoff";
import { getState, useFunnel, useHydrated } from "@/lib/store";
import { services } from "@/services";
import s from "./success.module.css";

/**
 * SU · After payment.
 *  - Meta in-app browser (SU-inapp): the microphone doesn't work there, so send the buyer to Safari / Chrome
 *    straight into the app's /welcome (which sets the password). iOS 17+: x-safari-https://; Android: Chrome intent.
 *  - Normal browser (SU-browser): set the password here, then open the app.
 * QA: /success?view=inapp | browser
 */
/** Which success screen this browser gets; null = nothing bought here (redirect to the paywall). */
function pickView(): "inapp" | "browser" | null {
  const forced = new URLSearchParams(location.search).get("view");
  if (forced === "inapp" || forced === "browser") return forced;
  if (!getState().purchase) return null;
  return isInAppBrowser() ? "inapp" : "browser";
}

export function Success() {
  const st = useFunnel();
  const hydrated = useHydrated();
  const router = useRouter();
  const view = hydrated ? pickView() : null;

  useEffect(() => {
    if (!hydrated) return;
    if (!view) router.replace("/plan");
    else services.tracking.screen("SUCCESS", { view });
  }, [hydrated, view, router]);

  if (!view) return <div className={s.placeholder} />;
  const email = st.purchase?.email ?? st.email ?? "";
  return view === "inapp" ? <InApp email={email} /> : <Browser email={email} />;
}

const WAVE = Array.from({ length: 40 }, (_, i) =>
  Math.max(4, Math.round(4 + 40 * Math.pow(i / 39, 0.9) * jit(i, 2, 0.5))),
);
const WAVE_COLORS = WAVE.map((_, i) => (i / 39 < 0.2 ? "#33406A" : "#9DB8FF"));

function InApp({ email }: { email: string }) {
  const T = SUCCESS.inapp;
  const android = isAndroid();
  const browser = android ? "Chrome" : "Safari";
  const [copied, setCopied] = useState(false);
  const url = appHandoffUrl(getState());
  const open = () => {
    services.tracking.event("open_in_browser", { method: "button", browser });
    window.location.href = android ? chromeIntentUrl(url) : safariUrl(url);
  };
  const copy = async () => {
    services.tracking.event("open_in_browser", { method: "copy" });
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      window.prompt(T.copy, url);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  const corner = inAppName() === "Instagram" || android ? "top right" : "bottom right";
  const [before, after] = T.step1.split("{dots}").map((part) => fill(part, { corner }));
  return (
    <div className={ui.screen}>
      <Header />
      <section className={cx(ui.navy, s.hero)}>
        <Img src={obj("clapping")} className={s.clap} priority />
        <div className={s.wave}>
          <Bars heights={WAVE} colors={WAVE_COLORS} step={12} />
        </div>
        <div className={s.heroText}>
          <h1 className={ui.titleBig}>{SUCCESS.title}</h1>
          <p>{fill(T.body, { browser })}</p>
        </div>
      </section>

      <PrimaryButton className={s.open} onClick={open}>
        <Icon name="compass" size={20} />
        {fill(T.open, { browser })}
      </PrimaryButton>

      <section className={cx(ui.card, s.fallback)} aria-labelledby="su-fallback">
        <h2 id="su-fallback">{T.fallback}</h2>
        <ol className={s.steps}>
          <Step n={1}>
            {before}
            <span className={s.dots}>•••</span>
            {after}
          </Step>
          <Step n={2}>
            <Rich text={fill(T.step2, { target: android ? "Chrome" : "browser" })} />
          </Step>
        </ol>
        <SecondaryButton onClick={copy}>
          <Icon name="copy" size={18} />
          {copied ? T.copied : T.copy}
        </SecondaryButton>
      </section>

      {email && (
        <p className={s.emailed}>
          <span className={ui.lineIcon}>
            <Icon name="mail" size={18} />
          </span>
          <span>
            <Rich text={fill(T.emailed, { email })} />
          </span>
        </p>
      )}
    </div>
  );
}

function Step({ n, children }: { n: number; children: ReactNode }) {
  return (
    <li className={s.step}>
      <span className={s.stepNum}>{n}</span>
      <span className={s.stepText}>{children}</span>
    </li>
  );
}

function Browser({ email }: { email: string }) {
  const T = SUCCESS.browser;
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const st = getState();
  const plan =
    st.purchase?.planId === "w1" ? "1-week" : st.purchase?.planId === "w4" ? "4-week" : "12-week";

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < 8) return setError(T.short);
    setBusy(true);
    try {
      const r = await services.account.setPassword({
        email,
        password,
        subscriptionId: st.purchase?.subscriptionId ?? "",
      });
      if (!r.ok) {
        setBusy(false);
        return setError(r.message);
      }
      services.tracking.event("account_password_set");
      window.location.href = r.appUrl || appHandoffUrl(getState());
    } catch (err) {
      services.monitoring.captureException(err, { where: "setPassword" });
      setBusy(false);
      setError(T.short);
    }
  };

  return (
    <div className={ui.screen}>
      <Header />
      <span className={s.trophy} aria-hidden="true">
        <Img src={obj("trophy")} priority />
      </span>
      <h1 className={cx(ui.titleBig, s.title)}>{SUCCESS.title}</h1>
      <p className={cx(ui.body, ui.muted, s.sub)}>{T.body}</p>

      <form onSubmit={submit} noValidate className={s.form}>
        <label className={cx(ui.field, s.field)}>
          <span className={ui.fieldLabel}>{T.email}</span>
          <span className={s.locked}>
            <input type="email" autoComplete="username" value={email} readOnly />
            <Icon name="lock" size={18} color="#52525B" label={T.locked} />
          </span>
        </label>
        <label className={cx(ui.field, s.field)}>
          <span className={ui.fieldLabel}>{T.password}</span>
          <span className={cx(ui.input, s.password, error && ui.inputError)}>
            <input
              type={show ? "text" : "password"}
              autoComplete="new-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setError(null);
              }}
              aria-invalid={!!error}
            />
            <button
              type="button"
              aria-label={show ? T.hide : T.show}
              onClick={() => setShow(!show)}
            >
              <Icon name={show ? "eyeOff" : "eye"} size={20} />
            </button>
          </span>
          <span className={cx(s.hint, error && s.hintError)}>{error ?? T.hint}</span>
        </label>
        <PrimaryButton type="submit" busy={busy} disabled={busy} className={s.submit}>
          {T.cta}
        </PrimaryButton>
      </form>

      <p className={s.footnote}>{fill(T.footnote, { plan })}</p>
    </div>
  );
}
