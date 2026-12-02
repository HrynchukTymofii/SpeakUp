import type { CustomBlockProps } from "../index";
import { COPY } from "./content";
import s from "./custom.module.css";
import { readAnswers, scienceQuote } from "./logic";

/**
 * The science screen's line (v1 screen 5, drawn on a dark screen): picked by the situation
 * answered under `from`, else by the difficulties under `fallback`, with the research it's based
 * on. The line is the owner's copy, not a quote, so it has no quotation marks. It is the screen's
 * title (an h1, as in v1), so the screen around it has no heading of its own.
 */
export function ScienceQuote({ answers, props }: CustomBlockProps<"science_quote">) {
  const q = scienceQuote(
    readAnswers(answers, {
      situation: props.from,
      ...(props.fallback && { difficulties: props.fallback }),
    }),
  );
  return (
    <div>
      <h1 className={s.sciQuote}>{q.quote}</h1>
      <p className={s.sciSource}>
        {COPY.science.basedOn} {q.source}
      </p>
    </div>
  );
}
