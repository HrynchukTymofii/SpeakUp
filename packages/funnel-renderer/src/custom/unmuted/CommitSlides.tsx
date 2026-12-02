import { useEffect, useMemo, useRef, useState } from "react";
import { Inline } from "../../core/Inline";
import { fillText } from "../../core/text";
import type { CustomBlockProps } from "../index";
import s from "./custom.module.css";
import { datedSlides, readAnswers } from "./logic";

/** Blank first; each slide lands, holds, then leaves fast; the last moves on after `last`. */
export const COMMIT_TIMING = { blank: 500, land: 700, hold: 1500, leave: 350, last: 1000 };

/**
 * The commitment (v1 screen 29, drawn on a dark screen): a blank moment, then each slide lands
 * from "in front of" the viewer, holds, and leaves before the next; shortly after the last the
 * screen moves on by itself. A slide's plain words read as its lead, **bold** as the main line and
 * *accent* as the line under it; `{{date}}` is one of the plan's dates (logic.ts `datedSlides`).
 * With reduced motion the slides still follow each other, without the zoom.
 */
export function CommitSlides({ answers, next, props }: CustomBlockProps<"commit_slides">) {
  const { slides } = props;
  const dates = useMemo(() => datedSlides(slides, readAnswers(answers)), [slides, answers]);
  // -1 = the blank moment; then the index of the slide on screen.
  const [i, setI] = useState(-1);
  const [leaving, setLeaving] = useState(false);
  const nextRef = useRef(next);
  useEffect(() => {
    nextRef.current = next;
  });
  useEffect(() => {
    const T = COMMIT_TIMING;
    const last = i === slides.length - 1;
    let t: ReturnType<typeof setTimeout>;
    if (i < 0) t = setTimeout(() => setI(0), T.blank);
    else if (last) t = setTimeout(() => nextRef.current(), T.land + T.last);
    else if (!leaving) t = setTimeout(() => setLeaving(true), T.land + T.hold);
    else
      t = setTimeout(() => {
        setLeaving(false);
        setI((n) => n + 1);
      }, T.leave);
    return () => clearTimeout(t);
  }, [i, leaving, slides.length]);

  const slide = slides[i];
  const date = dates[i];
  // The slide's markup is parsed first and each plain piece filled after, so no answer or date
  // can turn into markup.
  const fill = (text: string) =>
    fillText(text, { answers, appAnswers: {}, labels: {}, values: date ? { date } : {} });
  return (
    <div className={s.landing} aria-live="polite">
      {slide !== undefined && (
        <p key={i} className={`${s.landLine} ${leaving ? s.landOut : s.landIn}`}>
          <Inline text={slide} fill={fill} />
        </p>
      )}
    </div>
  );
}
