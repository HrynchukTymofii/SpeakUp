"use client";

import { useMemo, useState } from "react";
import { Icon } from "@/funnel/quiz/components/ui/Icon";
import { CheckBadge, fill, ui } from "@/funnel/quiz/components/ui/ui";
import { LANGS_ALL, LANGS_PINNED } from "@/funnel/quiz/content/quiz";
import { LANGUAGE } from "@/funnel/quiz/content/screens";
import { setAnswer } from "@/funnel/quiz/lib/store";
import { Frame, type ScreenProps } from "./shared/Frame";
import { Title, usePick } from "./shared/parts";
import x from "./Language.module.css";

/** Q6a · First language: search + pinned list + full list. Only shown to non-native speakers. */
export function Language({ st, next }: ScreenProps) {
  const [q, setQ] = useState("");
  const pick = usePick(next);
  const typed = q.trim();
  const results = useMemo(() => {
    const t = typed.toLowerCase();
    return t ? LANGS_ALL.filter((l) => l.toLowerCase().includes(t)).slice(0, 8) : [];
  }, [typed]);
  const choose = (l: string) => pick(() => setAnswer("Q6a", l), next, 180);
  const chevron = <Icon name="chevron" size={18} color="#A1A1AA" />;
  return (
    <Frame st={st}>
      <Title id="Q6a" />
      <label className={x.search}>
        <Icon name="search" size={20} color="#52525B" />
        <span className="sr-only">{LANGUAGE.search}</span>
        <input
          type="search"
          placeholder={LANGUAGE.placeholder}
          autoComplete="off"
          autoCapitalize="words"
          enterKeyHint="done"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && typed) choose(results[0] ?? typed);
          }}
        />
      </label>
      <div className={x.lists}>
        {typed ? (
          <>
            <span className={ui.label}>{LANGUAGE.results}</span>
            <div className={x.langGroup} role="listbox" aria-label={LANGUAGE.results}>
              {results.map((l) => (
                <button
                  key={l}
                  type="button"
                  role="option"
                  aria-selected={st.answers.Q6a === l}
                  className={x.langRow}
                  onClick={() => choose(l)}
                >
                  {l}
                  {chevron}
                </button>
              ))}
              {!results.some((r) => r.toLowerCase() === typed.toLowerCase()) && (
                <button
                  type="button"
                  role="option"
                  aria-selected={false}
                  className={x.langRow}
                  onClick={() => choose(typed)}
                >
                  <span>{fill(LANGUAGE.useTyped, { text: typed })}</span>
                  {chevron}
                </button>
              )}
            </div>
          </>
        ) : (
          <>
            <span className={ui.label}>{LANGUAGE.mostPicked}</span>
            <div className={x.langGroup} role="listbox" aria-label={LANGUAGE.mostPicked}>
              {LANGS_PINNED.map(([n, native]) => (
                <button
                  key={n}
                  type="button"
                  role="option"
                  aria-selected={st.answers.Q6a === n}
                  className={x.langRow}
                  onClick={() => choose(n)}
                >
                  <span>
                    {n}
                    <span className={x.native}>{native}</span>
                  </span>
                  {st.answers.Q6a === n ? <CheckBadge size={22} /> : chevron}
                </button>
              ))}
            </div>
            <span className={`${ui.label} ${x.allLabel}`}>{LANGUAGE.all}</span>
            <div className={x.langGroup} role="listbox" aria-label={LANGUAGE.all}>
              {LANGS_ALL.filter((l) => !LANGS_PINNED.some(([p]) => p === l)).map((l) => (
                <button
                  key={l}
                  type="button"
                  role="option"
                  aria-selected={st.answers.Q6a === l}
                  className={x.langRow}
                  onClick={() => choose(l)}
                >
                  {l}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </Frame>
  );
}
