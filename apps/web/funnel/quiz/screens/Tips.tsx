"use client";

import { useState } from "react";
import { Img, PrimaryButton, TextLink, cx, obj, ui } from "@/funnel/quiz/components/ui/ui";
import { TIPS } from "@/funnel/quiz/content/screens";
import { update } from "@/funnel/quiz/lib/store";
import { services } from "@/funnel/quiz/services";
import { Frame, type ScreenProps } from "./shared/Frame";
import x from "./Tips.module.css";

/** CONSENT · Weekly speaking tips opt-in (marketing email consent, separate from cookie consent). */
export function Tips({ st, next }: ScreenProps) {
  const [busy, setBusy] = useState(false);
  const choose = (yes: boolean) => {
    if (busy) return;
    setBusy(true);
    update((s) => ({ ...s, marketing: yes }));
    void services.leads.setMarketingConsent(st.leadId, yes);
    services.tracking.track("CompleteRegistration", {
      status: yes ? "tips_opt_in" : "tips_opt_out",
    });
    next();
  };
  return (
    <Frame st={st}>
      <div className={x.consent}>
        <span className={x.rings} aria-hidden="true">
          <i className={x.outer} />
          <i className={x.inner} />
          <Img src={obj("paper-plane")} className={x.plane} />
        </span>
        <div className={x.text}>
          <h1 className={ui.title}>{TIPS.title}</h1>
          <p className={cx(ui.body, ui.muted)}>{TIPS.body}</p>
        </div>
      </div>
      <div className={x.actions}>
        <PrimaryButton onClick={() => choose(true)}>{TIPS.yes}</PrimaryButton>
        <TextLink onClick={() => choose(false)}>{TIPS.no}</TextLink>
      </div>
    </Frame>
  );
}
