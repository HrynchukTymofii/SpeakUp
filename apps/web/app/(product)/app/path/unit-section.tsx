import type { PathUnitView } from "@speakup/shared";
import { Icon } from "@/components/icons";
import { UNIT_ILLUSTRATION } from "@/components/illustrations/units";
import { PathNode } from "./path-node";

/**
 * Where each of a unit's six nodes sits, in px from the centre line: a wave out to one side and
 * back, ending on the centre for the big exercise. 80 px is the most a 96 px node with the mascot
 * beside it can lean on a 320 px screen without touching the edge.
 */
const OFFSETS = [-48, 32, 80, 32, -48, 0];

/** Odd units lean right, even units lean left, so the path winds down the whole screen. */
function offsetFor(unitNumber: number, index: number): number {
  const offset = OFFSETS[index % OFFSETS.length] ?? 0;
  return unitNumber % 2 === 1 ? offset : -offset;
}

/**
 * One unit of the Path: a header card (the unit's picture, "Unit n", its name and how much of it
 * is done), then its lessons and big exercise as a winding column of nodes.
 */
export function UnitSection({ unit }: { unit: PathUnitView }) {
  const Illustration = UNIT_ILLUSTRATION[unit.number];
  const headingId = `path-unit-${unit.number}`;
  const percent = unit.total > 0 ? Math.round((unit.doneCount / unit.total) * 100) : 0;

  return (
    <section aria-labelledby={headingId} className="flex flex-col">
      <header
        className={`flex items-center gap-4 rounded-[28px] p-4 shadow-soft ${
          unit.open && !unit.passed ? "surface-glow" : "surface"
        }`}
      >
        {Illustration && (
          <span className="grid size-[84px] shrink-0 place-items-center rounded-[22px] bg-lav">
            <Illustration size={76} className={unit.open ? "" : "opacity-60 grayscale"} />
          </span>
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <h2 id={headingId} aria-label={unit.title} className="flex flex-col gap-0.5">
            <span className="flex items-center justify-between gap-2">
              <span className="eyebrow">Unit {unit.number}</span>
              {unit.passed && (
                <span className="pill bg-sage text-on-pastel">
                  <Icon name="check" className="size-3.5" strokeWidth={2.6} />
                  Complete
                </span>
              )}
            </span>
            <span className="text-xl leading-tight font-bold tracking-[-0.02em] text-balance">
              {unit.name}
            </span>
          </h2>

          {unit.open ? (
            <div className="flex items-center gap-2.5">
              <span aria-hidden className="h-2 flex-1 overflow-hidden rounded-full bg-ink/10">
                <span
                  className={`block h-full rounded-full ${unit.passed ? "bg-chart-good" : "bg-brand"}`}
                  style={{ width: `${percent}%` }}
                />
              </span>
              <span className="text-xs font-bold text-muted tabular-nums">
                {unit.doneCount} of {unit.total}
              </span>
            </div>
          ) : (
            <p className="flex items-start gap-1.5 text-xs leading-snug font-semibold text-muted">
              <Icon name="lock" className="mt-px size-3.5" strokeWidth={2.2} />
              Pass the Unit {unit.number - 1} big exercise to open it.
            </p>
          )}
        </div>
      </header>

      <ol aria-label={`${unit.title} lessons`} className="flex flex-col items-center gap-6 py-8">
        {unit.nodes.map((node, index) => {
          const offset = offsetFor(unit.number, index);
          return (
            <li key={node.slug} style={{ transform: `translateX(${offset}px)` }}>
              {/* The mascot stands on the side the path has just left free. */}
              <PathNode node={node} mascotSide={offset > 0 ? "left" : "right"} />
            </li>
          );
        })}
      </ol>
    </section>
  );
}
