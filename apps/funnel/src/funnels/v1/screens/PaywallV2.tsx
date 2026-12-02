"use client";

import { useEffect, useRef, useState, type ComponentType } from "react";
import { createPortal } from "react-dom";
import { ConsentBanner } from "@/components/funnel/ConsentBanner";
import { Sheet, cx } from "@/components/ui/ui";
import { DEMO_TOOLS, LEGAL_LINE, SUPPORT_EMAIL } from "@/config/funnel";
import { prefersReducedMotion } from "@/lib/device";
import type { PlanId } from "@/services";
import { COPY } from "../content";
import { PAYWALL_LOOK, type PaywallLook, type V1Funnel } from "../keys";
import {
  POPULAR_PLAN,
  PW2,
  fineText,
  goalLine,
  includeCards,
  legalText,
  planRows,
  starburst,
  type IncludeCard,
  type PlanRow,
} from "../paywall-v2";
import { trackInitiateCheckout } from "../pixel";
import { usePlans } from "../plans";
import { TIMER_MS, trackV1, updateV1 } from "../state";
import type { V1Props } from "./parts";
import {
  CheckoutBody,
  Paywall,
  STRIPE_KEY,
  mmss,
  priced,
  useCountdown,
  useScrolled,
} from "./Paywall";
import s from "./PaywallV2.module.css";

const LOGO = "/img/brand/unmuted-logo.webp";
/** The guarantee seal: 24 tips round the dashed circle (r 33) at its centre. */
const SEAL = starburst(50, 50, 48, 42, 24);

/**
 * The new paywall of the v2 variants, from the design canvas: look "f" = board F v2 (blue) and L (lime), "g" = board
 * G (graphite), "h" = board H (violet). One structure: timer bar on scroll, header with a hanging intro-offer tag and
 * a rolling headline, the personalized plan box with the plans, "Your plan includes" (cards from the answers), what
 * every plan has, reviews (drafts: previews only), FAQ, the plans again with the renewal terms, the money-back
 * guarantee and the legal footer. Colours come from the funnel's theme (--pw-* and the usual tokens).
 */
export function PaywallV2({
  st,
  look,
  showReviews = DEMO_TOOLS || !COPY.paywall.reviewsDraft,
}: V1Props & { look: PaywallLook; showReviews?: boolean }) {
  const a = st.answers;
  const left = useCountdown(st.timerEndsAt);
  const expired = st.timerEndsAt != null && left === 0;
  const plans = priced(usePlans(), expired);
  const selected = st.planId ?? POPULAR_PLAN;
  const plan = plans.find((x) => x.id === selected) ?? plans[0];
  const rows = planRows(plans, plan.id, look, expired);
  const [checkout, setCheckout] = useState(false);
  const scrolled = useScrolled();

  useEffect(() => {
    if (!st.timerEndsAt) updateV1((x) => ({ ...x, timerEndsAt: Date.now() + TIMER_MS }));
    trackV1("v1_paywall_viewed", { plan: selected, look });
    // Once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (expired) trackV1("v1_timer_expired");
  }, [expired]);

  const choose = (id: PlanId) => {
    updateV1((x) => ({ ...x, planId: id }));
    trackV1("v1_plan_selected", { plan: id });
  };
  const open = (from: string) => {
    trackV1("v1_checkout_started", { from, plan: plan.id, price: plan.introAmount, look });
    trackInitiateCheckout(plan, st);
    setCheckout(true);
  };
  const cta = PW2.cta[look](plan);
  const heads = PW2.heads[look];
  const goal = goalLine(a);

  return (
    <div className={cx(s.page, s[look])}>
      {/* On <body>: the screen's slide-in transform would pin a fixed bar to the column, not the window. */}
      {scrolled !== null &&
        createPortal(
          <div
            className={cx(s.bar, scrolled && s.barShown)}
            role="timer"
            aria-live="off"
            aria-hidden={!scrolled}
          >
            <span>{expired ? PW2.expired : PW2.timer}</span>
            <span className={s.barEnd}>
              {!expired && <b>{mmss(left)}</b>}
              <a href="#plans-top" tabIndex={scrolled ? 0 : -1}>
                {PW2.barCta[look]}
              </a>
            </span>
          </div>,
          document.body,
        )}

      <Hero look={look} />

      <Plans
        id="plans-top"
        look={look}
        goal={goal}
        rows={rows}
        onPick={choose}
        cta={cta}
        onCta={() => open("top")}
        fine={fineText(plan, look)}
        top
      />

      <Includes look={look} cards={includeCards(a)} title={heads.includes!} />

      <section className={s.section}>
        <Heading text={heads.unlock!} />
        {look !== "h" && <p className={s.lead}>{PW2.unlockSub}</p>}
        <ul className={s.unlock}>
          {PW2.unlock.map(([title, sub]) => (
            <li key={title}>
              <span className={s.tick} aria-hidden="true">
                <TickIcon />
              </span>
              <span>
                <b>{title}</b>
                {look !== "h" && <span className={s.unlockSub}>{sub}</span>}
              </span>
            </li>
          ))}
        </ul>
      </section>

      {showReviews && <Reviews look={look} title={heads.reviews!} />}

      <Faq look={look} title={heads.faq!} />

      <Plans
        id="plans"
        look={look}
        goal={goal}
        rows={rows}
        onPick={choose}
        cta={cta}
        onCta={() => open("bottom")}
        legal={legalText(plan)}
        heading={heads.again}
      />

      <MoneyBack />

      <footer className={s.footer}>
        <p>{PW2.footer}</p>
        <p className={s.links}>
          <a href="/legal/terms">Terms of Service</a>
          <a href="/legal/privacy">Privacy Policy</a>
          <a href="/legal/subscription">Subscription Terms</a>
          <a href={`mailto:${SUPPORT_EMAIL}`}>Contact us</a>
        </p>
        <p>
          © {new Date().getFullYear()} {LEGAL_LINE}
        </p>
      </footer>
      <ConsentBanner placement="floating" at="paywall" />

      {checkout && (
        <Sheet label={COPY.paywall.payTitle} onClose={() => setCheckout(false)}>
          <CheckoutBody
            plan={plan}
            stripeKey={STRIPE_KEY}
            email={st.email ?? ""}
            onClose={() => setCheckout(false)}
          />
        </Sheet>
      )}
    </div>
  );
}

/** The paywall a funnel shows: the v2 variants' boards, or v1's (v1 and /v2). */
const BY_LOOK: Record<PaywallLook, ComponentType<V1Props>> = {
  f: (p) => <PaywallV2 {...p} look="f" />,
  g: (p) => <PaywallV2 {...p} look="g" />,
  h: (p) => <PaywallV2 {...p} look="h" />,
};
export function paywallFor(funnel: V1Funnel): ComponentType<V1Props> {
  const look = PAYWALL_LOOK[funnel];
  return look ? BY_LOOK[look] : Paywall;
}

/** A heading with the board's accented part ("Your plan <includes>"). */
function Heading({ text, as: Tag = "h2" }: { text: [string, string]; as?: "h2" }) {
  return (
    <Tag className={s.h2}>
      {text[0]}
      {text[1] && <span className={s.accent}>{text[1]}</span>}
    </Tag>
  );
}

/**
 * Where the header sits in the page, for the full-width band behind the column: top and height, and its left edge so
 * the band's dot grid lines up with the header's. Measured after layout, again on resize and once the screen's
 * slide-in has settled (the measure includes transforms).
 */
function useHeroBand(ref: React.RefObject<HTMLElement | null>) {
  const [band, setBand] = useState<{ top: number; left: number; height: number } | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      setBand({ top: r.top + window.scrollY, left: r.left + window.scrollX, height: r.height });
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("resize", measure);
    const settled = setTimeout(measure, 700);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
      clearTimeout(settled);
    };
  }, [ref]);
  return band;
}

/** Header: logo, the hanging intro-offer tag, a headline that rolls through a few lines, the subline. */
function Hero({ look }: { look: PaywallLook }) {
  const [i, setI] = useState(0);
  const [jump, setJump] = useState(false);
  useEffect(() => {
    if (prefersReducedMotion()) return;
    const t = setInterval(() => {
      setJump(false);
      setI((n) => n + 1);
    }, 2600);
    return () => clearInterval(t);
  }, []);
  // The list ends with a copy of the first line: once it's showing, jump back to the real first one unseen.
  useEffect(() => {
    if (i < PW2.phrases.length) return;
    const t = setTimeout(() => {
      setJump(true);
      setI(0);
    }, 700);
    return () => clearTimeout(t);
  }, [i]);
  const lines = [...PW2.phrases, PW2.phrases[0]];
  const ref = useRef<HTMLElement>(null);
  const band = useHeroBand(ref);
  return (
    <header className={s.hero} ref={ref}>
      {band &&
        createPortal(
          <div
            className={s.heroBand}
            aria-hidden="true"
            style={{ top: band.top, height: band.height, backgroundPosition: `${band.left}px 0` }}
          />,
          document.body,
        )}
      <span className={s.snow} aria-hidden="true">
        {Array.from({ length: 14 }, (_, k) => (
          <i
            key={k}
            style={{
              left: `${(k * 37 + 11) % 100}%`,
              width: 2 + (k % 3),
              height: 2 + (k % 3),
              opacity: 0.35 + (k % 4) * 0.12,
              animationDuration: `${7 + (k % 5) * 1.6}s`,
              animationDelay: `${-((k * 1.3) % 9)}s`,
            }}
          />
        ))}
      </span>
      <img className={s.logo} src={LOGO} alt="Unmuted" height={24} />
      <a href="#plans-top" className={s.tagLink} aria-label={PW2.tag}>
        <span className={s.tagSwing}>{look === "f" ? <PriceTag /> : <TicketTag />}</span>
      </a>
      <h1 className={s.headline}>
        <span className={s.srOnly}>{PW2.phrases[0]}</span>
        <span className={s.roll} aria-hidden="true">
          <span
            className={s.rollList}
            style={{
              transform: `translateY(calc(${-i} * var(--roll-h)))`,
              transition: jump ? "none" : undefined,
            }}
          >
            {lines.map((t, k) => (
              <span key={k}>{t}</span>
            ))}
          </span>
        </span>
      </h1>
      <p className={s.heroSub}>
        {PW2.sub[0]}
        <br />
        {PW2.sub[1]}
      </p>
    </header>
  );
}

/** Board F's tag: a price tag on a gold string, with a bow and a glint. */
function PriceTag() {
  return (
    <>
      <span className={s.string} />
      <svg width="104" height="128" viewBox="0 0 104 128" aria-hidden="true" className={s.tag}>
        <path d="M30 6h44l22 22v92a6 6 0 01-6 6H14a6 6 0 01-6-6V28z" fill="var(--pw-tag)" />
        <path
          d="M30 6h44l22 22v92a6 6 0 01-6 6H14a6 6 0 01-6-6V28z"
          fill="none"
          stroke="var(--pw-tag-ink)"
          strokeOpacity=".35"
          strokeWidth="2"
          strokeDasharray="3 4"
          transform="translate(52 66) scale(.9) translate(-52 -66)"
        />
        <circle cx="52" cy="20" r="6" fill="var(--pw-main)" stroke="#F5D27A" strokeWidth="3" />
        <path
          d="M22 40h60M22 104h60"
          stroke="var(--pw-tag-ink)"
          strokeOpacity=".4"
          strokeWidth="1.5"
        />
        <g fill="var(--pw-tag-ink)" textAnchor="middle" fontWeight="800">
          <text x="52" y="56" fontSize="10" letterSpacing="1.5">
            UP TO
          </text>
          <text x="52" y="84" fontSize="30" fontWeight="900" letterSpacing="-1">
            50%
          </text>
          <text x="52" y="98" fontSize="10" letterSpacing="2">
            OFF
          </text>
          <text x="52" y="118" fontSize="8.5" fontWeight="700" letterSpacing=".5">
            Intro offer
          </text>
        </g>
        <path className={s.glint} d="M84 34l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#FFF7D6" />
      </svg>
      <svg width="34" height="22" viewBox="0 0 34 22" aria-hidden="true" className={s.bow}>
        <path d="M17 11C10 2 2 4 4 11s9 4 13 0c4 4 11 7 13 0s-6-9-13 0z" fill="#2E8B57" />
        <circle cx="17" cy="11" r="3.5" fill="#F5D27A" />
      </svg>
    </>
  );
}

/** Boards G and H: a ticket with notched sides and a dashed tear line. */
function TicketTag() {
  return (
    <>
      <span className={s.stringPlain} />
      <svg width="96" height="124" viewBox="0 0 96 124" aria-hidden="true" className={s.tag}>
        <circle cx="48" cy="6" r="5" fill="none" stroke="rgba(255,255,255,.8)" strokeWidth="2.5" />
        <path
          d="M14 12h68a12 12 0 0112 12v42a8 8 0 000 16v18a12 12 0 01-12 12H14a12 12 0 01-12-12V82a8 8 0 000-16V24a12 12 0 0112-12z"
          fill="var(--pw-tag)"
        />
        <line
          x1="14"
          y1="74"
          x2="82"
          y2="74"
          stroke="var(--pw-tag-ink)"
          strokeOpacity=".35"
          strokeWidth="2"
          strokeDasharray="4 4"
        />
        <g fill="var(--pw-tag-ink)" textAnchor="middle" fontWeight="800">
          <text x="48" y="34" fontSize="10" letterSpacing="2" fillOpacity=".7">
            UP TO
          </text>
          <text x="48" y="64" fontSize="32" letterSpacing="-1">
            50%
          </text>
          <text x="48" y="93" fontSize="10" letterSpacing="1.5">
            INTRO
          </text>
          <text x="48" y="107" fontSize="10" letterSpacing="1.5">
            OFFER
          </text>
        </g>
        <path
          className={s.glint}
          d="M80 22l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"
          fill="var(--pw-tag-ink)"
        />
      </svg>
    </>
  );
}

function GemIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M6 3h12l4 6-10 12L2 9z" />
    </svg>
  );
}
function TickIcon({ size = 14 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="3.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 12l5 5L20 7" />
    </svg>
  );
}
function Seal({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className={s.sealSmall}>
      <path
        d="M12 1l2.6 2.2 3.4-.4.9 3.3 3 1.7-1.2 3.2 1.2 3.2-3 1.7-.9 3.3-3.4-.4L12 23l-2.6-2.2-3.4.4-.9-3.3-3-1.7L3.3 13 2.1 9.8l3-1.7.9-3.3 3.4.4z"
        fill="currentColor"
      />
      <path
        d="M8 12l3 3 5-6"
        fill="none"
        stroke="#fff"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** A plan block: the personalized plan box, the plan cards, the button and its fine print. */
function Plans({
  id,
  look,
  goal,
  rows,
  onPick,
  cta,
  onCta,
  fine,
  legal,
  heading,
  top,
}: {
  id: string;
  look: PaywallLook;
  goal: string;
  rows: PlanRow[];
  onPick: (id: PlanId) => void;
  cta: string;
  onCta: () => void;
  fine?: string;
  legal?: string;
  heading?: [string, string] | null;
  top?: boolean;
}) {
  const box =
    look === "f" ? (
      <div className={s.sheetHead}>
        <span className={s.sheetKicker}>
          {top && <GemIcon />}
          {PW2.personal}
        </span>
        <b>{goal}</b>
      </div>
    ) : (
      <div className={s.personal}>
        <span className={s.personalIcon}>
          <GemIcon />
        </span>
        <span>
          <span className={s.sheetKicker}>{PW2.personal}</span>
          <b>{goal}</b>
        </span>
      </div>
    );
  const Card = look === "f" ? CardF : look === "g" ? CardG : CardH;
  const body = (
    <>
      <div className={s.cards} role="radiogroup" aria-label={PW2.personal}>
        {rows.map((r) => (
          <Card key={r.id} r={r} onPick={() => onPick(r.id)} />
        ))}
      </div>
      {top && (
        <div className={s.guarantee}>
          {look === "g" ? (
            <span className={s.thirty}>30</span>
          ) : (
            <Seal size={look === "h" ? 22 : 18} />
          )}
          <span>
            <b>{PW2.guarantee[0]}</b>
            <span>
              {look === "f" ? PW2.guarantee[1] : "Not for you? Full refund within 30 days."}
            </span>
          </span>
        </div>
      )}
      {look === "h" && (
        <p className={s.cancel}>
          <TickIcon size={20} />
          {PW2.cancel}
        </p>
      )}
      <button type="button" className={s.cta} onClick={onCta}>
        {cta}
      </button>
      {fine && <p className={s.fine}>{fine}</p>}
      {legal && <p className={s.legal}>{legal}</p>}
      {legal && (
        <p className={s.secure}>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M6 10V7a6 6 0 0112 0v3h1v12H5V10zm2 0h8V7a4 4 0 00-8 0z" />
          </svg>
          {PW2.secure}
        </p>
      )}
    </>
  );
  return (
    <section id={id} className={cx(s.plans, top ? s.plansTop : s.plansAgain)}>
      {heading && <Heading text={heading} />}
      {look === "f" ? (
        <>
          {box}
          <div className={s.sheetBody}>{body}</div>
        </>
      ) : (
        <>
          {box}
          {body}
        </>
      )}
    </section>
  );
}

type CardProps = { r: PlanRow; onPick: () => void };

/** Big per-day figure: $ 0 36 / PER DAY. */
function PerDay({ r }: { r: PlanRow }) {
  return (
    <span className={s.perDay} aria-label={`${r.perDay} per day`}>
      <span className={s.perDaySign} aria-hidden="true">
        $
      </span>
      <span className={s.perDayInt} aria-hidden="true">
        {r.dayInt}
      </span>
      <span className={s.perDayRest} aria-hidden="true">
        <b>{r.dayCents}</b>
        <span>PER DAY</span>
      </span>
    </span>
  );
}

function CardF({ r, onPick }: CardProps) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={r.on}
      className={cx(s.cardF, r.on && s.on)}
      onClick={onPick}
    >
      <span className={cx(s.labelF, (r.on || r.featured) && s.labelFilled, r.on && s.labelOn)}>
        {r.label}
      </span>
      <span className={s.radio} aria-hidden="true" />
      <span className={s.planText}>
        <span className={s.planName}>{r.name}</span>
        <span className={s.planToday}>
          {r.today} {r.strike && <s>{r.strike}</s>}
        </span>
      </span>
      <PerDay r={r} />
    </button>
  );
}

function CardG({ r, onPick }: CardProps) {
  // The whole card is the button, label bar included: a tap on "Most popular" picks the plan too.
  return (
    <button
      type="button"
      role="radio"
      aria-checked={r.on}
      className={cx(s.cardG, r.on && s.on)}
      onClick={onPick}
    >
      {r.label && <span className={s.labelBarG}>{r.label}</span>}
      <span className={s.cardGRow}>
        <span className={s.check} aria-hidden="true">
          <TickIcon size={15} />
        </span>
        <span className={s.planText}>
          <span className={s.planName}>{r.name}</span>
          <span className={s.planToday}>
            {r.today} {r.strike && <s>{r.strike}</s>}
          </span>
        </span>
        <PerDay r={r} />
      </span>
    </button>
  );
}

function CardH({ r, onPick }: CardProps) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={r.on}
      className={cx(s.cardH, r.on && s.on)}
      onClick={onPick}
    >
      {r.label && <span className={s.badgeH}>{r.label}</span>}
      <span className={s.planText}>
        <span className={s.planName}>{r.name}</span>
        <span className={s.planToday}>
          {r.strike && <s>{r.strike}</s>} {r.today} first payment
        </span>
      </span>
      <span className={s.perDaySmall}>
        <b>{r.perDay}</b>per day
      </span>
      <span className={s.checkH} aria-hidden="true">
        {r.on && <TickIcon size={18} />}
      </span>
    </button>
  );
}

type Phase = "hidden" | "open" | "closing";

/**
 * "Your plan includes": four cards from the answers. One at a time grows over the grid (~3.5 s), shrinks back, then
 * the next; a tap opens one. With reduced motion nothing moves on its own.
 */
function Includes({
  look,
  cards,
  title,
}: {
  look: PaywallLook;
  cards: IncludeCard[];
  title: [string, string];
}) {
  const [card, setCard] = useState(0);
  const [phase, setPhase] = useState<Phase>("hidden");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Read once at mount: this screen never renders on the server (the server always draws the first screen).
  const [still] = useState(prefersReducedMotion);

  const openCard = (k: number) => {
    clearTimeout(timer.current);
    setCard(k);
    setPhase("hidden");
    // One frame at the card's own size, then grow, so the clip-path transition always runs.
    timer.current = setTimeout(() => {
      setPhase("open");
      if (!still) timer.current = setTimeout(() => closeCard(true, k), 3600);
    }, 40);
  };
  const closeCard = (next: boolean, k: number) => {
    clearTimeout(timer.current);
    setPhase("closing");
    timer.current = setTimeout(() => {
      setPhase("hidden");
      if (next && !still) timer.current = setTimeout(() => openCard((k + 1) % 4), 700);
    }, 650);
  };

  useEffect(() => {
    if (!still) timer.current = setTimeout(() => openCard(0), 1200);
    return () => clearTimeout(timer.current);
    // Once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const c = cards[card];
  const half = "calc(50% + 5px)";
  const cell = `inset(${card < 2 ? "0" : half} ${card % 2 ? "0" : half} ${card < 2 ? half : "0"} ${card % 2 ? half : "0"} round var(--pw-card-r))`;
  const isOpen = phase === "open";
  return (
    <section className={s.section}>
      <Heading text={title} />
      <p className={s.lead}>{PW2.includesSub}</p>
      <div className={s.incl}>
        <div className={s.inclGrid}>
          {cards.map((x, k) => (
            <button
              key={x.label}
              type="button"
              className={s.inclCard}
              aria-label={`${x.label}: ${x.title}. Show more`}
              aria-expanded={isOpen && card === k}
              onClick={() => (still ? (setCard(k), setPhase("open")) : openCard(k))}
            >
              <span className={s.inclIcon}>
                <Path d={x.icon} />
              </span>
              <span className={s.inclText}>
                <span>{x.label}</span>
                <b>{x.title}</b>
              </span>
            </button>
          ))}
        </div>
        <div
          className={s.ov}
          aria-hidden={!isOpen}
          onClick={() => closeCard(!still, card)}
          style={{
            clipPath: isOpen ? "inset(0 0 0 0 round var(--pw-card-r))" : cell,
            opacity: phase === "hidden" ? 0 : 1,
            pointerEvents: isOpen ? "auto" : "none",
          }}
        >
          <div className={cx(s.ovBody, isOpen && s.ovBodyOn)}>
            <span className={s.ovTop}>
              <span className={s.ovIcon}>
                <Path d={c.icon} size={look === "h" ? 24 : 34} />
              </span>
              <span className={s.ovCount}>{card + 1} / 4</span>
            </span>
            <span className={s.ovHead}>
              <span>{c.label}</span>
              <b>{c.title}</b>
            </span>
            <span className={s.ovText}>{c.text}</span>
            <span className={s.ovPoints}>
              {c.points.map((t) => (
                <span key={t}>{t}</span>
              ))}
            </span>
            <span className={s.ovProg}>
              <span className={cx(isOpen && !still && s.ovProgOn)} />
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}

function Path({ d, size = 26 }: { d: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}

/** Draft reviews (previews only): a list on F and G, one at a time with dots on H. */
function Reviews({ look, title }: { look: PaywallLook; title: [string, string] }) {
  const [k, setK] = useState(0);
  const [out, setOut] = useState(false);
  const n = PW2.reviews.length;
  /** Fade the card out, swap the review, fade back in. */
  const goTo = (next: number | ((k: number) => number)) => {
    setOut(true);
    setTimeout(() => {
      setK((kk) => (typeof next === "function" ? next(kk) : next));
      setOut(false);
    }, 350);
  };
  useEffect(() => {
    if (look !== "h" || prefersReducedMotion()) return;
    const t = setInterval(() => goTo((kk) => (kk + 1) % n), 4500);
    return () => clearInterval(t);
    // Once per mount; goTo only uses state setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [look]);
  const r = PW2.reviews[k];
  return (
    <section className={s.section}>
      <Heading text={title} />
      {look === "h" ? (
        <figure className={s.reviewH}>
          <div className={cx(s.reviewBody, out && s.reviewOut)}>
            <div className={s.reviewTop}>
              <span>
                <b>{r.title}</b>
                <Stars />
              </span>
              <span className={s.reviewWho}>{r.who}</span>
            </div>
            <blockquote>{r.text}</blockquote>
          </div>
          <div className={s.reviewDots}>
            {PW2.reviews.map((x, i) => (
              <button
                key={x.who}
                type="button"
                className={cx(s.reviewDot, i === k && s.reviewDotOn)}
                aria-label={`Review ${i + 1} of ${n}`}
                aria-current={i === k}
                onClick={() => goTo(i)}
              />
            ))}
          </div>
        </figure>
      ) : (
        <div className={s.reviewList}>
          {PW2.reviews.map((x) => (
            <figure key={x.who} className={s.review}>
              <div className={s.reviewTop}>
                <Stars />
                <span className={s.reviewWho}>{x.who}</span>
              </div>
              <blockquote>{x.text}</blockquote>
            </figure>
          ))}
        </div>
      )}
      <p className={s.draft}>{PW2.draftNote}</p>
    </section>
  );
}

function Stars() {
  return (
    <span className={s.stars} role="img" aria-label="5 stars">
      ★★★★★
    </span>
  );
}

function Faq({ look, title }: { look: PaywallLook; title: [string, string] }) {
  const [open, setOpen] = useState(-1);
  return (
    <section className={cx(s.section, look === "f" && s.faqCard)}>
      <Heading text={title} />
      <div className={s.faq}>
        {PW2.faq.map(([q, ans], i) => (
          <div key={q} className={cx(s.faqItem, open === i && s.faqOpen)}>
            <button
              type="button"
              aria-expanded={open === i}
              onClick={() => setOpen((o) => (o === i ? -1 : i))}
            >
              {q}
              <span className={s.chev} aria-hidden="true">
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                >
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </span>
            </button>
            {open === i && <p>{ans}</p>}
          </div>
        ))}
      </div>
    </section>
  );
}

function MoneyBack() {
  const M = PW2.moneyBack;
  return (
    <section className={s.moneyBack}>
      <div className={s.moneyTop}>
        <div>
          <h2>{M.title}</h2>
          <p>{M.body}</p>
        </div>
        <svg
          width="84"
          height="84"
          viewBox="0 0 100 100"
          role="img"
          aria-label="30-day money-back guarantee seal"
          className={s.seal}
        >
          <path d={SEAL} fill="var(--pw-seal)" />
          <circle
            cx="50"
            cy="50"
            r="33"
            fill="none"
            stroke="#fff"
            strokeOpacity=".55"
            strokeWidth="1.5"
            strokeDasharray="2 3"
          />
          <g fill="#fff" textAnchor="middle" fontWeight="800">
            <text x="50" y="50" fontSize="24" fontWeight="900">
              30
            </text>
            <text x="50" y="62" fontSize="7.5" letterSpacing="1">
              DAY MONEY
            </text>
            <text x="50" y="71" fontSize="7.5" letterSpacing="1">
              BACK
            </text>
          </g>
        </svg>
      </div>
      <p>
        {M.ask.replace("{email}", SUPPORT_EMAIL)} <a href="/legal/subscription">{M.link}</a>.
      </p>
    </section>
  );
}
