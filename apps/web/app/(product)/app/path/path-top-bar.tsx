import Link from "next/link";
import { Icon } from "@/components/icons";

/**
 * The strip over the Path: the streak in days and today's minutes against the daily goal. The
 * whole strip is one link to the goal picker on Profile, so it is an easy target for a thumb.
 *
 * The caller decides where it sits (the Path screen makes it sticky) through `className`.
 */
export function PathTopBar({
  streakDays,
  minutes,
  goalMinutes,
  className = "",
}: {
  streakDays: number;
  /** Minutes practised today. */
  minutes: number;
  /** Today's goal in minutes. */
  goalMinutes: number;
  className?: string;
}) {
  const goalMet = goalMinutes > 0 && minutes >= goalMinutes;
  const percent = goalMinutes > 0 ? Math.min(100, Math.round((minutes / goalMinutes) * 100)) : 0;
  const name =
    `${streakDays} day streak. ${minutes} of ${goalMinutes} minutes today` +
    `${goalMet ? ", goal met" : ""}. Change your daily goal`;

  return (
    <Link
      href="/app/profile#daily-goal"
      aria-label={name}
      className={`surface flex min-h-14 items-center gap-4 rounded-[22px] px-4 py-2.5 shadow-soft-sm tabular-nums ${className}`}
    >
      <span className="flex shrink-0 items-center gap-1.5">
        <span
          className={`grid size-9 place-items-center rounded-full ${
            streakDays > 0 ? "bg-lav text-brand" : "bg-card-2 text-muted"
          }`}
        >
          <Icon name="flame" className="size-5" strokeWidth={2} />
        </span>
        <span className="flex flex-col leading-none">
          <b className="text-lg leading-none font-extrabold">{streakDays}</b>
          <span className="text-[11px] font-semibold text-muted">day streak</span>
        </span>
      </span>

      <span className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="flex items-center justify-between gap-2 text-xs font-semibold text-muted">
          <span>Today</span>
          <span className="flex items-center gap-1 font-extrabold text-ink">
            {goalMet && <Icon name="check" className="size-3.5" strokeWidth={2.8} />}
            {minutes} / {goalMinutes} min
          </span>
        </span>
        <span className="h-2 overflow-hidden rounded-full bg-ink/10">
          <span
            data-progress
            className={`block h-full rounded-full ${goalMet ? "bg-chart-good" : "bg-brand"}`}
            style={{ width: `${percent}%` }}
          />
        </span>
      </span>

      <Icon name="chevronRight" className="size-4 text-muted" strokeWidth={2.2} />
    </Link>
  );
}
