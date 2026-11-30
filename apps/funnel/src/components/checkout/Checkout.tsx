"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { DEMO_TOOLS } from "@/config/funnel";
import { CHECKOUT } from "@/content/paywall";
import { money } from "@/lib/handoff";
import { lockScroll, unlockScroll } from "@/lib/scrollLock";
import { getState, update } from "@/lib/store";
import {
  services,
  type CardInput,
  type CheckoutIntent,
  type ConfirmResult,
  type PricePlan,
} from "@/services";
import { Icon } from "../ui/Icon";
import { PrimaryButton, Sheet, cx, fill, ui } from "../ui/ui";
import c from "./checkout.module.css";
import { validateCard } from "./validateCard";

/**
 * CO · Checkout sheet. States: idle → processing → (declined | threeDS → …) → success.
 *
 * MOCK TO BE REPLACED — CardFields stands in for Stripe's Payment Element (see services/mock/billing.mock.ts).
 * Everything else (states, copy, 3DS in-sheet, wallets hidden in Meta browsers, tracking) stays.
 */

type State = "idle" | "processing" | "declined" | "threeDS" | "success";

const TEST_CARDS: [string, string][] = [
  ["4242 4242 4242 4242", "success"],
  ["4000 0027 6000 3184", "3-D Secure"],
  ["4000 0000 0000 0002", "declined"],
];

export function Checkout({
  plan,
  priceSet,
  onClose,
}: {
  plan: PricePlan;
  priceSet: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const [state, setState] = useState<State>("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [errors, setErrors] = useState<Partial<Record<keyof CardInput, string>>>({});
  const [card, setCard] = useState<CardInput>({ number: "", expiry: "", cvc: "", zip: "" });
  const [wallets, setWallets] = useState<{ applePay: boolean; googlePay: boolean }>({
    applePay: false,
    googlePay: false,
  });
  const [email, setEmail] = useState(getState().email ?? "");
  const [editing, setEditing] = useState(false);
  const intent = useRef<Promise<CheckoutIntent> | null>(null);
  const started = useRef(false);
  const value = {
    value: plan.introAmount / 100,
    currency: plan.currency.toUpperCase(),
    content_ids: [plan.id],
  };

  // Create the subscription intent as soon as the sheet opens, so Pay is instant.
  const makeIntent = (forEmail: string) => {
    const s = getState();
    intent.current = services.billing.createCheckout({
      planId: plan.id,
      priceSet,
      email: forEmail,
      leadId: s.leadId,
      sessionId: s.sessionId,
      attribution: s.attribution,
      variants: s.variants,
    });
    intent.current.catch((err) => {
      services.monitoring.captureException(err, { where: "createCheckout" });
      setMessage(CHECKOUT.startFailed);
    });
  };

  useEffect(() => {
    lockScroll();
    services.billing.walletSupport().then(setWallets);
    // Once per opening, even if React re-runs the effect: one intent, one InitiateCheckout.
    if (!started.current) {
      started.current = true;
      makeIntent(email);
      services.tracking.track("InitiateCheckout", {
        ...value,
        content_type: "product",
        num_items: 1,
      });
    }
    return unlockScroll;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const finish = (r: ConfirmResult) => {
    if (r.status === "succeeded") {
      setState("success");
      update((x) => ({
        ...x,
        email,
        purchase: {
          subscriptionId: r.subscriptionId,
          planId: plan.id,
          amount: plan.introAmount,
          currency: plan.currency,
          email,
          at: Date.now(),
        },
      }));
      services.tracking.track(
        "Purchase",
        {
          ...value,
          content_type: "product",
          predicted_ltv: (plan.introAmount + plan.renewAmount * 3) / 100,
        },
        { eventId: `purchase.${r.subscriptionId}`, email },
      );
      setTimeout(() => router.replace("/success"), 1100);
    } else if (r.status === "requires_action") {
      setState("threeDS");
      services.tracking.event("checkout_3ds");
    } else {
      setState("declined");
      setMessage(r.message);
      services.tracking.event("checkout_declined", {
        code: r.status === "declined" ? r.code : "error",
      });
    }
  };

  const pay = async () => {
    if (state === "processing") return;
    const e = validateCard(card);
    setErrors(e);
    if (Object.keys(e).length) return;
    (document.activeElement as HTMLElement | null)?.blur();
    setMessage(null);
    setState("processing");
    services.tracking.track("AddPaymentInfo", value);
    try {
      finish(await services.billing.confirmCard(await intent.current!, card));
    } catch (err) {
      services.monitoring.captureException(err, { where: "confirmCard" });
      setState("declined");
      setMessage(CHECKOUT.failed);
    }
  };

  const payWallet = async () => {
    setState("processing");
    services.tracking.track("AddPaymentInfo", { ...value, payment: "wallet" });
    try {
      finish(await services.billing.confirmWallet(await intent.current!));
    } catch (err) {
      services.monitoring.captureException(err, { where: "confirmWallet" });
      setState("declined");
      setMessage(CHECKOUT.failed);
    }
  };

  const saveEmail = () => {
    const v = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) return;
    setEmail(v);
    update((x) => ({ ...x, email: v }));
    makeIntent(v);
    setEditing(false);
  };

  const busy = state === "processing" || state === "success";
  const showForm = state === "idle" || state === "processing" || state === "declined";
  const walletName = wallets.applePay ? "Apple Pay" : wallets.googlePay ? "Google Pay" : null;

  return (
    <Sheet
      label={`${plan.name}: ${fill(CHECKOUT.today, { price: money(plan.introAmount) })}`}
      onClose={busy ? undefined : onClose}
    >
      <div className={c.head}>
        <div className={c.summary}>
          <h2>{plan.name}</h2>
          <span className={c.today}>
            {fill(CHECKOUT.today, { price: money(plan.introAmount) })}
          </span>
          <span className={ui.small}>
            {fill(CHECKOUT.then, { price: money(plan.renewAmount), period: plan.renewLabel })}
          </span>
        </div>
        <button
          type="button"
          className={c.close}
          aria-label={CHECKOUT.close}
          onClick={onClose}
          disabled={busy}
        >
          <Icon name="close" size={22} stroke={2.2} />
        </button>
      </div>

      <div className={c.emailRow}>
        {editing ? (
          <input
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="done"
            value={email}
            aria-label={CHECKOUT.email}
            autoFocus
            onChange={(e) => setEmail(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && saveEmail()}
          />
        ) : (
          <span className={c.emailShown}>
            <span className={ui.small}>{CHECKOUT.email}</span>
            <span>{email}</span>
          </span>
        )}
        <button
          type="button"
          className={c.edit}
          disabled={busy}
          onClick={() => (editing ? saveEmail() : setEditing(true))}
        >
          {editing ? CHECKOUT.done : CHECKOUT.edit}
        </button>
      </div>

      <div className={c.body}>
        {state === "threeDS" && (
          <div className={c.bank}>
            <span className={c.bankTitle}>{CHECKOUT.bank}</span>
            <ThreeDS
              onDone={async (ok) => {
                setState("processing");
                finish(await services.billing.finish3ds(await intent.current!, ok));
              }}
            />
          </div>
        )}

        {showForm && (
          <>
            {walletName && (
              <div className={c.wallets}>
                <button type="button" className={c.wallet} onClick={payWallet} disabled={busy}>
                  {walletName === "Apple Pay" ? " Pay" : "G Pay"}
                  <span className="sr-only">{walletName}</span>
                </button>
                <div className={c.or}>{CHECKOUT.orCard}</div>
              </div>
            )}
            <CardFields
              card={card}
              errors={errors}
              declined={state === "declined"}
              busy={state === "processing"}
              onChange={(k, v) => {
                setCard((x) => ({ ...x, [k]: v }));
                if (errors[k]) setErrors((x) => ({ ...x, [k]: undefined }));
              }}
            />
            {message && (
              <p role="alert" className={ui.error}>
                <span className={ui.lineIcon}>
                  <Icon name="alert" size={18} stroke={2.2} />
                </span>
                {message}
              </p>
            )}
            <PrimaryButton busy={state === "processing"} onClick={pay}>
              {state === "processing"
                ? CHECKOUT.processing
                : fill(CHECKOUT.pay, { price: money(plan.introAmount) })}
            </PrimaryButton>
            {DEMO_TOOLS && (
              <p className={c.test}>
                {CHECKOUT.test}{" "}
                {TEST_CARDS.map(([n, l], i) => (
                  <span key={n}>
                    {i > 0 && " · "}
                    <button
                      type="button"
                      onClick={() =>
                        setCard({ number: n, expiry: "08 / 29", cvc: "123", zip: "10001" })
                      }
                    >
                      {l}
                    </button>
                  </span>
                ))}
              </p>
            )}
          </>
        )}

        {state === "success" && (
          <div className={c.success} role="status">
            <span className={c.successDot}>
              <Icon name="check" size={28} stroke={2.8} />
            </span>
            <span className={c.bankTitle}>{CHECKOUT.confirmed}</span>
          </div>
        )}
      </div>

      <p className={c.secure}>
        <Icon name="lock" size={14} stroke={2.2} />
        {CHECKOUT.secure}
      </p>
    </Sheet>
  );
}

const fmtCard = (v: string) =>
  v
    .replace(/\D/g, "")
    .slice(0, 16)
    .replace(/(\d{4})(?=\d)/g, "$1 ");
const fmtExp = (v: string, prev: string) => {
  const d = v.replace(/\D/g, "").slice(0, 4);
  if (v.length < prev.length) return v; // deleting: leave as typed
  if (d.length === 1 && Number(d) > 1) return `0${d} / `;
  return d.length >= 2 ? `${d.slice(0, 2)} / ${d.slice(2)}` : d;
};

/** MOCK TO BE REPLACED — stand-in for Stripe's Payment Element (number, expiry, CVC, ZIP with inline errors). */
function CardFields({
  card,
  errors,
  declined,
  busy,
  onChange,
}: {
  card: CardInput;
  errors: Partial<Record<keyof CardInput, string>>;
  declined: boolean;
  busy: boolean;
  onChange: (k: keyof CardInput, v: string) => void;
}) {
  return (
    <div className={cx(c.fields, busy && c.busyFields)}>
      <label className={c.label}>
        {CHECKOUT.card}
        <input
          className={cx(c.input, (errors.number || declined) && c.bad)}
          autoComplete="cc-number"
          inputMode="numeric"
          placeholder="1234 1234 1234 1234"
          value={card.number}
          onChange={(e) => onChange("number", fmtCard(e.target.value))}
        />
        {errors.number && <span className={c.fieldErr}>{errors.number}</span>}
      </label>
      <div className={c.two}>
        <label className={c.label}>
          {CHECKOUT.expiry}
          <input
            className={cx(c.input, errors.expiry && c.bad)}
            autoComplete="cc-exp"
            inputMode="numeric"
            placeholder="MM / YY"
            value={card.expiry}
            onChange={(e) => onChange("expiry", fmtExp(e.target.value, card.expiry))}
          />
          {errors.expiry && <span className={c.fieldErr}>{errors.expiry}</span>}
        </label>
        <label className={c.label}>
          {CHECKOUT.cvc}
          <input
            className={cx(c.input, errors.cvc && c.bad)}
            autoComplete="cc-csc"
            inputMode="numeric"
            placeholder="CVC"
            value={card.cvc}
            onChange={(e) => onChange("cvc", e.target.value.replace(/\D/g, "").slice(0, 4))}
          />
          {errors.cvc && <span className={c.fieldErr}>{errors.cvc}</span>}
        </label>
      </div>
      <label className={c.label}>
        {CHECKOUT.zip}
        <input
          className={cx(c.input, errors.zip && c.bad)}
          autoComplete="postal-code"
          value={card.zip}
          onChange={(e) => onChange("zip", e.target.value.slice(0, 10))}
        />
        {errors.zip && <span className={c.fieldErr}>{errors.zip}</span>}
      </label>
    </div>
  );
}

/** Stand-in for Stripe's 3-D Secure frame, rendered inside the sheet (no redirect, no new tab). */
function ThreeDS({ onDone }: { onDone: (ok: boolean) => void }) {
  const T = CHECKOUT.threeDS;
  return (
    <div className={c.frame}>
      <Icon name="shield" size={28} />
      <span className={c.frameTitle}>{T.title}</span>
      <span className={c.frameBody}>{T.body}</span>
      <div className={c.frameBtns}>
        <button type="button" className={c.frameOk} onClick={() => onDone(true)}>
          {T.ok}
        </button>
        <button type="button" className={c.frameFail} onClick={() => onDone(false)}>
          {T.fail}
        </button>
      </div>
    </div>
  );
}
