"use client";

import { Rich, cx, ui } from "@/funnel/quiz/components/ui/ui";
import { HEARD } from "@/funnel/quiz/content/quiz";
import { I7 } from "@/funnel/quiz/content/screens";
import { heardRows } from "@/funnel/quiz/lib/quiz/logic";
import { Frame, visited, type ScreenProps } from "./shared/Frame";
import { Continue } from "./shared/parts";
import sh from "./shared/shared.module.css";
import x from "./I7Mirror.module.css";

/** I7 · What people hear: up to 3 habits → what listeners hear. */
export function I7Mirror({ st, next }: ScreenProps) {
  const rows = heardRows(st.answers, visited(st));
  return (
    <Frame st={st}>
      <h1 className={cx(ui.titleBig, ui.q)}>{rows.length ? I7.title : I7.titleNone}</h1>
      {rows.length ? (
        <>
          <ul className={x.rows}>
            {rows.map((k, i) => (
              <li key={k} className={x.heardRow} style={{ animationDelay: `${i * 150}ms` }}>
                <span className={cx(sh.habitChip, x.chip)}>{HEARD[k]![0]}</span>
                <svg
                  width="28"
                  height="34"
                  viewBox="0 0 28 34"
                  fill="none"
                  stroke="#1F4FD8"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path
                    className={x.arrowPath}
                    style={{ animationDelay: `${300 + i * 150}ms` }}
                    d="M8 2v14a8 8 0 0 0 8 8h8M19 19l5 5-5 5"
                  />
                </svg>
                <span className={x.heard}>
                  <span className={x.heardLabel}>{I7.listeners}</span>
                  <span className={x.heardText}>{HEARD[k]![1]}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className={cx(ui.body, x.outro)}>
            <Rich text={I7.outro} />
          </p>
        </>
      ) : (
        <p className={cx(ui.body, x.none)}>{I7.none}</p>
      )}
      <Continue next={next} />
    </Frame>
  );
}
