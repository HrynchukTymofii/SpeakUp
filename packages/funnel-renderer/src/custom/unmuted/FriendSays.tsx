import { Inline } from "../../core/Inline";
import type { CustomBlockProps } from "../index";
import { COPY, VOICE_NOW, fill } from "./content";
import s from "./custom.module.css";

/**
 * "If I had to describe how you sound, I'd say… quiet and fast" (v1 screen 15): a friend's
 * speech bubble that fills in with the words picked under `answer` as the visitor picks them.
 */
export function FriendSays({ answers, props }: CustomBlockProps<"friend_says">) {
  const raw = Object.hasOwn(answers, props.answer) ? answers[props.answer] : undefined;
  const picked = Array.isArray(raw) ? raw : raw === undefined ? [] : [String(raw)];
  const words = picked
    .map((v) => (VOICE_NOW.find((o) => o.v === v)?.t ?? v).toLowerCase())
    .join(" and ");
  // The copy's markup is parsed first and the words filled in after, so a pick stays plain text.
  const text = COPY.friend.says;
  return (
    <div className={s.friend}>
      <span className={s.friendPic}>
        <img src={COPY.friend.photo} alt={COPY.friend.alt} width={104} height={130} />
      </span>
      <p className={s.friendSays} aria-live="polite">
        <Inline
          text={text}
          links={false}
          fill={(t) => fill(t, { words: words || COPY.friend.empty })}
        />
      </p>
    </div>
  );
}
