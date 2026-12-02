import type { InputBlock } from "@speakup/shared";
import { useId, useState } from "react";
import s from "./blocks.module.css";
import { boxProps, cx, useBlocks } from "./context";

/**
 * A typed answer: `text` saves a short answer under its question; `email` is the lead's email,
 * kept on the screen and handed to the app when the screen is submitted (never an answer).
 */

/** Enough of an address to send to: something@something.something, no spaces. */
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const EMAIL_MAX_LENGTH = 254;

export function InputView({ block }: { block: InputBlock }) {
  const { answers, setAnswer, email, setEmail } = useBlocks();
  const id = useId();
  const [touched, setTouched] = useState(false);
  const isEmail = block.kind === "email";
  const key = block.question?.key;
  const stored = key !== undefined && Object.hasOwn(answers, key) ? answers[key] : undefined;
  const value = isEmail ? email : typeof stored === "string" ? stored : "";
  const invalid = isEmail && touched && value !== "" && !EMAIL_PATTERN.test(value.trim());
  return (
    <div className={s.field} {...boxProps(block)}>
      {block.label && (
        <label className={s.fieldLabel} htmlFor={id}>
          {block.label}
        </label>
      )}
      <input
        id={id}
        className={cx(s.input, invalid && s.inputInvalid)}
        type={isEmail ? "email" : "text"}
        inputMode={isEmail ? "email" : undefined}
        autoComplete={isEmail ? "email" : "off"}
        aria-label={block.label ? undefined : (block.placeholder ?? (isEmail ? "Email" : "Answer"))}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? `${id}-error` : undefined}
        aria-required={block.required || undefined}
        placeholder={block.placeholder}
        maxLength={isEmail ? EMAIL_MAX_LENGTH : block.maxLength}
        value={value}
        onBlur={() => setTouched(true)}
        onChange={(event) => {
          const next = event.target.value;
          if (isEmail) setEmail(next);
          else if (key !== undefined) setAnswer(key, next.trim() === "" ? undefined : next);
        }}
      />
      {invalid && (
        <p id={`${id}-error`} className={s.fieldError}>
          Check the email address
        </p>
      )}
    </div>
  );
}
