"use client";

import { SignUp, useAuth } from "@clerk/nextjs";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Mascot } from "@/components/mascot";
import { installHref } from "@/lib/pwa/install-href";
import { useApi } from "@/lib/use-api";
import { track } from "../analytics";
import { useFunnelStore } from "../store";
import { StepHeading } from "../ui";

/** How often we look whether Stripe's webhook has made the new account Pro. */
const POLL_MS = 2_000;

/**
 * Back from Stripe's checkout (Unmuted v1: pay first, account after). The buyer creates their
 * account with Clerk (Google, Apple or a password, no email link needed: they've just paid).
 * Signed in, the guest session is claimed, which moves the paid subscription to the account;
 * once the account is Pro (the webhook may land a moment later) it's on to the app.
 */
export function PaidAccount({ stepId, returnUrl }: { stepId: string; returnUrl: string }) {
  const { isLoaded, isSignedIn } = useAuth();
  const api = useApi();
  const router = useRouter();
  const { guestToken, claimed, setClaimed } = useFunnelStore();

  const claim = useMutation({
    mutationFn: () => api.claimFunnel(guestToken ?? ""),
    onSuccess: () => {
      setClaimed();
      track("funnel_signup_completed", { step: stepId });
    },
  });
  const { mutate, isIdle } = claim;
  useEffect(() => {
    if (isLoaded && isSignedIn && guestToken && !claimed && isIdle) mutate();
  }, [isLoaded, isSignedIn, guestToken, claimed, isIdle, mutate]);

  const me = useQuery({
    queryKey: ["me", "after-payment"],
    queryFn: () => api.getMe(),
    enabled: Boolean(isSignedIn) && claimed,
    refetchInterval: (q) => (q.state.data?.entitlements.plan === "pro" ? false : POLL_MS),
  });
  const pro = me.data?.entitlements.plan === "pro";
  useEffect(() => {
    if (pro) router.push(installHref("purchase"));
  }, [pro, router]);

  if (!isLoaded) return <p className="text-muted">Loading…</p>;

  if (isSignedIn) {
    return (
      <div className="flex flex-col items-center gap-3 py-10 text-center">
        <Mascot mood="happy" size={96} />
        <p className="font-bold text-ink">Activating your plan…</p>
        {claim.isError && (
          <p role="alert" className="text-sm font-medium text-danger">
            We couldn&apos;t attach your purchase to this account. Sign in with the account you
            created after paying, or contact support.
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <StepHeading
        title="Payment received. Create your account"
        subtitle="Use Google, Apple, or an email and password. Your plan is waiting for you."
      />
      <div className="flex justify-center">
        {/* routing="hash": the whole sign-up happens inside this page, then back here. */}
        <SignUp
          routing="hash"
          forceRedirectUrl={returnUrl}
          signInForceRedirectUrl={returnUrl}
          signInUrl={`/sign-in?redirect_url=${encodeURIComponent(returnUrl)}`}
        />
      </div>
    </div>
  );
}
