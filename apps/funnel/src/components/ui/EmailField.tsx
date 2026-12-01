"use client";

import { forwardRef, useId, useState } from "react";
import { emailSuggestions } from "@/lib/email";
import { cx, ui } from "./ui";
import s from "./EmailField.module.css";

/**
 * Email input with an autocomplete dropdown right under it (combobox): from the first character it lists
 * "typed@gmail.com", "typed@icloud.com"…, filtered by whatever follows "@". Tapping a row fills the field and closes
 * the list; the visitor can also ignore it and keep typing. Arrow keys + Enter pick, Escape closes.
 */
export const EmailField = forwardRef<
  HTMLInputElement,
  {
    value: string;
    onChange: (v: string) => void;
    label: string;
    placeholder?: string;
    invalid?: boolean;
    describedBy?: string;
  }
>(function EmailField({ value, onChange, label, placeholder, invalid, describedBy }, ref) {
  const id = useId();
  const listId = `${id}-list`;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const rows = open ? emailSuggestions(value) : [];
  const shown = rows.length > 0;

  const choose = (v: string) => {
    onChange(v);
    setOpen(false);
    setActive(-1);
  };

  return (
    <div className={ui.field}>
      <label htmlFor={id} className={ui.fieldLabel}>
        {label}
      </label>
      <div className={s.wrap}>
        <input
          ref={ref}
          id={id}
          className={cx(ui.input, invalid && ui.inputError, shown && s.inputOpen)}
          type="email"
          name="email"
          inputMode="email"
          // The browser's own autofill list would sit on top of ours.
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          placeholder={placeholder}
          value={value}
          role="combobox"
          aria-expanded={shown}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={shown && active >= 0 ? `${listId}-${active}` : undefined}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={(e) => {
            if (!shown) return;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              const step = e.key === "ArrowDown" ? 1 : -1;
              setActive((a) => (a + step + rows.length) % rows.length);
            } else if (e.key === "Enter" && active >= 0) {
              e.preventDefault();
              choose(rows[active]);
            } else if (e.key === "Escape") {
              setOpen(false);
            }
          }}
        />
        <ul id={listId} role="listbox" aria-label={label} className={s.list} hidden={!shown}>
          {rows.map((r, i) => {
            const at = r.indexOf("@");
            return (
              <li
                key={r}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                className={cx(s.row, i === active && s.rowActive)}
                // Keep focus in the input (no blur before the click lands).
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => choose(r)}
              >
                {r.slice(0, at)}
                <span className={s.domain}>{r.slice(at)}</span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
});
