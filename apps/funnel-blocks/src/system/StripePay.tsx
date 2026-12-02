"use client";

import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { useMemo, useState } from "react";
import { PrimaryButton, Rich, cx, fill, ui } from "@/components/ui/ui";
import { money } from "@/lib/handoff";
import { elementsOptions, getStripe, readTokens } from "@/lib/stripe-client";
import type { PricePlan } from "@/services";
import { PAYWALL_COPY } from "./copy";
import { trackSystem } from "./pixel";
import v from "./paywall-v1.module.css";

/**
 * Real Stripe Payment Element (Google Pay / Apple Pay / PayPal / card, whatever the account has switched on) with a
 * MOCKED last step, as in apps/funnel v1. `elements.submit()` validates what the visitor entered; creating the
 * subscription and confirming the payment needs the server endpoint (POST /api/billing/checkout → clientSecret, then
 * stripe.confirmPayment), which isn't built yet, so nothing is charged and the sheet says so.
 */
export function StripePay({
  stripeKey,
  plan,
  email,
}: {
  stripeKey: string;
  plan: PricePlan;
  email: string;
}) {
  // Stripe's iframes can't read CSS variables, so the tokens are resolved here, in the browser.
  const options = useMemo(
    () => (typeof document === "undefined" ? null : elementsOptions(plan, readTokens())),
    [plan],
  );
  return (
    <div data-stripe="payment" className={v.stripePay}>
      {options && (
        <Elements stripe={getStripe(stripeKey)} options={options}>
          <PayForm plan={plan} email={email} />
        </Elements>
      )}
    </div>
  );
}

function PayForm({ plan, email }: { plan: PricePlan; email: string }) {
  const P = PAYWALL_COPY;
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const pay = async () => {
    if (!stripe || !elements || busy) return;
    setBusy(true);
    setError(null);
    const { error: invalid } = await elements.submit();
    if (invalid) {
      setError(invalid.message ?? P.payError);
      setBusy(false);
      return;
    }
    // MOCK TO BE REPLACED: POST /api/billing/checkout, then stripe.confirmPayment({ elements, clientSecret }).
    trackSystem("v1_checkout_details_ok", { plan: plan.id, mocked: true });
    setBusy(false);
    setDone(true);
  };

  if (done)
    return (
      <div className={v.payDone} role="status">
        <b>{P.mockDoneTitle}</b>
        <p className={ui.body}>
          <Rich text={fill(P.mockDoneBody, { price: money(plan.introAmount) })} />
        </p>
      </div>
    );

  return (
    <>
      <PaymentElement
        options={{
          layout: {
            type: "accordion",
            defaultCollapsed: false,
            radios: "always",
            spacedAccordionItems: true,
          },
          defaultValues: { billingDetails: { email } },
        }}
      />
      {error && (
        <p className={v.payErr} role="alert">
          {error}
        </p>
      )}
      <PrimaryButton className={v.payBtn} disabled={!stripe || busy} onClick={pay}>
        {busy ? P.paying : fill(P.payCta, { price: money(plan.introAmount) })}
      </PrimaryButton>
      <p className={cx(ui.small, v.payNote)}>{P.mockNote}</p>
    </>
  );
}
