import type { ComponentType } from "react";
import { SCREENS } from "@/funnel/quiz/content/quiz";
import type { ScreenId } from "@/funnel/quiz/lib/quiz/types";
import { Age } from "./Age";
import { Chips } from "./Chips";
import { DatePick } from "./DatePick";
import { Email } from "./Email";
import { Goals } from "./Goals";
import { Group } from "./Group";
import { I10Days } from "./I10Days";
import { I1Start } from "./I1Start";
import { I2Verdict } from "./I2Verdict";
import { I3SameMind } from "./I3SameMind";
import { I4Reframe } from "./I4Reframe";
import { I5Room } from "./I5Room";
import { I6OwnVoice } from "./I6OwnVoice";
import { I7Mirror } from "./I7Mirror";
import { I8Body } from "./I8Body";
import { I9Moments } from "./I9Moments";
import { Language } from "./Language";
import { Loader } from "./Loader";
import { Multi } from "./Multi";
import { Opener } from "./Opener";
import { Plan } from "./Plan";
import { Result } from "./Result";
import type { ScreenProps } from "./shared/Frame";
import { Single } from "./Single";
import { Statement } from "./Statement";
import { Time } from "./Time";
import { Tips } from "./Tips";

/** Screens with their own component. Every other question renders from its type (content/quiz.ts SCREENS). */
const BY_ID: Partial<Record<ScreenId, ComponentType<ScreenProps>>> = {
  Q1: Opener,
  Q2: Age,
  Q6a: Language,
  Q7: Group,
  Q20a: DatePick,
  Q22: Time,
  I1: I1Start,
  I2: I2Verdict,
  I3: I3SameMind,
  I4: I4Reframe,
  I5: I5Room,
  I6: I6OwnVoice,
  I7: I7Mirror,
  I8: I8Body,
  I9: I9Moments,
  I10: I10Days,
  LOAD: Loader,
  EMAIL: Email,
  CONSENT: Tips,
  RESULT: Result,
  PLAN: Plan,
  I11: Goals,
};

const BY_TYPE: Partial<Record<string, ComponentType<ScreenProps>>> = {
  statement: Statement,
  multi: Multi,
  chips: Chips,
};

export function screenFor(id: ScreenId): ComponentType<ScreenProps> {
  return BY_ID[id] ?? BY_TYPE[SCREENS[id].type] ?? Single;
}
