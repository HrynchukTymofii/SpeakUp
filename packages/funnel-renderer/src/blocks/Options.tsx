import type { BlockOption, OptionsBlock } from "@speakup/shared";
import { useId, type CSSProperties } from "react";
import s from "./blocks.module.css";
import { boxProps, cx, useBlocks } from "./context";
import { LineIcon } from "./icons";

/**
 * A question with options. Each option is a button with the radio (single) or checkbox (multi)
 * role, named by its label, in a group named by the screen's title. A single pick is saved at
 * once; with `autoAdvance` it also leaves the screen (after its reaction drawer, if it has one).
 * A multiple choice stops at `max`: the other options stay focusable but can't be picked.
 */

/** Where a date picked for a `pickDate` option is saved (funnel-templates.ts). */
const dateKey = (key: string) => `${key}-date`;

/**
 * A date the screen can move on with: whole (YYYY-MM-DD) and in a sane range. While a year is typed
 * digit by digit the browser reports "0002-…", "0020-…": those are saved, but don't advance.
 */
const SANE_YEARS = { min: 1900, max: 2100 };
export function wholeDate(value: string): boolean {
  const match = /^(\d{4})-\d{2}-\d{2}$/.exec(value);
  const year = match ? Number(match[1]) : NaN;
  return year >= SANE_YEARS.min && year <= SANE_YEARS.max;
}

function OptionBody({ option, imageStyle }: { option: BlockOption; imageStyle?: string }) {
  const { assetUrl } = useBlocks();
  const { image } = option;
  const src = image && (image.src ?? (image.asset ? assetUrl(image.asset) : undefined));
  return (
    <>
      {src && (
        <span className={cx(s.optionImage, s[`optionImage-${imageStyle ?? "tile"}`])}>
          <img src={src} alt="" decoding="async" />
        </span>
      )}
      {!src && option.icon && (
        <span className={cx(s.optionIcon, s[`optionIcon-${option.icon}`])}>
          <LineIcon name={option.icon} size={20} />
        </span>
      )}
      <span className={s.optionText}>
        <span className={s.optionLabel}>{option.label}</span>
        {option.hint && <span className={s.optionHint}>{option.hint}</span>}
      </span>
    </>
  );
}

export function OptionsView({ block }: { block: OptionsBlock }) {
  const { answers, setAnswer, submit, react, titleId, fill } = useBlocks();
  const dateId = useId();
  const key = block.question.key;
  const answer = Object.hasOwn(answers, key) ? answers[key] : undefined;
  const picked: string[] = Array.isArray(answer)
    ? answer
    : typeof answer === "string"
      ? [answer]
      : [];
  const single = block.mode === "single";
  const layout = block.layout ?? "list";
  const full = !single && block.max !== undefined && picked.length >= block.max;
  const datePick = single
    ? block.options.find((o) => o.pickDate && picked.includes(o.value))
    : undefined;
  const pickedDate = answers[dateKey(key)];

  const leaveAfter = (option: BlockOption) => {
    if (option.reaction) {
      const { heading, body } = option.reaction;
      react(
        { heading: heading && fill(heading), body: fill(body) },
        block.autoAdvance ? submit : undefined,
      );
    } else if (block.autoAdvance) {
      submit();
    }
  };

  const pick = (option: BlockOption) => {
    if (single) {
      setAnswer(key, option.value);
      // A date option waits for its date before anything else happens.
      if (!option.pickDate) leaveAfter(option);
      return;
    }
    if (picked.includes(option.value)) {
      const rest = picked.filter((v) => v !== option.value);
      setAnswer(key, rest.length > 0 ? rest : undefined);
    } else if (!full) {
      setAnswer(key, [...picked, option.value]);
    }
  };

  const style: CSSProperties =
    layout === "grid"
      ? { gridTemplateColumns: `repeat(${block.columns ?? 2}, minmax(0, 1fr))` }
      : {};
  return (
    <div className={s.options} {...boxProps(block)}>
      <div
        role={single ? "radiogroup" : "group"}
        aria-labelledby={titleId}
        className={cx(
          s[`layout-${layout}`],
          layout === "yesno" && block.options.length === 2 && s.yesNoPair,
        )}
        style={style}
      >
        {block.options.map((option) => {
          const on = picked.includes(option.value);
          const blocked = !on && full;
          return (
            <button
              key={option.id}
              type="button"
              role={single ? "radio" : "checkbox"}
              aria-checked={on}
              aria-disabled={blocked || undefined}
              className={cx(s.option, on && s.optionOn, blocked && s.optionBlocked)}
              onClick={() => pick(option)}
            >
              <OptionBody option={option} imageStyle={block.imageStyle} />
              {layout === "list" && (
                <span className={cx(single ? s.dot : s.box, on && s.markOn)} aria-hidden="true">
                  {on && <LineIcon name="check" size={16} />}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {datePick && dateKey(key).length <= 64 && (
        <label className={s.field} htmlFor={dateId}>
          <span className={s.fieldLabel}>{datePick.label}</span>
          <input
            id={dateId}
            type="date"
            className={s.input}
            value={typeof pickedDate === "string" ? pickedDate : ""}
            onChange={(event) => {
              const value = event.target.value;
              setAnswer(dateKey(key), value || undefined);
              if (wholeDate(value)) leaveAfter(datePick);
            }}
          />
        </label>
      )}
    </div>
  );
}
