"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Checkout } from "@/components/checkout/Checkout";
import { openCookieSettings } from "@/components/funnel/ConsentBanner";
import { NowGoal } from "@/components/funnel/NowGoal";
import { Icon } from "@/components/ui/Icon";
import {
  Bars,
  Header,
  Img,
  PrimaryButton,
  Rich,
  cx,
  fill,
  obj,
  speechWave,
  ui,
} from "@/components/ui/ui";
import { LEGAL_LINE, SUPPORT_EMAIL } from "@/config/funnel";
import { PAYWALL } from "@/content/paywall";
import { EVENT_LABEL, PROFILES } from "@/content/quiz";
import { consentRequired } from "@/lib/consent";
import { money } from "@/lib/handoff";
import {
  eventDate,
  eventKind,
  fmt,
  focusLabel,
  goalLabel,
  nowLabel,
  planHeadline,
  ranking,
} from "@/lib/quiz/logic";
import { update, useFunnel, useHydrated, type FunnelState } from "@/lib/store";
import { services, type PlanId, type PricePlan } from "@/services";
import p from "./paywall.module.css";

const visited = (s: FunnelState) => [...s.hist, s.cur];

/** Plan shown as selected: the visitor's pick, else the default_plan experiment, else the "best value" plan. */
function selectedPlan(plans: PricePlan[], st: FunnelState): PricePlan {
  return (
    plans.find((x) => x.id === st.planId) ??
    plans.find((x) => x.id === st.variants.default_plan) ??
    plans.find((x) => x.bestValue) ??
    plans[plans.length - 1]
  );
}

/** P1 · Paywall: summary, Now → Goal, plans, guarantee, product preview, research, FAQ, plans again, footer. */
export function Paywall() {
  const st = useFunnel();
  const hydrated = useHydrated();
  const router = useRouter();
  const plans = services.billing.getPlans(st.variants.price);
  const [checkout, setCheckout] = useState(false);
  const [offer, setOffer] = useState(false);
  const ctaRef = useRef<HTMLDivElement>(null);
  const viewed = useRef(false);
  const ready = hydrated && !!st.email && !st.purchase;

  useEffect(() => {
    if (!hydrated) return;
    if (st.purchase) return void router.replace("/success");
    if (!st.email) return void router.replace("/");
    if (viewed.current) return;
    viewed.current = true;
    services.tracking.screen("PAYWALL", { price_set: st.variants.price });
    services.tracking.track("ViewContent", {
      content_name: "paywall",
      content_ids: plans.map((x) => x.id),
      content_type: "product",
    });
  }, [hydrated, st.purchase, st.email, st.variants.price, plans, router]);

  // Sticky offer header once the first CTA has scrolled off (no timer).
  useEffect(() => {
    const el = ctaRef.current;
    if (!el || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver(
      ([e]) => setOffer(!e.isIntersecting && e.boundingClientRect.top < 0),
      { threshold: 0 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [ready]);

  if (!ready) return <div className={p.placeholder} />;

  const a = st.answers;
  const path = visited(st);
  const P = PROFILES[ranking(a, path).primary];
  const e = eventDate(a);
  const k = eventKind(a);
  const focus = focusLabel(a);
  const plan = selectedPlan(plans, st);
  const headline = planHeadline(a);
  const S = PAYWALL.summary;
  const summary: [string, string][] = [
    [S.moment, e && k ? `${EVENT_LABEL[k]} · ${fmt(e)}` : S.noDeadline],
    [S.profile, P.name],
    ...(focus ? ([[S.focus, focus]] as [string, string][]) : []),
    [S.daily, fill(S.minutes, { min: a.Q22 ?? "10" })],
  ];
  const choose = (id: PlanId) => {
    update((s) => ({ ...s, planId: id }));
    services.tracking.event("plan_selected", { plan: id });
  };
  const open = (from: string) => {
    services.tracking.event("checkout_opened", { from, plan: plan.id });
    setCheckout(true);
  };
  const fine = fill(PAYWALL.fine, {
    intro: money(plan.introAmount),
    period: plan.introLabel.replace(/^for /, ""),
    renew: money(plan.renewAmount),
    renewPeriod: plan.renewLabel,
  });

  return (
    <div className={cx(ui.screen, p.page)}>
      <Header
        onBack={() => (window.history.length > 1 ? router.back() : router.push("/"))}
        wordmark={false}
      />

      <div className={cx(p.offer, offer && p.offerOn)} aria-hidden={!offer}>
        <span>{headline}</span>
        <button type="button" tabIndex={offer ? 0 : -1} onClick={() => open("sticky")}>
          {PAYWALL.cta}
        </button>
      </div>

      <section className={p.top}>
        <h1 className={p.h1}>{PAYWALL.title}</h1>
        <ul className={cx(ui.card, p.summary)}>
          {summary.map(([key, v]) => (
            <li key={key} className={p.sumRow}>
              <span className={p.okDot}>
                <Icon name="check" size={13} stroke={3.2} />
              </span>
              <span className={p.sumKV}>
                <span>{key}</span>
                <span>{v}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <NowGoal
        answers={a}
        now={nowLabel(a, path)}
        goal={goalLabel(a, path)}
        compact
        className={p.nowGoal}
      />

      <section className={cx(p.section, p.gap12)}>
        <h2 className={p.h2} id="pw-plans">
          {PAYWALL.choose}
        </h2>
        <PlanList plans={plans} value={plan.id} onChange={choose} label="pw-plans" />
      </section>

      <div ref={ctaRef} className={p.cta}>
        <PrimaryButton onClick={() => open("top")}>{PAYWALL.cta}</PrimaryButton>
        <p className={ui.small}>{fine}</p>
      </div>

      <section className={cx(ui.card, p.guarantee)}>
        <span className={p.ribbon} aria-hidden="true">
          <Img src={obj("ribbon")} />
        </span>
        <span className={p.guaranteeText}>
          <h2>{PAYWALL.guarantee.title}</h2>
          <span>{PAYWALL.guarantee.body}</span>
        </span>
      </section>

      <section className={cx(p.sectionWide, p.gap14)} aria-labelledby="pw-inside">
        <h2 className={p.h2} id="pw-inside">
          {PAYWALL.inside.title}
        </h2>
        <Inside minutes={a.Q22 ?? "10"} />
      </section>

      <section className={cx(ui.card, p.research)} aria-label={PAYWALL.research.label}>
        <span className={ui.label}>{PAYWALL.research.label}</span>
        <p className={ui.body}>
          <Rich text={PAYWALL.research.body} />
        </p>
        <span className={ui.small}>{PAYWALL.research.source}</span>
      </section>

      <section className={cx(p.sectionWide, p.gap12)} aria-labelledby="pw-faq">
        <h2 className={p.h2} id="pw-faq">
          {PAYWALL.faqTitle}
        </h2>
        <Faq />
      </section>

      <section className={cx(p.sectionWide, p.gap12)} aria-label={PAYWALL.chooseAgain}>
        <h2 className={p.h2}>{headline}</h2>
        <PlanList plans={plans} value={plan.id} onChange={choose} label="pw-plans" />
        <PrimaryButton className={p.ctaAgain} onClick={() => open("bottom")}>
          {PAYWALL.cta}
        </PrimaryButton>
        <p className={ui.small}>{fine}</p>
      </section>

      <footer className={p.footer}>
        <div className={p.supportRow}>
          <span>
            {PAYWALL.footer.support} <span className={p.supportEmail}>{SUPPORT_EMAIL}</span>
          </span>
          <CopyButton text={SUPPORT_EMAIL} />
        </div>
        <div className={p.links}>
          <a href="/legal/terms">{PAYWALL.footer.terms}</a>
          <a href="/legal/privacy">{PAYWALL.footer.privacy}</a>
          <a href="/legal/subscription">{PAYWALL.footer.subscription}</a>
          {consentRequired() && (
            <button type="button" onClick={openCookieSettings}>
              {PAYWALL.footer.cookies}
            </button>
          )}
        </div>
        <span>
          © {new Date().getFullYear()} {LEGAL_LINE}
        </span>
      </footer>

      {checkout && (
        <Checkout
          plan={plan}
          priceSet={st.variants.price ?? "control"}
          onClose={() => setCheckout(false)}
        />
      )}
    </div>
  );
}

function PlanList({
  plans,
  value,
  onChange,
  label,
}: {
  plans: PricePlan[];
  value: PlanId;
  onChange: (id: PlanId) => void;
  label: string;
}) {
  return (
    <div className={p.plans} role="radiogroup" aria-labelledby={label}>
      {plans.map((pl) => {
        const on = pl.id === value;
        return (
          <button
            key={pl.id}
            type="button"
            role="radio"
            aria-checked={on}
            className={cx(p.plan, on && p.planOn)}
            onClick={() => onChange(pl.id)}
          >
            <span className={p.radio}>
              <i />
            </span>
            <span className={p.planMain}>
              <span className={p.planName}>
                {pl.name}
                {pl.bestValue && <span className={p.best}>{PAYWALL.bestValue}</span>}
              </span>
              <span className={p.price}>
                {pl.strikeAmount && (
                  <>
                    <s>{money(pl.strikeAmount)}</s>{" "}
                  </>
                )}
                <strong>{money(pl.introAmount)}</strong> {pl.introLabel}
              </span>
              <span className={p.then}>
                {fill(PAYWALL.then, { price: money(pl.renewAmount), period: pl.renewLabel })}
              </span>
            </span>
            <span className={p.perDay}>
              <b>{money(pl.perDay)}</b>
              <span>{PAYWALL.perDay}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function Faq() {
  const [open, setOpen] = useState(0);
  return (
    <div className={cx(ui.card, p.faq)}>
      {PAYWALL.faq.map(([q, ans], i) => (
        <div key={q} className={p.faqItem}>
          <button
            type="button"
            className={p.faqQ}
            aria-expanded={open === i}
            onClick={() => {
              setOpen(open === i ? -1 : i);
              if (open !== i) services.tracking.event("faq_opened", { question: q });
            }}
          >
            {q}
            <Icon name="chevronDown" size={18} stroke={2.2} color="#52525B" />
          </button>
          {open === i && <p className={p.faqA}>{ans}</p>}
        </div>
      ))}
    </div>
  );
}

const YOU = speechWave(22, 20, 7, 3);
const REF = speechWave(22, 20, 5, 3);
const NOW = speechWave(30, 40, 3, 3);
const WEEK1 = NOW.map((h) => Math.max(3, Math.round(h * 0.35)));

function Inside({ minutes }: { minutes: string }) {
  const I = PAYWALL.inside;
  return (
    <div className={p.carousel}>
      <figure className={p.slide}>
        <div role="img" aria-label={I.session.aria} className={cx(p.slideCard, p.sessionCard)}>
          <span className={cx(ui.label, p.slideLabel)}>{I.session.label}</span>
          <span className={p.sessionHead}>
            <span>{I.session.day}</span>
            <span>{fill(I.session.meta, { min: minutes })}</span>
          </span>
          {I.session.drills.map((d) => (
            <span key={d} className={p.drill}>
              <span />
              {d}
            </span>
          ))}
          <span className={p.start}>{I.session.start}</span>
        </div>
        <figcaption>{I.session.caption}</figcaption>
      </figure>
      <figure className={p.slide}>
        <div role="img" aria-label={I.feedback.aria} className={cx(p.slideCard, p.feedbackCard)}>
          <span className={p.verdict}>
            <span>{I.feedback.verdict}</span>
            <span>{I.feedback.score}</span>
          </span>
          <span className={p.tip}>{I.feedback.tip}</span>
          <span className={p.compare}>
            <span>
              <span>{I.feedback.you}</span>
              <Bars heights={YOU} colors="#1F4FD8" gap={2} animate={false} />
            </span>
            <span className={p.ref}>
              <span>{I.feedback.ref}</span>
              <Bars heights={REF} colors="#A1A1AA" gap={2} animate={false} />
            </span>
          </span>
        </div>
        <figcaption>{I.feedback.caption}</figcaption>
      </figure>
      <figure className={p.slide}>
        <div
          role="img"
          aria-label={I.progress.aria}
          className={cx(ui.card, p.slideCard, p.progressCard)}
        >
          <span className={cx(ui.label, p.slideLabel)}>{I.progress.label}</span>
          <span className={p.take}>
            <span>{I.progress.week1}</span>
            <Bars heights={WEEK1} colors="#A1A1AA" gap={2} animate={false} className={p.takeWave} />
          </span>
          <span className={cx(p.take, p.takeNow)}>
            <span>{I.progress.today}</span>
            <Bars heights={NOW} colors="#1F4FD8" gap={2} animate={false} className={p.takeWave} />
          </span>
        </div>
        <figcaption>{I.progress.caption}</figcaption>
      </figure>
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={p.copy}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
        } catch {
          window.prompt(PAYWALL.footer.copy, text);
        }
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
    >
      {done ? PAYWALL.footer.copied : PAYWALL.footer.copy}
    </button>
  );
}
