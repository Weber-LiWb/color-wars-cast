// @vitest-environment node
// traceLine(): each commentator line goes to Langfuse as a "commentary-line"
// generation, one trace and one session per broadcast. Langfuse's SDK is
// faked: it records what would be sent, so no keys and no network.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { liveCost, liveTokens, type LiveUsageCounts } from "@/lib/ai/pricing";
import { traceLine } from "@/lib/cast/trace";
import type { TracedLine } from "@/lib/live/report";
import { recordUsage } from "@/lib/live/usage";

type Recorded = {
  name: string;
  attributes: Record<string, unknown>;
  options: {
    asType?: string;
    startTime?: Date;
    parentSpanContext?: { traceId: string; spanId: string };
  };
  trace: Record<string, unknown>;
  endTime?: Date;
};

const sdk = vi.hoisted(() => ({
  observations: [] as Recorded[],
  fail: false,
}));

vi.mock("@langfuse/tracing", async (importOriginal) => {
  const real = await importOriginal<typeof import("@langfuse/tracing")>();
  let attributes: Record<string, unknown> = {};
  return {
    ...real,
    propagateAttributes: <T>(params: Record<string, unknown>, fn: () => T) => {
      const before = attributes;
      attributes = { ...before, ...params };
      try {
        return fn();
      } finally {
        attributes = before;
      }
    },
    startObservation: (
      name: string,
      attrs: Record<string, unknown>,
      options: Recorded["options"],
    ) => {
      if (sdk.fail) throw new Error("Langfuse is down");
      const recorded: Recorded = {
        name,
        attributes: attrs,
        options,
        trace: { ...attributes },
      };
      sdk.observations.push(recorded);
      return { end: (t?: Date) => void (recorded.endTime = t) };
    },
  };
});

const usage: LiveUsageCounts = {
  promptTokenCount: 553,
  responseTokenCount: 151,
  thoughtsTokenCount: 82,
  promptTokensDetails: [
    { modality: "TEXT", tokenCount: 323 },
    { modality: "AUDIO", tokenCount: 230 },
  ],
  responseTokensDetails: [{ modality: "AUDIO", tokenCount: 151 }],
};

function tracedLine(
  broadcastId: string,
  line: number,
  more: Partial<TracedLine> = {},
): TracedLine {
  return {
    broadcastId,
    gameId: "r01-s01",
    line,
    kind: line === 1 ? "pregame" : "play",
    energy: line === 1 ? "EXCITED" : "CALM",
    update: `[CALM, low and tense] Bot 4 and Bot 1, line ${line}.`,
    transcript: "Bot 1 is going nowhere fast.",
    usage,
    sentAt: "2026-12-05T10:00:00.000Z",
    firstAudioAt: "2026-12-05T10:00:00.900Z",
    endedAt: "2026-12-05T10:00:07.500Z",
    latencyMs: 900,
    audioSeconds: 6.04,
    model: "gemini-3.8-live",
    voice: "Puck",
    persona: "Dash",
    tokens: liveTokens(usage),
    cost: liveCost(usage),
    ...more,
  };
}

function withKeys() {
  vi.stubEnv("LANGFUSE_PUBLIC_KEY", "pk-lf-test");
  vi.stubEnv("LANGFUSE_SECRET_KEY", "sk-lf-test");
  vi.stubEnv("LANGFUSE_BASE_URL", "https://us.cloud.langfuse.com");
}

beforeEach(() => {
  sdk.observations = [];
  sdk.fail = false;
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("traceLine", () => {
  it("sends nothing without the Langfuse keys", async () => {
    vi.stubEnv("LANGFUSE_PUBLIC_KEY", "");
    vi.stubEnv("LANGFUSE_SECRET_KEY", "");
    await traceLine(tracedLine("b-1", 1));
    expect(sdk.observations).toHaveLength(0);
  });

  it("sends one commentary-line generation with the model, tokens, cost, times and metadata", async () => {
    withKeys();
    const line = tracedLine("b-1", 2);
    await traceLine(line);

    expect(sdk.observations).toHaveLength(1);
    const [g] = sdk.observations;
    expect(g.name).toBe("commentary-line");
    expect(g.options.asType).toBe("generation");
    expect(g.attributes).toMatchObject({
      model: "gemini-3.8-live",
      input: line.update,
      output: line.transcript,
      usageDetails: line.tokens,
      costDetails: line.cost,
      metadata: {
        gameId: "r01-s01",
        line: 2,
        energy: "CALM",
        persona: "Dash",
        voice: "Puck",
        latencyMs: 900,
        audioSeconds: 6.04,
      },
    });
    // Langfuse's latency: from the update sent to the first audio.
    const start = g.options.startTime!.getTime();
    const first = (g.attributes.completionStartTime as Date).getTime();
    expect(first - start).toBe(900);
    expect(g.endTime?.toISOString()).toBe(line.endedAt);
    expect(g.attributes.costDetails).toMatchObject({
      total: expect.closeTo(liveCost(usage).total, 12),
    });
  });

  it("puts every line of a broadcast in one trace, named broadcast, with the broadcast as its session", async () => {
    withKeys();
    await traceLine(tracedLine("b-1", 1));
    await traceLine(tracedLine("b-1", 2));
    await traceLine(tracedLine("b-2", 1));

    const [a, b, c] = sdk.observations;
    expect(a.options.parentSpanContext?.traceId).toMatch(/^[0-9a-f]{32}$/);
    expect(b.options.parentSpanContext?.traceId).toBe(
      a.options.parentSpanContext?.traceId,
    );
    expect(c.options.parentSpanContext?.traceId).not.toBe(
      a.options.parentSpanContext?.traceId,
    );
    expect(a.trace).toEqual({ sessionId: "b-1", traceName: "broadcast" });
    expect(c.trace).toEqual({ sessionId: "b-2", traceName: "broadcast" });
  });

  it("leaves out the first-audio time when no audio came", async () => {
    withKeys();
    await traceLine(
      tracedLine("b-1", 3, { firstAudioAt: null, latencyMs: null }),
    );
    const [g] = sdk.observations;
    expect(g.attributes).not.toHaveProperty("completionStartTime");
    expect(g.attributes.metadata).toMatchObject({ latencyMs: null });
  });
});

describe("recordUsage with traceLine", () => {
  it("adds the model, voice and persona name, and traces the line", async () => {
    withKeys();
    vi.spyOn(console, "info").mockImplementation(() => {});
    const { costUsd } = await recordUsage(tracedLine("b-9", 4));
    expect(costUsd).toBeCloseTo(liveCost(usage).total, 12);
    const [g] = sdk.observations;
    expect(String(g.attributes.model)).toContain("gemini");
    expect(g.attributes.metadata).toMatchObject({
      gameId: "r01-s01",
      line: 4,
      persona: expect.any(String),
      voice: expect.any(String),
    });
  });

  it("never lets a Langfuse failure stop the commentator", async () => {
    withKeys();
    sdk.fail = true;
    vi.spyOn(console, "info").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { costUsd } = await recordUsage(tracedLine("b-9", 5));
    expect(costUsd).toBeCloseTo(liveCost(usage).total, 12);
    expect(warn).toHaveBeenCalledWith(
      "[langfuse] could not send the line:",
      "Langfuse is down",
    );
  });
});
