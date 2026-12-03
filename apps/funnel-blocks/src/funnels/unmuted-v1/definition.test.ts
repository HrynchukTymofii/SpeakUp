import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { BlockFunnelDefinitionSchema, isReadable } from "@speakup/funnel-renderer";
import { customBlocks, UNMUTED_KEYS } from "@speakup/funnel-renderer/custom";
import {
  FunnelThemeSchema,
  missingScreens,
  PublishableFunnelDefinitionSchema,
  StoredFunnelDraftSchema,
  blockScreenQuestions,
  isBlockScreen,
  walkBlocks,
  type FunnelBlock,
} from "@speakup/shared";
import { describe, expect, it } from "vitest";
import { systemScreens } from "@/system";
import { COMMIT_SLIDES, OWN_KEYS, SECTIONS, UNMUTED_V1, V1_SCREENS } from "./definition";
import { UNMUTED_THEME } from "./theme";

/** apps/funnel/src/funnels/v1/types.ts ScreenId, as of this port (that app isn't imported). */
const V1_SCREEN_IDS = [
  "hero",
  "age",
  "situation",
  "difficulties",
  "science",
  "personality",
  "personality_fit",
  "leaders",
  "leader_line",
  "q_write",
  "q_repeat",
  "q_fillers",
  "own_voice",
  "group",
  "talked_over",
  "quiet",
  "quiet_cost",
  "quiet_never",
  "native",
  "voice_now",
  "voice_perception",
  "voice_goal",
  "minutes",
  "predict",
  "loader",
  "email",
  "plan",
  "commit",
  "paywall",
];

const nodes = Object.entries(UNMUTED_V1.nodes);

function blocksOf(id: string): FunnelBlock[] {
  const node = UNMUTED_V1.nodes[id];
  const out: FunnelBlock[] = [];
  if (node && isBlockScreen(node)) walkBlocks(node.content.blocks, (block) => out.push(block));
  return out;
}

describe("Unmuted v1 as a block definition", () => {
  it("parses with BlockFunnelDefinitionSchema", () => {
    expect(BlockFunnelDefinitionSchema.safeParse(UNMUTED_V1).success).toBe(true);
  });

  it("is a valid stored draft, theme included, that passes the publish checks", () => {
    // As the admin API would store and publish it (a JSON round trip, like the database).
    const stored: unknown = JSON.parse(JSON.stringify(UNMUTED_V1));
    const draft = StoredFunnelDraftSchema.safeParse(stored);
    expect(draft.error?.issues).toBeUndefined();
    expect(draft.data).toEqual(UNMUTED_V1);
    expect(PublishableFunnelDefinitionSchema.safeParse(stored).error?.issues).toBeUndefined();
    // Its email screen (a block screen with an email input) is the sign-up every path reaches.
    expect(missingScreens(UNMUTED_V1)).toEqual([]);
  });

  it("has a node for every v1 screen, and no node that isn't one", () => {
    expect(Object.keys(V1_SCREENS).sort()).toEqual([...V1_SCREEN_IDS].sort());
    const drawn = Object.values(V1_SCREENS).flat();
    expect(new Set(drawn).size).toBe(drawn.length);
    expect(Object.keys(UNMUTED_V1.nodes).sort()).toEqual([...drawn].sort());
  });

  it("registers every custom block and system screen it uses", () => {
    for (const [id, node] of nodes) {
      if (!isBlockScreen(node)) {
        expect(Object.keys(systemScreens), id).toContain(node.template);
        continue;
      }
      for (const block of blocksOf(id)) {
        if (block.type === "custom")
          expect(Object.keys(customBlocks), id).toContain(block.component);
      }
    }
  });

  it("asks its questions under the renderer's UNMUTED_KEYS (and two keys of its own)", () => {
    const asked = new Set(
      nodes.flatMap(([id, node]) =>
        isBlockScreen(node) ? blockScreenQuestions(id, node).map((q) => q.question.key) : [],
      ),
    );
    const known = new Set<string>([...Object.values(UNMUTED_KEYS), ...Object.values(OWN_KEYS)]);
    for (const key of asked) expect(known, key).toContain(key);
    // Everything the blocks and system screens read is asked, but the big moment (v1 dropped it)
    // and the loader's questions (the loader asks those itself).
    const { bigMoment, momentDate, replay, warmup, practice, ...read } = UNMUTED_KEYS;
    void [bigMoment, momentDate, replay, warmup, practice];
    for (const key of Object.values(read)) expect(asked, key).toContain(key);
  });

  it("puts each screen in v1's chapter; email, plan and commit under the logo, outside them", () => {
    const chapter = (v1: string) => {
      const at = V1_SCREEN_IDS.indexOf(v1);
      if (["email", "plan", "commit"].includes(v1)) return undefined;
      if (at <= V1_SCREEN_IDS.indexOf("personality_fit")) return SECTIONS.profile;
      if (at <= V1_SCREEN_IDS.indexOf("leader_line")) return SECTIONS.plan;
      if (at <= V1_SCREEN_IDS.indexOf("quiet_never")) return SECTIONS.sound;
      if (at <= V1_SCREEN_IDS.indexOf("voice_perception")) return SECTIONS.heard;
      return SECTIONS.plan;
    };
    for (const [v1, ids] of Object.entries(V1_SCREENS)) {
      for (const id of ids) {
        const node = UNMUTED_V1.nodes[id];
        expect(node && "section" in node ? node.section : undefined, id).toBe(chapter(v1));
      }
    }
  });

  it("keeps v1's commit slides", () => {
    expect(COMMIT_SLIDES).toEqual([
      "By {{date}} **Pause** *when it matters.*",
      "By {{date}} **Say it once.** *Be understood.*",
      "**Let’s go!**",
    ]);
    expect(blocksOf("commit")[0]).toMatchObject({
      component: "commit_slides",
      props: { slides: COMMIT_SLIDES },
    });
  });

  it("uses the v1 look, readable by the theme's own contrast checks", () => {
    expect(FunnelThemeSchema.safeParse(UNMUTED_THEME).success).toBe(true);
    expect(UNMUTED_V1.theme).toEqual(UNMUTED_THEME);
    const c = UNMUTED_THEME.colors;
    expect(isReadable(c.mutedText, c.background)).toBe(true);
    expect(isReadable(c.darkMutedText, c.dark)).toBe(true);
  });
});

/* ---------- Every picture and clip it shows is served by this app ---------- */

const APP = resolve(__dirname, "../../..");
const PUBLIC = join(APP, "public");
const RENDERER_CUSTOM = resolve(APP, "../../packages/funnel-renderer/src/custom");

const ASSET = /\/(?:img|video)\/[A-Za-z0-9/_.-]+\.(?:webp|png|jpe?g|svg|mp4|webm)/g;
/** `obj("ribbon")` in the app's components: an object illustration. */
const OBJ = /\bobj\("([a-z0-9-]+)"\)/g;

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return files(path);
    return /\.(tsx?|css)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

function referenced(): Set<string> {
  const paths = new Set<string>(JSON.stringify(UNMUTED_V1).match(ASSET) ?? []);
  for (const file of [...files(join(APP, "src/system")), ...files(RENDERER_CUSTOM)]) {
    // Comments name example paths ("e.g. /video/paywall.mp4"), not ones the screen loads.
    const source = readFileSync(file, "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
    for (const path of source.match(ASSET) ?? []) paths.add(path);
    for (const [, name] of source.matchAll(OBJ)) paths.add(`/img/objects/${name}.webp`);
  }
  return paths;
}

describe("assets", () => {
  it("finds the paths it checks", () => {
    expect(referenced()).toContain("/img/people/p-man-mid.webp");
    expect(referenced()).toContain("/img/objects/ribbon.webp");
  });

  it("every /img and /video path in the definition and the system and custom screens exists in public/", () => {
    const missing = [...referenced()].filter((path) => !existsSync(join(PUBLIC, path)));
    expect(missing).toEqual([]);
  });
});
