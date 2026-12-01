"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { DEMO_TOOLS } from "@/config/funnel";
import { FUNNELS, funnelAt } from "@/funnels/registry";
import { Icon } from "../ui/Icon";
import { cx } from "../ui/ui";
import s from "./FunnelSwitcher.module.css";

/**
 * Dev tool: a tab on the right edge that opens the list of funnels and switches between them.
 * On locally and on preview links, off on production (DEMO_TOOLS), like the debug panel.
 */
export function FunnelSwitcher() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!DEMO_TOOLS) return null;
  const cur = funnelAt(pathname ?? "/");

  return (
    <div ref={ref} className={cx(s.root, open && s.rootOpen)}>
      {open && (
        <nav className={s.panel} aria-label="Funnels">
          <span className={s.head}>Funnels · dev</span>
          <ul>
            {FUNNELS.map((f) => {
              const on = f.id === cur.id;
              return (
                <li key={f.id}>
                  {/* Full page load: each funnel boots its own store and inline scripts. */}
                  <a
                    href={f.href}
                    className={cx(s.item, on && s.itemOn)}
                    aria-current={on ? "page" : undefined}
                  >
                    <span className={s.radio} aria-hidden="true">
                      {on && <Icon name="check" size={12} stroke={3.2} />}
                    </span>
                    <span className={s.text}>
                      <span className={s.name}>{f.name}</span>
                      <span className={s.note}>
                        {f.href} · {f.note}
                      </span>
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            className={s.restart}
            onClick={() => {
              try {
                localStorage.removeItem(cur.storageKey);
              } catch {
                /* storage blocked: nothing saved to clear */
              }
              // Full load: the funnel re-reads its (now empty) saved run.
              location.assign(cur.href);
            }}
          >
            <Icon name="replay" size={16} stroke={2.2} />
            Restart {cur.name}
          </button>
        </nav>
      )}
      <button
        type="button"
        className={s.tab}
        aria-expanded={open}
        aria-label={`Switch funnel (now: ${cur.name})`}
        onClick={() => setOpen((o) => !o)}
      >
        <span className={s.tabText}>{cur.name}</span>
        <Icon name={open ? "close" : "chevron"} size={14} stroke={2.4} />
      </button>
    </div>
  );
}
