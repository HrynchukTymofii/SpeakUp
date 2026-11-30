// @vitest-environment jsdom
import { DEFAULT_FUNNEL_DEFINITION, toV2 } from "@speakup/shared";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setEventContext } from "./analytics";
import { funnelApi } from "./api";
import { useFunnelAssetMeta } from "./assets";
import { FunnelProvider, useFunnel } from "./funnel-context";
import { useFunnelStore } from "./store";

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_API_URL ??= "http://localhost:4000";
});
vi.mock("./analytics", () => ({ setEventContext: vi.fn(), track: vi.fn() }));

afterEach(() => vi.clearAllMocks());

const renderProvider = (testRun?: boolean) =>
  render(
    <FunnelProvider
      slug="spring"
      version={3}
      definition={DEFAULT_FUNNEL_DEFINITION}
      basePath="/f/spring"
      testRun={testRun}
    >
      <p>step</p>
    </FunnelProvider>,
  );

describe("FunnelProvider analytics context", () => {
  it("tags a visitor's events with the funnel only", () => {
    renderProvider();
    expect(setEventContext).toHaveBeenLastCalledWith({ funnel_id: "spring", funnel_version: 3 });
  });

  it("marks an admin's test run, so charts can leave it out", () => {
    renderProvider(true);
    expect(setEventContext).toHaveBeenLastCalledWith({
      funnel_id: "spring",
      funnel_version: 3,
      test_run: true,
    });
  });
});

describe("a test run's saved progress", () => {
  const VISIT = { answers: { goal: "job-interviews" as const }, attemptId: "att_1", claimed: true };

  it("doesn't resume a real visit of the same funnel", () => {
    useFunnelStore.setState({ funnelSlug: "spring", ...VISIT });
    renderProvider(true);
    expect(useFunnelStore.getState()).toMatchObject({
      funnelSlug: "test:spring",
      answers: {},
      attemptId: null,
      claimed: false,
    });
  });

  it("isn't resumed by a real visit afterwards", () => {
    useFunnelStore.setState({ funnelSlug: "test:spring", ...VISIT });
    renderProvider();
    expect(useFunnelStore.getState()).toMatchObject({
      funnelSlug: "spring",
      answers: {},
      attemptId: null,
    });
  });
});

describe("a visitor whose session started on an older version", () => {
  /** Shows which version and first screen the steps get. */
  function Played() {
    const { version, graph } = useFunnel();
    return <p>{`v${version} starts at ${graph.start}`}</p>;
  }

  it("keeps playing that version: it is fetched instead of the one the page loaded", async () => {
    const older = toV2({ version: 1, steps: DEFAULT_FUNNEL_DEFINITION.steps.slice(2, 4) });
    const getVersion = vi
      .spyOn(funnelApi, "getFunnelVersion")
      .mockResolvedValue({ funnel: { slug: "spring", version: 2, definition: older, assets: {} } });
    useFunnelStore.setState({ funnelSlug: "spring", funnelVersion: 2, guestToken: "t" });
    render(
      <FunnelProvider
        slug="spring"
        version={3}
        definition={DEFAULT_FUNNEL_DEFINITION}
        basePath="/f/spring"
      >
        <Played />
      </FunnelProvider>,
    );
    expect(await screen.findByText("v2 starts at reflection-1")).toBeInTheDocument();
    expect(getVersion).toHaveBeenCalledWith("spring", 2);
    expect(useFunnelStore.getState().funnelVersion).toBe(2);
  });

  it("falls back to the loaded version when the old one can't be fetched", async () => {
    vi.spyOn(funnelApi, "getFunnelVersion").mockRejectedValue(new Error("offline"));
    useFunnelStore.setState({ funnelSlug: "spring", funnelVersion: 2, guestToken: "t" });
    render(
      <FunnelProvider
        slug="spring"
        version={3}
        definition={DEFAULT_FUNNEL_DEFINITION}
        basePath="/f/spring"
      >
        <Played />
      </FunnelProvider>,
    );
    expect(await screen.findByText("v3 starts at goal")).toBeInTheDocument();
  });
});

describe("the sizes of the funnel's uploaded media", () => {
  const LOADED_IMG = "cloaded00000000000000001";
  const OLD_IMG = "cold00000000000000000001";

  /** Shows what size the screens get for each image. */
  function Sizes() {
    const loaded = useFunnelAssetMeta(LOADED_IMG);
    const old = useFunnelAssetMeta(OLD_IMG);
    return <p>{`loaded ${loaded?.width ?? "-"}, old ${old?.width ?? "-"}`}</p>;
  }

  it("come with the loaded funnel, or with the older version a visitor still plays", async () => {
    useFunnelStore.setState({ funnelSlug: "spring", funnelVersion: 3, guestToken: null });
    const view = render(
      <FunnelProvider
        slug="spring"
        version={3}
        definition={DEFAULT_FUNNEL_DEFINITION}
        assets={{ [LOADED_IMG]: { kind: "image", width: 640, height: 480 } }}
        basePath="/f/spring"
      >
        <Sizes />
      </FunnelProvider>,
    );
    expect(await screen.findByText("loaded 640, old -")).toBeInTheDocument();
    view.unmount();

    vi.spyOn(funnelApi, "getFunnelVersion").mockResolvedValue({
      funnel: {
        slug: "spring",
        version: 2,
        definition: toV2(DEFAULT_FUNNEL_DEFINITION),
        assets: { [OLD_IMG]: { kind: "image", width: 320, height: 240 } },
      },
    });
    useFunnelStore.setState({ funnelSlug: "spring", funnelVersion: 2, guestToken: "t" });
    render(
      <FunnelProvider
        slug="spring"
        version={3}
        definition={DEFAULT_FUNNEL_DEFINITION}
        assets={{ [LOADED_IMG]: { kind: "image", width: 640, height: 480 } }}
        basePath="/f/spring"
      >
        <Sizes />
      </FunnelProvider>,
    );
    expect(await screen.findByText("loaded -, old 320")).toBeInTheDocument();
  });
});
