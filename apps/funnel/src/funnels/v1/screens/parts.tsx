"use client";

import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { Header, Img, PrimaryButton, Rich, Sheet, cx, obj, ui } from "@/components/ui/ui";
import { COPY, SCREEN, SECTIONS } from "../content";
import { logoFor } from "../keys";
import { sectionFill, showsLogo } from "../logic";
import { paintPage } from "../page";
import { boundFunnel, goBack, type V1State, trackV1 } from "../state";
import type { Option, ScreenId } from "../types";
import sh from "@/screens/shared/shared.module.css";
import v from "./v1.module.css";

export interface V1Props {
  st: V1State;
  next: () => void;
}

const NO_BACK = new Set<ScreenId>(["hero", "loader", "paywall"]);
const NO_PROGRESS = new Set<ScreenId>(["email", "plan", "commit", "paywall"]);

/** Header (back + logo on the first screen) and the 4-section progress bar. `dark` = full-colour reflection screens (spec rule 3). */
export function Frame({
  st,
  dark,
  className,
  children,
}: {
  st: V1State;
  dark?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const id = st.cur;
  const sec = SCREEN[id].section;
  // Before paint, so the window and the screen change colour in the same frame.
  useLayoutEffect(() => {
    if (!dark) return;
    paintPage(document, true);
    return () => paintPage(document, false);
  }, [dark]);
  return (
    <div className={cx(ui.screen, dark && v.dark, className)}>
      <Header
        onBack={NO_BACK.has(id) || !st.hist.length ? null : goBack}
        stage={NO_PROGRESS.has(id) ? null : { n: sec, label: SECTIONS[sec] }}
        fill={sectionFill(id, st.answers, st.flags)}
        checks
        // The logo heads the first screen and every screen without a chapter header (email onwards).
        logo={showsLogo(id) || NO_PROGRESS.has(id)}
        logoSrc={logoFor(boundFunnel())}
      />
      {children}
    </div>
  );
}

/** Selected state at once, move on after 220ms; ignores taps while moving. */
export function usePick(next: () => void) {
  const busy = useRef(false);
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (t.current) clearTimeout(t.current);
    },
    [],
  );
  // 220ms: long enough to see the pick land before the screen leaves (+ the 160ms exit in V1App).
  return (select: () => void, then: () => void = next, wait = 220) => {
    if (busy.current) return;
    busy.current = true;
    select();
    t.current = setTimeout(() => {
      busy.current = false;
      then();
    }, wait);
  };
}

/** Title with the screen's sub line when it has one. */
export function Title({ id, children }: { id: ScreenId; children?: ReactNode }) {
  const d = SCREEN[id];
  if (d.lead)
    return (
      <h1 className={cx(ui.title, ui.q, ui.balance)}>
        <span className={v.titleLead}>{d.lead}</span> {children ?? d.title}
      </h1>
    );
  if (!d.sub) return <h1 className={cx(ui.title, ui.q, ui.balance)}>{children ?? d.title}</h1>;
  return (
    <div className={ui.head}>
      <h1 className={cx(ui.title, ui.balance)}>{children ?? d.title}</h1>
      <p className={ui.sub}>{d.sub}</p>
    </div>
  );
}

export function Continue({
  next,
  label = COPY.continue,
  onNavy,
}: {
  next: () => void;
  label?: string;
  onNavy?: boolean;
}) {
  return (
    <div className={ui.cta}>
      <PrimaryButton onClick={next} onNavy={onNavy}>
        {label}
      </PrimaryButton>
    </div>
  );
}

/** The bottom sheet some answers open before moving on (spec rule 9). */
export function Drawer({ o, onContinue }: { o: Option; onContinue: () => void }) {
  const d = o.drawer!;
  useEffect(() => trackV1("v1_drawer_shown", { title: d.title }), [d.title]);
  return (
    <Sheet label={d.title}>
      <figure className={cx(ui.scene, sh.sheetFig, sh.sheetObj)}>
        <Img src={obj(d.img)} />
      </figure>
      <h2 className={sh.sheetTitle}>{d.title}</h2>
      <p className={cx(ui.body, sh.sheetBody)}>
        <Rich text={d.body} />
      </p>
      <PrimaryButton className={sh.sheetCta} onClick={onContinue} autoFocus>
        {COPY.continue}
      </PrimaryButton>
    </Sheet>
  );
}
