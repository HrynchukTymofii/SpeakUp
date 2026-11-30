// @vitest-environment jsdom
import type { AdminAsset, FunnelDefinitionV2 } from "@speakup/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api";
import { measureMedia } from "./measure-media";
import { ScreenInspector } from "./screen-inspector";

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_API_URL ??= "http://localhost:4000";
});

const api = vi.hoisted(() => ({
  getAdminAssets: vi.fn(),
  createAsset: vi.fn(),
  completeAsset: vi.fn(),
}));
vi.mock("@/lib/use-api", () => ({ useApi: () => api }));
const upload = vi.hoisted(() => ({ uploadToS3WithProgress: vi.fn() }));
vi.mock("@/lib/upload", () => upload);
vi.mock("./measure-media", () => ({
  measureMedia: vi.fn(async () => ({ width: 1080, height: 1920 })),
}));

const asset = (id: string, over: Partial<AdminAsset> = {}): AdminAsset => ({
  id,
  kind: "image",
  contentType: "image/png",
  name: `${id}.png`,
  sizeBytes: 1000,
  width: 800,
  height: 600,
  status: "ready",
  createdAt: "2026-11-30T10:00:00.000Z",
  ...over,
});
const COACH = asset("ccoach000000000000000001", { name: "coach.png" });
const STAGE = asset("cstage000000000000000001", { name: "stage.webp" });
const LOOP = asset("cloop0000000000000000001", {
  name: "loop.mp4",
  kind: "video",
  contentType: "video/mp4",
});

function setup(initial: object = {}) {
  const onChange = vi.fn<(def: FunnelDefinitionV2) => void>();
  const start: FunnelDefinitionV2 = {
    version: 2,
    start: "intro",
    nodes: {
      intro: {
        template: "statement",
        content: { heading: "You're not alone", body: "Most people feel it.", ...initial },
      } as FunnelDefinitionV2["nodes"][string],
    },
    edges: [],
  };
  function Host() {
    const [def, setDef] = useState(start);
    return (
      <ScreenInspector
        definition={def}
        onChange={(next) => {
          setDef(next);
          onChange(next);
        }}
        selectedId="intro"
        onSelect={() => {}}
      />
    );
  }
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <Host />
    </QueryClientProvider>,
  );
  const content = () =>
    (onChange.mock.lastCall?.[0].nodes.intro?.content ?? {}) as Record<string, unknown>;
  const imageSlot = () => screen.getByRole("region", { name: "Image (optional)" });
  const videoSlot = () => screen.getByRole("region", { name: "Video (optional)" });
  return { onChange, content, imageSlot, videoSlot };
}

beforeEach(() => {
  vi.clearAllMocks();
  api.getAdminAssets.mockResolvedValue({ assets: [STAGE, LOOP] });
});

describe("uploading media for a screen", () => {
  it("uploads an image straight to storage, with its size and progress, and puts it on the screen", async () => {
    const user = userEvent.setup();
    const { content, imageSlot } = setup();
    api.createAsset.mockResolvedValue({
      asset: { ...COACH, status: "pending" },
      upload: { url: "https://s3.test", fields: {}, maxBytes: 1000, expiresAt: "x" },
    });
    let finish = () => {};
    upload.uploadToS3WithProgress.mockImplementation(
      (_upload: unknown, _file: File, onProgress: (f: number) => void) =>
        new Promise<void>((resolve) => {
          onProgress(0.4);
          finish = resolve;
        }),
    );
    api.completeAsset.mockResolvedValue({ asset: COACH });

    const file = new File([new Uint8Array(1000)], "coach.png", { type: "image/png" });
    await user.upload(within(imageSlot()).getByLabelText("Upload image"), file);

    expect(await screen.findByRole("progressbar", { name: "Uploading the image" })).toHaveAttribute(
      "aria-valuenow",
      "40",
    );
    expect(api.createAsset).toHaveBeenCalledWith({
      name: "coach.png",
      contentType: "image/png",
      sizeBytes: 1000,
      width: 1080,
      height: 1920,
    });
    finish();
    expect(await within(imageSlot()).findByText("coach.png")).toBeInTheDocument();
    expect(api.completeAsset).toHaveBeenCalledWith(COACH.id);
    expect(content().image).toEqual({ asset: COACH.id, alt: "" });

    // Alt text is still the admin's to write.
    await user.type(within(imageSlot()).getByLabelText("Alt text"), "A coach");
    expect(content().image).toEqual({ asset: COACH.id, alt: "A coach" });
  });

  it("refuses a file of the wrong type or too big before uploading anything", async () => {
    const user = userEvent.setup({ applyAccept: false });
    const { imageSlot } = setup();
    const input = within(imageSlot()).getByLabelText("Upload image");
    await user.upload(input, new File(["<svg/>"], "x.svg", { type: "image/svg+xml" }));
    expect(within(imageSlot()).getByRole("alert")).toHaveTextContent(
      "Pick a PNG, JPEG or WebP, up to 5 MB file.",
    );
    const big = new File([new Uint8Array(5 * 1024 * 1024 + 1)], "big.png", { type: "image/png" });
    await user.upload(input, big);
    expect(within(imageSlot()).getByRole("alert")).toHaveTextContent(
      "An image can be at most 5 MB",
    );
    expect(api.createAsset).not.toHaveBeenCalled();
  });

  it("refuses an image too big in pixels for the API before uploading anything", async () => {
    vi.mocked(measureMedia).mockResolvedValueOnce({ width: 30_000, height: 1000 });
    const user = userEvent.setup();
    const { imageSlot } = setup();
    const png = new File([new Uint8Array(10)], "wide.png", { type: "image/png" });
    await user.upload(within(imageSlot()).getByLabelText("Upload image"), png);
    expect(await within(imageSlot()).findByRole("alert")).toHaveTextContent(
      "can be at most 20000 px wide or tall",
    );
    expect(api.createAsset).not.toHaveBeenCalled();
  });

  it("shows why an upload failed, inline, and leaves the screen as it was", async () => {
    const user = userEvent.setup();
    const { onChange, imageSlot } = setup();
    api.createAsset.mockRejectedValue(
      new ApiClientError(429, "RATE_LIMITED", "Too many uploads. Try again in a minute."),
    );
    await user.upload(
      within(imageSlot()).getByLabelText("Upload image"),
      new File(["x"], "a.png", { type: "image/png" }),
    );
    expect(await within(imageSlot()).findByRole("alert")).toHaveTextContent(
      "Too many uploads. Try again in a minute.",
    );

    api.createAsset.mockResolvedValue({
      asset: COACH,
      upload: { url: "https://s3.test", fields: {}, maxBytes: 1, expiresAt: "x" },
    });
    upload.uploadToS3WithProgress.mockRejectedValue(new Error("network"));
    await user.upload(
      within(imageSlot()).getByLabelText("Upload image"),
      new File(["x"], "a.png", { type: "image/png" }),
    );
    expect(await within(imageSlot()).findByRole("alert")).toHaveTextContent(
      "The upload didn’t go through. Check the connection and try again.",
    );
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("choosing media uploaded before", () => {
  it("picks an uploaded image from a grid of images only", async () => {
    const user = userEvent.setup();
    const { content, imageSlot } = setup({ image: { src: "/funnel/old.png", alt: "Old" } });
    await user.click(within(imageSlot()).getByRole("button", { name: "Choose from uploaded" }));
    const grid = await within(imageSlot()).findByRole("list", { name: "Uploaded images" });
    expect(
      within(grid)
        .getAllByRole("button")
        .map((b) => b.getAttribute("aria-label")),
    ).toEqual(["Use stage.webp"]);
    await user.click(within(grid).getByRole("button", { name: "Use stage.webp" }));
    // The alt text written for the old image stays.
    expect(content().image).toEqual({ asset: STAGE.id, alt: "Old" });

    await user.click(within(imageSlot()).getByRole("button", { name: "Remove the image" }));
    expect(content().image).toBeUndefined();
  });

  it("gives a statement an uploaded video and a poster", async () => {
    const user = userEvent.setup();
    const { content, videoSlot } = setup();
    await user.click(within(videoSlot()).getByRole("button", { name: "Choose from uploaded" }));
    await user.click(await within(videoSlot()).findByRole("button", { name: "Use loop.mp4" }));
    expect(content().video).toEqual({ asset: LOOP.id, alt: "" });

    const choose = within(videoSlot()).getAllByRole("button", { name: "Choose from uploaded" });
    await user.click(choose[1]!); // the poster's
    await user.click(await within(videoSlot()).findByRole("button", { name: "Use stage.webp" }));
    expect(content().video).toEqual({ asset: LOOP.id, poster: STAGE.id, alt: "" });

    await user.click(within(videoSlot()).getByRole("button", { name: "Remove the poster image" }));
    expect(content().video).toEqual({ asset: LOOP.id, alt: "" });
  });

  it("says so when the uploads can't be loaded", async () => {
    const user = userEvent.setup();
    api.getAdminAssets.mockRejectedValue(new ApiClientError(503, "NOT_CONFIGURED", "Not yet"));
    const { imageSlot } = setup();
    await user.click(within(imageSlot()).getByRole("button", { name: "Choose from uploaded" }));
    expect(await within(imageSlot()).findByRole("alert")).toHaveTextContent(
      "Couldn’t load the uploads.",
    );
  });
});
