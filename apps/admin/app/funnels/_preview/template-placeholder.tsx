import { variantContent, type FunnelScreenNodeDef } from "@speakup/shared";
import type { ReactNode } from "react";
import { Icon } from "@/components/icons";
import { nodeTitle, TEMPLATE_INFO } from "../[slug]/graph/templates";

/** The labels of a screen's options, when its content has a list of them. */
function optionLabels(content: object): string[] {
  const options: unknown = "options" in content ? content.options : undefined;
  if (!Array.isArray(options)) return [];
  return options.flatMap((option: unknown) =>
    typeof option === "object" &&
    option !== null &&
    "label" in option &&
    typeof option.label === "string"
      ? [option.label]
      : [],
  );
}

/**
 * An older template screen, as the admin app draws it. Its look lives in apps/web's funnel
 * templates, which this app doesn't carry, so it shows what identifies the screen instead: the
 * template's name, its heading (a variation's when `variantId` names one) and its options' labels.
 * Its content is still edited in the screen's form. `children` goes under it (the test run's
 * exit buttons).
 */
export function TemplatePlaceholder({
  node,
  variantId,
  children,
}: {
  node: FunnelScreenNodeDef;
  variantId?: string | undefined;
  children?: ReactNode;
}) {
  const info = TEMPLATE_INFO[node.template];
  const content: object = variantContent(node, variantId);
  const heading =
    "heading" in content && typeof content.heading === "string" && content.heading.trim()
      ? content.heading
      : nodeTitle(node);
  const options = optionLabels(content);
  return (
    <div data-testid="template-placeholder" className="flex flex-1 flex-col gap-4 pb-6">
      <p className="inline-flex items-center gap-1.5 self-start rounded-full bg-card-2 px-3 py-1 text-xs font-bold text-muted">
        <Icon name={info.icon} className="size-4" />
        {info.name}
      </p>
      <h2 className="text-[24px] leading-tight font-bold tracking-[-0.02em] text-ink">{heading}</h2>
      {options.length > 0 && (
        <ul aria-label="Answers" className="flex flex-col gap-2">
          {options.map((label, i) => (
            <li
              key={i}
              className="rounded-2xl border border-line bg-card px-4 py-3 text-sm font-semibold text-ink"
            >
              {label}
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm text-muted">
        A template screen: edit its copy in the screen’s form. Its look isn’t drawn here.
      </p>
      {children}
    </div>
  );
}
