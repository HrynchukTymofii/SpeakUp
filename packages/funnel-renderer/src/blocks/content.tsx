import type {
  ButtonBlock,
  HeadingBlock,
  ImageBlock,
  SpacerBlock,
  TextBlock,
  ThemeSize,
  VideoBlock,
} from "@speakup/shared";
import { RADIUS_PX } from "../core/theme";
import { Inline } from "../core/Inline";
import s from "./blocks.module.css";
import { boxProps, colorVar, cx, useBlocks, useReducedMotion } from "./context";
import { LineIcon } from "./icons";

/** Headings, text, pictures, clips, buttons and spacers: the blocks that ask nothing. */

const marks = { bold: s.bold, accent: s.accent, link: s.link };

const ALIGN = { start: "start", center: "center", end: "end" } as const;

/** A heading's default size by level (v1: 26px question titles sit between xl and 2xl). */
const HEADING_SIZE: Record<1 | 2 | 3, ThemeSize> = { 1: "xl", 2: "lg", 3: "md" };
const WEIGHT = { regular: "400", medium: "500", bold: "var(--fb-weight-heading)" } as const;

/** The id a heading gets, so the screen's questions can name it (`aria-labelledby`). */
export const headingId = (nodeId: string, blockId: string) => `fb-${nodeId}-${blockId}`;

export function HeadingView({ block }: { block: HeadingBlock }) {
  const { fill, nodeId } = useBlocks();
  const level = block.level ?? 1;
  const Tag = `h${level}` as const satisfies "h1" | "h2" | "h3";
  return (
    <Tag
      id={headingId(nodeId, block.id)}
      className={s.heading}
      {...boxProps(block, {
        fontSize: `var(--fb-size-${block.size ?? HEADING_SIZE[level]})`,
        fontWeight: WEIGHT[block.weight ?? "bold"],
        color: block.color && colorVar(block.color),
        textAlign: block.align && ALIGN[block.align],
      })}
    >
      <Inline text={block.text} fill={fill} links={false} classNames={marks} />
    </Tag>
  );
}

export function TextView({ block }: { block: TextBlock }) {
  const { fill } = useBlocks();
  const style = block.style ?? "body";
  const Tag = style === "quote" ? "blockquote" : "p";
  return (
    <Tag
      className={cx(s.text, s[`text-${style}`], block.icon && s.withIcon)}
      {...boxProps(block, {
        color: block.color && colorVar(block.color),
        textAlign: block.align && ALIGN[block.align],
        justifyContent: block.icon && block.align ? ALIGN[block.align] : undefined,
      })}
    >
      {block.icon && <LineIcon name={block.icon} size={18} className={s.lineIcon} />}
      <span>
        <Inline text={block.text} fill={fill} classNames={marks} />
      </span>
    </Tag>
  );
}

/** An image's widest, by size step: a fixed scale, since a stored screen holds no lengths. */
export const IMAGE_MAX_WIDTH_PX: Record<ThemeSize, number> = {
  xs: 48,
  sm: 80,
  md: 120,
  lg: 180,
  xl: 240,
  "2xl": 320,
  "3xl": 430,
};

export function ImageView({ block }: { block: ImageBlock }) {
  const { assetUrl } = useBlocks();
  const { image } = block;
  const src = image.src ?? (image.asset ? assetUrl(image.asset) : undefined);
  const round = block.shape === "round";
  return (
    <div
      className={cx(s.media, block.maxWidth && s.mediaCentred)}
      {...boxProps(block, {
        maxWidth: block.maxWidth && `${IMAGE_MAX_WIDTH_PX[block.maxWidth]}px`,
      })}
    >
      <img
        src={src}
        alt={image.alt}
        decoding="async"
        className={cx(s.image, round && s.round)}
        style={{
          objectFit: block.fit ?? (round ? "cover" : "contain"),
          borderRadius: round ? undefined : block.radius && `${RADIUS_PX[block.radius]}px`,
        }}
      />
    </div>
  );
}

/**
 * A muted looping clip. With reduced motion it doesn't play by itself: the poster (or the first
 * frame) stays, and the visitor can still start it.
 */
export function VideoView({ block }: { block: VideoBlock }) {
  const { assetUrl } = useBlocks();
  const reduced = useReducedMotion();
  const src = block.src ?? (block.asset ? assetUrl(block.asset) : undefined);
  const poster =
    block.poster === undefined
      ? undefined
      : block.poster.startsWith("/")
        ? block.poster
        : assetUrl(block.poster);
  const decorative = block.alt === "";
  return (
    <div className={s.media} {...boxProps(block)}>
      <video
        className={s.video}
        src={src}
        poster={poster}
        muted
        loop
        playsInline
        autoPlay={!reduced}
        controls={reduced}
        preload="metadata"
        aria-label={decorative ? undefined : block.alt}
        aria-hidden={decorative ? true : undefined}
      />
    </div>
  );
}

export function SpacerView({ block }: { block: SpacerBlock }) {
  const { height } = block;
  return (
    <div
      aria-hidden="true"
      className={s.spacer}
      {...boxProps(
        block,
        height === "auto" ? { flexGrow: 1, minHeight: 0 } : { height: `${height}px`, flex: "none" },
      )}
    />
  );
}

export function ButtonView({ block }: { block: ButtonBlock }) {
  const { submit, leave, canSubmit } = useBlocks();
  const variant = block.variant ?? "primary";
  const className = cx(s.button, s[`button-${variant}`]);
  const trailing = block.icon === "arrow-right";
  const content = (
    <>
      {block.icon && !trailing && <LineIcon name={block.icon} size={20} />}
      <span>{block.label}</span>
      {trailing && <LineIcon name="arrow-right" size={20} />}
    </>
  );
  const { action } = block;
  if (action.type === "link") {
    return (
      <a href={action.href} className={className} {...boxProps(block)}>
        {content}
      </a>
    );
  }
  const next = action.type === "next";
  return (
    <button
      type="button"
      className={className}
      disabled={next && !canSubmit}
      onClick={() => (next ? submit() : leave(action.exit))}
      {...boxProps(block)}
    >
      {content}
    </button>
  );
}
