import { describe, expect, it } from "vitest";
import {
  ELSE_EXIT,
  exitTaken,
  FUNNEL_TEMPLATE_IDS,
  FUNNEL_TEMPLATES,
  FunnelNodeSchema,
  isLoader,
  isMultiChoice,
  isSingleChoice,
  nodeContent,
  nodeExits,
  skippedExit,
  UNION_EXIT,
  variantContent,
  type FunnelNodeDef,
} from "./funnel-templates.js";

const ok = (id: keyof typeof FUNNEL_TEMPLATES, content: unknown) =>
  FUNNEL_TEMPLATES[id].contentSchema.safeParse(content).success;

/** The issue messages of a content that should fail. */
const contentIssues = (id: keyof typeof FUNNEL_TEMPLATES, content: unknown) => {
  const parsed = FUNNEL_TEMPLATES[id].contentSchema.safeParse(content);
  return parsed.success ? [] : parsed.error.issues.map((issue) => issue.message);
};

const option = (value: string, label = value) => ({ id: value, value, label });
const question = (key: string) => ({ key });

const single = {
  heading: "Pick one",
  question: question("pain"),
  options: [option("investors"), option("interviews")],
};
const multi = {
  heading: "Pick any",
  question: question("kinds"),
  options: [option("calls"), option("groups"), option("one-on-one")],
};

const node = (input: unknown): FunnelNodeDef => FunnelNodeSchema.parse(input);

describe("template content schemas", () => {
  it("has a template for every screen, content and system alike", () => {
    expect([...FUNNEL_TEMPLATE_IDS].sort()).toEqual(
      [
        "auth_gate",
        "email_gate",
        "loader_ring",
        "loader_with_questions",
        "mic_permission",
        "multi_choice",
        "multi_choice_bottom",
        "paywall",
        "plan_ready",
        "plan_summary",
        "profile",
        "quiz_screen",
        "reflection",
        "recording",
        "results",
        "single_choice",
        "single_choice_bottom",
        "slider",
        "statement",
        "video",
      ].sort(),
    );
  });

  it("quiz screen: names one screen of the Unmuted quiz, nothing else", () => {
    expect(ok("quiz_screen", { screen: "Q1" })).toBe(true);
    expect(ok("quiz_screen", { screen: "I11" })).toBe(true);
    expect(ok("quiz_screen", { screen: "PAYWALL" })).toBe(false);
    expect(ok("quiz_screen", { screen: "Q1", heading: "Hi" })).toBe(false);
  });

  it("single choice: static options with unique ids, or a provider that can't route", () => {
    expect(ok("single_choice", single)).toBe(true);
    expect(ok("single_choice", { ...single, mascot: "happy", subtitle: "Just one." })).toBe(true);
    expect(ok("single_choice", { ...single, options: { provider: "focusFromTopIssues" } })).toBe(
      true,
    );
    expect(
      contentIssues("single_choice", { ...single, options: [option("a"), option("a", "Again")] }),
    ).toContain("Duplicate option id");
    expect(
      contentIssues("single_choice", {
        ...single,
        options: { provider: "focusFromTopIssues" },
        routeByAnswer: true,
      }),
    ).toContain("Options from a provider can't route by answer");
  });

  it("only takes approved pieces: no free-form styling, a known mood, a site image", () => {
    expect(ok("single_choice", { ...single, className: "text-red-500" })).toBe(false);
    expect(ok("single_choice", { ...single, mascot: "angry" })).toBe(false);
    const image = (src: string) => ({ ...single, image: { src, alt: "A stage" } });
    expect(ok("single_choice", image("/funnel/stage.webp"))).toBe(true);
    expect(ok("single_choice", image("https://example.com/stage.png"))).toBe(false);
    expect(ok("single_choice", image("//example.com/stage.png"))).toBe(false);
    expect(ok("single_choice", image("/funnel/../secret.png"))).toBe(false);
    expect(ok("single_choice", image("/funnel/stage.html"))).toBe(false);
  });

  it("multi choice: route rules name its own options and distinct exits", () => {
    expect(ok("multi_choice", multi)).toBe(true);
    const route = (rules: unknown) => ({ ...multi, route: { rules } });
    expect(ok("multi_choice", route([{ exit: "team", when: ["groups", "calls"] }]))).toBe(true);
    expect(contentIssues("multi_choice", route([{ exit: "team", when: ["fax"] }]))).toContain(
      '"fax" is not an option of this screen',
    );
    expect(
      contentIssues(
        "multi_choice",
        route([
          { exit: "team", when: ["groups"] },
          { exit: "team", when: ["calls"] },
        ]),
      ),
    ).toContain('Exit "team" is used by another rule');
    expect(contentIssues("multi_choice", route([{ exit: "else", when: ["calls"] }]))).toContain(
      '"else" is the exit for no matching rule',
    );
    // Options from a provider are single choice only.
    expect(ok("multi_choice", { ...multi, options: { provider: "focusFromTopIssues" } })).toBe(
      false,
    );
  });

  it("slider, video and loader keep their own settings", () => {
    const slider = { heading: "Rate", lowLabel: "Low", highLabel: "High", question: question("r") };
    expect(ok("slider", slider)).toBe(true);
    expect(ok("slider", { ...slider, lowLabel: undefined })).toBe(false);

    const video = { heading: "Watch", takeaways: ["One"], unlockAfterSec: 10 };
    expect(ok("video", video)).toBe(true);
    expect(ok("video", { ...video, unlockAfterSec: 601 })).toBe(false);

    const loader = { heading: "Building", checklist: [], durationMs: 1000, questions: [] };
    expect(ok("loader_with_questions", loader)).toBe(true);
    const ask = { atPct: 50, question: question("q"), heading: "Yes?" };
    expect(ok("loader_with_questions", { ...loader, questions: Array(6).fill(ask) })).toBe(false);
  });

  it("statement: a personalizer, or its own heading and body", () => {
    expect(ok("statement", { personalizer: "goalReflection", mascot: "happy" })).toBe(true);
    expect(ok("statement", { heading: "Hi", body: "There" })).toBe(true);
    expect(contentIssues("statement", { heading: "Hi" })).toContain(
      "A statement needs a heading and body, or a personalizer",
    );
    expect(ok("statement", {})).toBe(false);
  });

  it("system templates expose only their safe copy slots", () => {
    expect(ok("mic_permission", {})).toBe(true);
    expect(ok("mic_permission", { heading: "Mic", buttonLabel: "Allow" })).toBe(true);
    expect(ok("plan_summary", { buttonLabel: "Start" })).toBe(true);
    for (const id of ["recording", "auth_gate", "results"] as const) {
      expect(ok(id, {})).toBe(true);
      expect(ok(id, { heading: "Changed" })).toBe(false);
    }
    // The paywall has copy of its own now (Unmuted v1), but nothing outside its slots.
    expect(ok("paywall", { heading: "Changed" })).toBe(true);
    expect(ok("paywall", { price: "$1" })).toBe(false);
  });
});

describe("exits", () => {
  it("a single choice has one exit per option when it routes, else next", () => {
    expect(nodeExits(node({ template: "single_choice", content: single }))).toEqual(["next"]);
    expect(
      nodeExits(node({ template: "single_choice", content: { ...single, routeByAnswer: true } })),
    ).toEqual(["investors", "interviews"]);
  });

  it("a multi choice has next, or one exit per rule plus else", () => {
    expect(nodeExits(node({ template: "multi_choice", content: multi }))).toEqual(["next"]);
    const routed = node({
      template: "multi_choice",
      content: { ...multi, route: { rules: [{ exit: "team", when: ["groups"] }] } },
    });
    expect(nodeExits(routed)).toEqual(["team", ELSE_EXIT]);
  });

  it("the paywall has none; every other screen has next", () => {
    expect(nodeExits(node({ template: "paywall", content: {} }))).toEqual([]);
    for (const template of ["recording", "mic_permission", "auth_gate", "results"]) {
      expect(nodeExits(node({ template, content: {} }))).toEqual(["next"]);
    }
  });
});

describe("multiple choice routing", () => {
  const routed = node({
    template: "multi_choice",
    content: {
      ...multi,
      route: {
        rules: [
          { exit: "team", when: ["groups", "one-on-one"] },
          { exit: "phone", when: ["calls"] },
        ],
      },
    },
  });

  it("takes the first rule that names one of the picks", () => {
    expect(exitTaken(routed, { kinds: ["calls"] })).toBe("phone");
    expect(exitTaken(routed, { kinds: ["calls", "one-on-one"] })).toBe("team");
  });

  it("takes else when no rule matches, and no exit before an answer", () => {
    const other = node({
      template: "multi_choice",
      content: { ...multi, route: { rules: [{ exit: "team", when: ["groups"] }] } },
    });
    expect(exitTaken(other, { kinds: ["calls"] })).toBe(ELSE_EXIT);
    expect(exitTaken(other, {})).toBeUndefined();
    // A skipped screen (showIf false) leaves by else: no pick matched anything.
    expect(skippedExit(other)).toBe(ELSE_EXIT);
  });

  it("pick, then Continue always leaves by next", () => {
    const plain = node({ template: "multi_choice", content: multi });
    expect(exitTaken(plain, { kinds: ["calls"] })).toBe("next");
  });

  it("a routing single choice leaves by the picked option's id", () => {
    const pick = node({
      template: "single_choice",
      content: {
        ...single,
        routeByAnswer: true,
        options: [{ id: "vc", value: "investors", label: "Investors" }, option("interviews")],
      },
    });
    expect(exitTaken(pick, { pain: "investors" })).toBe("vc");
    expect(exitTaken(pick, { pain: "golf" })).toBeUndefined();
  });
});

describe("content variants", () => {
  const statement = node({
    template: "statement",
    content: { heading: "Practice helps", body: "A little each day.", mascot: "happy" },
    variants: [
      {
        id: "pitchers",
        when: { answer: "goal", op: "equals", value: "pitching" },
        content: { heading: "Pitches are rehearsed", mascot: "thinking" },
      },
      {
        id: "everyone-else",
        when: { answer: "goal", op: "answered" },
        content: { body: "Every day." },
      },
    ],
  });
  const goal = (value: string | undefined) => (rule: unknown) =>
    JSON.stringify(rule).includes('"equals"') ? value === "pitching" : value !== undefined;

  it("merges the first matching variant over the base content", () => {
    expect(nodeContent(statement, goal("pitching"))).toEqual({
      content: { heading: "Pitches are rehearsed", body: "A little each day.", mascot: "thinking" },
      variantId: "pitchers",
    });
    expect(nodeContent(statement, goal("meetings"))).toEqual({
      content: { heading: "Practice helps", body: "Every day.", mascot: "happy" },
      variantId: "everyone-else",
    });
  });

  it("shows the base content when no variant matches", () => {
    expect(nodeContent(statement, goal(undefined))).toEqual({
      content: { heading: "Practice helps", body: "A little each day.", mascot: "happy" },
      variantId: undefined,
    });
  });

  it("may change text, mascot and image only, never options, questions or routing", () => {
    const withVariant = (template: string, content: object, change: object) =>
      FunnelNodeSchema.safeParse({
        template,
        content,
        variants: [{ id: "v", when: { answer: "goal", op: "answered" }, content: change }],
      }).success;
    expect(withVariant("single_choice", single, { heading: "Other", mascot: "idle" })).toBe(true);
    expect(withVariant("single_choice", single, { options: [option("x")] })).toBe(false);
    expect(withVariant("single_choice", single, { question: question("other") })).toBe(false);
    expect(withVariant("single_choice", single, { routeByAnswer: true })).toBe(false);
    expect(withVariant("multi_choice", multi, { route: { rules: [] } })).toBe(false);
    expect(withVariant("statement", { heading: "a", body: "b" }, { personalizer: "x" })).toBe(
      false,
    );
    // A variant that changes nothing is a mistake, and system screens have little to change.
    expect(withVariant("single_choice", single, {})).toBe(false);
    expect(withVariant("recording", {}, { heading: "Hi" })).toBe(false);
  });
});

describe("editor layout", () => {
  const statement = { template: "statement", content: { heading: "Hi", body: "There" } };

  it("keeps where the editor draws a screen and the group it's collapsed into", () => {
    const node = FunnelNodeSchema.parse({
      ...statement,
      position: { x: 10, y: -20 },
      group: "pricing-branch",
    });
    expect(node.position).toEqual({ x: 10, y: -20 });
    expect(node.group).toBe("pricing-branch");
    expect(FunnelNodeSchema.parse(statement).group).toBeUndefined();
  });

  it("only takes a short id for a group", () => {
    const parses = (group: unknown) => FunnelNodeSchema.safeParse({ ...statement, group }).success;
    expect(parses("group-2")).toBe(true);
    expect(parses("")).toBe(false);
    expect(parses("Group")).toBe(false);
    expect(parses("a:b")).toBe(false);
    expect(parses("x".repeat(65))).toBe(false);
    expect(parses(3)).toBe(false);
  });
});

describe("screen name", () => {
  const statement = { template: "statement", content: { heading: "Hi", body: "There" } };
  const parse = (name: unknown) => FunnelNodeSchema.safeParse({ ...statement, name });

  it("is optional and kept as typed: it names the screen in the library", () => {
    expect(FunnelNodeSchema.parse(statement).name).toBeUndefined();
    // Typed one key at a time: the space before the next word stays.
    expect(parse("Goal ").data?.name).toBe("Goal ");
  });

  it("is short, visible text", () => {
    expect(parse("x".repeat(80)).success).toBe(true);
    expect(parse("x".repeat(81)).success).toBe(false);
    expect(parse("   ").success).toBe(false);
    expect(parse(3).success).toBe(false);
  });

  it("isn't taken on a union, which isn't a screen", () => {
    const union = {
      template: "union",
      content: {
        allOf: [
          { node: "a", option: "x" },
          { node: "b", option: "y" },
        ],
      },
    };
    expect(FunnelNodeSchema.safeParse(union).success).toBe(true);
    expect(FunnelNodeSchema.safeParse({ ...union, name: "Both" }).success).toBe(false);
  });
});

describe("variations", () => {
  const statement = { template: "statement", content: { heading: "Hi", body: "There" } };
  const parses = (variants: unknown) =>
    FunnelNodeSchema.safeParse({ ...statement, variants }).success;

  it("are picked by wires and unions, so a rule is optional; the default may change nothing", () => {
    expect(
      parses([
        { id: "warm", content: { heading: "Warm" } },
        { id: "base", default: true, content: {} },
      ]),
    ).toBe(true);
    // Only a default may be empty: any other variation exists to change something.
    expect(parses([{ id: "warm", content: {} }])).toBe(false);
    // The default is what's left when nothing else picks, so it has no rule of its own.
    expect(
      parses([
        { id: "base", default: true, when: { answer: "goal", op: "answered" }, content: {} },
      ]),
    ).toBe(false);
    expect(parses([{ id: "base", default: false, content: { heading: "x" } }])).toBe(false);
  });

  it("show the base content with the variation's slots merged in", () => {
    const node = FunnelNodeSchema.parse({
      ...statement,
      variants: [
        { id: "warm", content: { heading: "Warm" } },
        { id: "base", default: true, content: {} },
      ],
    });
    expect(variantContent(node, "warm")).toEqual({ heading: "Warm", body: "There" });
    expect(variantContent(node, "base")).toEqual({ heading: "Hi", body: "There" });
    expect(variantContent(node, undefined)).toEqual({ heading: "Hi", body: "There" });
    expect(variantContent(node, "gone")).toEqual({ heading: "Hi", body: "There" });
  });
});

describe("union node", () => {
  const input = (node: string, option: string) => ({ node, option });
  const union = (allOf: unknown, extra: object = {}) =>
    FunnelNodeSchema.safeParse({ template: "union", content: { allOf }, ...extra });

  it("takes 2 to 6 different options from earlier screens", () => {
    expect(union([input("goal", "pitch"), input("trips", "ums")]).success).toBe(true);
    expect(union([input("goal", "pitch")]).success).toBe(false);
    expect(
      union(["a", "b", "c", "d", "e", "f", "g"].map((option) => input("goal", option))).success,
    ).toBe(false);
    expect(union([input("goal", "pitch"), input("goal", "pitch")]).success).toBe(false);
    expect(union([input("Goal", "pitch"), input("trips", "ums")]).success).toBe(false);
  });

  it("is drawn where the editor puts it, but has no copy, variations or showIf", () => {
    const allOf = [input("goal", "pitch"), input("trips", "ums")];
    expect(union(allOf, { position: { x: 1, y: 2 }, group: "g" }).success).toBe(true);
    expect(union(allOf, { showIf: { answer: "goal", op: "answered" } }).success).toBe(false);
    expect(union(allOf, { variants: [{ id: "v", default: true, content: {} }] }).success).toBe(
      false,
    );
  });

  it("has one exit, which the runtime passes straight through", () => {
    const node = FunnelNodeSchema.parse({
      template: "union",
      content: { allOf: [input("goal", "pitch"), input("trips", "ums")] },
    });
    expect(nodeExits(node)).toEqual([UNION_EXIT]);
    expect(exitTaken(node, {})).toBe(UNION_EXIT);
    expect(skippedExit(node)).toBe(UNION_EXIT);
  });
});

describe("uploaded media slots (issue #72)", () => {
  const ASSET = "cimage000000000000000001";
  const VIDEO = "cvideo000000000000000001";
  const statement = { heading: "You're not alone", body: "Most people feel it." };

  it("an image is a site path (as before) or an uploaded asset, never both or neither", () => {
    expect(ok("statement", { ...statement, image: { src: "/funnel/x.png", alt: "" } })).toBe(true);
    expect(ok("single_choice", { ...single, image: { asset: ASSET, alt: "A stage" } })).toBe(true);
    expect(contentIssues("statement", { ...statement, image: { alt: "" } })).toContain(
      "Pick an image",
    );
    expect(ok("statement", { ...statement, image: { src: "/a.png", asset: ASSET, alt: "" } })).toBe(
      false,
    );
    expect(ok("statement", { ...statement, image: { asset: "../x", alt: "" } })).toBe(false);
  });

  it("a statement may show an uploaded video with an optional poster image", () => {
    expect(
      ok("statement", { ...statement, video: { asset: VIDEO, alt: "A speaker on stage" } }),
    ).toBe(true);
    expect(ok("statement", { ...statement, video: { asset: VIDEO, poster: ASSET, alt: "" } })).toBe(
      true,
    );
    expect(ok("statement", { ...statement, video: { src: "/v.mp4", alt: "" } })).toBe(false);
    expect(ok("statement", { ...statement, video: { asset: VIDEO, alt: "{{answer:goal}}" } })).toBe(
      false,
    );
    // Question screens keep their options above the fold: no video there.
    expect(ok("single_choice", { ...single, video: { asset: VIDEO, alt: "" } })).toBe(false);
  });

  it("a variation of a statement may change its video", () => {
    const parsed = FunnelNodeSchema.safeParse({
      template: "statement",
      content: statement,
      variants: [
        { id: "base", default: true, content: {} },
        {
          id: "b",
          when: { answer: "goal", op: "answered" },
          content: { video: { asset: VIDEO, alt: "" } },
        },
      ],
    });
    expect(parsed.success).toBe(true);
  });
});

describe("Unmuted v1 question looks", () => {
  const photo = { src: "/funnel/man.png", alt: "A man" };

  it("single choice: photo cards in a grid, hints, a quote card and a date option", () => {
    expect(
      ok("single_choice", {
        heading: "Is this you?",
        quote: "I sound smarter when I write than when I talk.",
        layout: "grid",
        question: question("gender"),
        options: [
          { ...option("man", "Man"), image: photo },
          { ...option("5", "5 min"), hint: "Easy" },
          { ...option("date", "Pick a date"), pickDate: true },
        ],
      }),
    ).toBe(true);
  });

  it("multi choice: chips with a limit no bigger than the options", () => {
    const chips = {
      heading: "How would a friend describe your voice?",
      layout: "chips",
      max: 2,
      question: question("voice-now"),
      options: [option("quiet"), option("fast"), option("flat")],
    };
    expect(ok("multi_choice", chips)).toBe(true);
    expect(contentIssues("multi_choice", { ...chips, max: 4 })).toContain(
      "Can't be more than the 3 options",
    );
  });

  it("only one option opens the date picker", () => {
    expect(
      contentIssues("single_choice", {
        heading: "When is it?",
        question: question("moment-date"),
        options: [
          { ...option("a"), pickDate: true },
          { ...option("b"), pickDate: true },
        ],
      }),
    ).toContain("Only one option opens the date picker");
  });
});

describe("reflection", () => {
  it("takes a tone, built-in art and the copy", () => {
    expect(
      ok("reflection", {
        tone: "blue",
        art: "people",
        heading: "412,000 people aged {{q:age|your age}} already train their voice.",
        body: "Most see a difference in 2 weeks.",
      }),
    ).toBe(true);
  });

  it("changing lines stand in for the heading", () => {
    expect(
      ok("reflection", { lines: ["Louder wins the moment.", "Calm and clear wins the room."] }),
    ).toBe(true);
    expect(contentIssues("reflection", { body: "No heading" })).toContain(
      "A reflection needs a heading or changing lines",
    );
  });

  it("a count-up multiplies a numbered answer, shown as {{count}}", () => {
    expect(
      ok("reflection", {
        tone: "navy",
        heading: "{{count}} times a year your best ideas stay in your head.",
        counter: { answer: "quiet", values: { "1-3": 2, "4-10": 7 }, times: 12 },
      }),
    ).toBe(true);
    expect(contentIssues("reflection", { heading: "{{count}} times" })).toContain(
      "{{count}} needs a counter",
    );
  });

  it("a calendar counts the days to the moment, shown as {{days}}", () => {
    expect(
      ok("reflection", {
        heading: "{{days}} days. That's enough time.",
        calendar: { answer: "moment-date", days: { week: 7, "two-weeks": 14 }, fallbackDays: 28 },
      }),
    ).toBe(true);
  });

  it("compares two cards", () => {
    expect(
      ok("reflection", {
        heading: "You've never really heard your own voice.",
        compare: [
          { title: "What you hear", body: "Deeper, fuller" },
          { title: "What they hear", body: "The real you" },
        ],
      }),
    ).toBe(true);
  });
});

describe("Unmuted v1 phase 3 screens", () => {
  it("a skippable microphone screen gets a skip exit", () => {
    const node = {
      template: "mic_permission",
      content: { skipLabel: "Skip for now" },
    } as FunnelNodeDef;
    expect(nodeExits(node)).toEqual(["next", "skip"]);
    expect(nodeExits({ template: "mic_permission", content: {} } as FunnelNodeDef)).toEqual([
      "next",
    ]);
    // The choice is saved as the voice-check answer, which picks the exit.
    expect(exitTaken(node, { "voice-check": "skipped" })).toBe("skip");
    expect(exitTaken(node, { "voice-check": "taken" })).toBe("next");
    expect(exitTaken(node, {})).toBeUndefined();
  });

  it("loader questions may have their own options, plus reviews and a research card", () => {
    expect(
      ok("loader_with_questions", {
        heading: "Building your plan…",
        checklist: ["Checking your speaking habits"],
        durationMs: 9000,
        fact: "People who practise out loud improve faster.",
        reviews: [{ quote: "I finally stopped rushing.", author: "Anna, 31" }],
        questions: [
          {
            atPct: 40,
            heading: "Do you replay talks in your head afterwards?",
            question: question("replay"),
            options: [
              { value: "often", label: "Often" },
              { value: "sometimes", label: "Sometimes" },
              { value: "rarely", label: "Rarely" },
            ],
          },
        ],
      }),
    ).toBe(true);
  });

  const archetypes = [
    {
      id: "rusher",
      name: "The Rusher",
      tagline: "You have lots to say, but you say it fast.",
      habits: ["A fast voice", "'Um' and 'like'"],
      signs: [{ answer: "voice-now", values: ["fast", "nervous"] }],
    },
    {
      id: "quiet-expert",
      name: "The Quiet Expert",
      tagline: "You know your stuff, but people don't hear it.",
      habits: ["A quiet voice", "Giving up the floor"],
      signs: [{ answer: "talked-over", values: ["stop"] }],
    },
  ];

  it("a profile picks among archetypes by their signs", () => {
    expect(
      ok("profile", {
        heading: "You're {{q:archetype}}.",
        question: question("archetype"),
        archetypes,
      }),
    ).toBe(true);
    expect(
      contentIssues("profile", {
        question: question("archetype"),
        archetypes: [archetypes[0], { ...archetypes[1], id: "rusher" }],
      }),
    ).toContain("Duplicate archetype id");
  });

  it("plan ready: now and goal answers, plan steps, a date", () => {
    expect(
      ok("plan_ready", {
        heading: "{{q:main-goal|Speaking}}-ready by {{date}}",
        now: "voice-now",
        goal: "voice-goal",
        calendar: { answer: "moment-date", days: { week: 7 }, fallbackDays: 28 },
        steps: [{ title: "Slowing down and pausing", days: "Days 1–3" }],
        proof: "4.7 rating · people with the same goal",
      }),
    ).toBe(true);
  });

  it("an email gate takes copy and an optional opt-in", () => {
    expect(
      ok("email_gate", {
        heading: "Your plan is ready. Where should we send it?",
        optInLabel: "Send me 1 short speaking tip a week",
      }),
    ).toBe(true);
    expect(ok("email_gate", {})).toBe(true);
  });
});

describe("paywall v2", () => {
  it("takes the Unmuted sections, all optional", () => {
    expect(ok("paywall", {})).toBe(true);
    expect(
      ok("paywall", {
        heading: "Your plan is ready",
        timer: { minutes: 10 },
        recap: [
          { label: "Moment", value: "{{q:big-moment|Everyday talks}}" },
          { label: "Profile", value: "{{q:archetype}}" },
        ],
        chart: { now: "voice-now", goal: "voice-goal" },
        rating: "4.7 rating · 12,000 people",
        reviews: [{ quote: "I stopped rushing.", author: "Anna, 31" }],
        inside: ["Day 5 · 3 drills · 5 min"],
        science: "Harvard study: …",
        guarantee: "30-day money-back guarantee",
        faq: [{ question: "How do I cancel?", answer: "From Billing, any time." }],
        freeExit: false,
      }),
    ).toBe(true);
    expect(ok("paywall", { timer: { minutes: 0 } })).toBe(false);
  });
});

describe("options at the bottom (single_choice_bottom, multi_choice_bottom)", () => {
  const route = {
    rules: [{ exit: "phone", when: ["calls"] }],
  };
  it.each([
    ["single_choice", "single_choice_bottom", { ...single, routeByAnswer: true }],
    ["multi_choice", "multi_choice_bottom", { ...multi, route }],
  ] as const)("%s and %s take the same content and route the same way", (top, bottom, content) => {
    const a = node({ template: top, content });
    const b = node({ template: bottom, content });
    expect(nodeExits(b)).toEqual(nodeExits(a));
    expect(skippedExit(b)).toEqual(skippedExit(a));
    const answers: Record<string, string | string[]> =
      top === "single_choice" ? { pain: "interviews" } : { kinds: ["calls"] };
    expect(exitTaken(b, answers)).toEqual(exitTaken(a, answers));
    expect(exitTaken(b, answers)).not.toBe(undefined);
  });

  it("are told apart from other screens only by layout", () => {
    expect(isSingleChoice(node({ template: "single_choice_bottom", content: single }))).toBe(true);
    expect(isSingleChoice(node({ template: "single_choice", content: single }))).toBe(true);
    expect(isMultiChoice(node({ template: "multi_choice_bottom", content: multi }))).toBe(true);
    expect(isMultiChoice(node({ template: "single_choice_bottom", content: single }))).toBe(false);
    expect(isSingleChoice(undefined)).toBe(false);
  });
});

describe("loader_ring", () => {
  const loader = {
    heading: "Building your plan",
    checklist: ["Checking your habits"],
    durationMs: 6000,
    questions: [{ atPct: 30, heading: "Replay talks?", question: question("replay") }],
  };
  it("takes the classic loader's content and exits, and counts as a loader", () => {
    const ring = node({ template: "loader_ring", content: loader });
    const classic = node({ template: "loader_with_questions", content: loader });
    expect(nodeExits(ring)).toEqual(nodeExits(classic));
    expect(isLoader(ring)).toBe(true);
    expect(isLoader(classic)).toBe(true);
    expect(isLoader(node({ template: "single_choice", content: single }))).toBe(false);
  });
});
