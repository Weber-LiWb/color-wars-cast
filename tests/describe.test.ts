// @vitest-environment node
// describeUpdate(): what the live commentator is told. Targeted cases on a
// small made-up game, then a sweep over all 45 bundled games, walked the way
// the commentator walks them. No network, no key.
import { describe, expect, it } from "vitest";
import { describeUpdate } from "@/lib/cast/describe";
import {
  ENERGY_TAGS,
  type LiveState,
  type LiveUpdate,
  postgameUpdate,
  pregameUpdate,
  stateAt,
  summarizeSince,
} from "@/lib/cast/events";
import { listGames, loadGame } from "@/lib/cast/game";
import type { Game } from "@/lib/cast/types";
import { fakeGame } from "./helpers/game";

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
const body = (s: string) => s.replace(/^\[[^\]]*\]\s*/, "");
const opening = (s: string) => body(s).split(/\s+/).slice(0, 3).join(" ");
const RESULT_WORDS = /\bwins?\b|\bwon\b|\bfinal\b|\bbeats?\b/i;

/** Every rule AC-M6.5 checks, on one update. */
function expectGoodUpdate(update: LiveUpdate, state: LiveState, text: string) {
  const label = `${state.red} vs ${state.blue}, ${update.kind} line ${update.line} at turn ${update.turn}: ${text}`;
  expect(text.startsWith(ENERGY_TAGS[update.energy] + " "), label).toBe(true);
  expect(words(text), label).toBeLessThanOrEqual(60);
  expect(body(text), label).not.toMatch(/[{}[\]]/);
  expect(body(text).trim().length, label).toBeGreaterThan(0);
  // Both names, said on their own (so "Bot 1" is not just part of "Bot 10").
  for (const name of [state.red, state.blue])
    expect(text, label).toMatch(
      new RegExp(`${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?!\\d)`),
    );
  if (update.showScore) {
    expect(text, label).toContain(String(state.score.red));
    expect(text, label).toContain(String(state.score.blue));
  }
  if (update.swing) expect(text, label).toContain(String(update.swing.amount));
  if (update.kind !== "final" && update.kind !== "postgame")
    expect(text, label).not.toMatch(RESULT_WORDS);
}

/**
 * Ada (red) surges at turn 40 and stops growing after turn 140. Blue creeps
 * (a quiet stretch with Ada stalled), then storms back from turn 200.
 */
function storyGame(result: Partial<Game["result"]> = {}): Game {
  let red = 5;
  let blue = 5;
  const game = fakeGame(
    Array.from({ length: 300 }, (_, turn) => {
      if (turn > 0) {
        red += turn < 40 ? 1 : turn < 60 ? 3 : turn <= 140 ? 1 : 0;
        blue += turn >= 200 && turn < 230 ? 4 : turn > 140 && turn % 2 ? 0 : 1;
      }
      return [red, blue] as [number, number];
    }),
    { winner: "blue", reason: "territory", ...result },
  );
  game.stakes = {
    red: { rank: 2, points: 30, w: 10, d: 0, l: 4 },
    blue: { rank: 5, points: 24, w: 8, d: 0, l: 6 },
  };
  return game;
}

describe("describeUpdate", () => {
  it("opens the pre-game show with both players, their records and the stakes", () => {
    const game = storyGame();
    const text = describeUpdate(pregameUpdate(game), stateAt(game, 0));
    expectGoodUpdate(pregameUpdate(game), stateAt(game, 0), text);
    expect(text).toContain("10-0-4");
    expect(text).toContain("8-0-6");
    expect(text).toMatch(/seed 2/);
    expect(text).toMatch(/6 points separate them/);
  });

  it("still works when a player has no record", () => {
    const game = storyGame();
    game.stakes = { red: null, blue: { rank: 1, points: 3, w: 1, d: 0, l: 0 } };
    const text = describeUpdate(pregameUpdate(game), stateAt(game, 0));
    expect(text).toContain("no record yet");
    expect(text).toContain("1-0-0");
  });

  it("calls the start, a swing with its number, and the gap then and now", () => {
    const game = storyGame();
    const start = summarizeSince(game, 0, 0, 2);
    expect(describeUpdate(start, stateAt(game, 0))).toMatch(/Ada .*Bo/);

    const surge = summarizeSince(game, 30, 60, 4);
    expect(surge.swing?.side).toBe("red");
    const text = describeUpdate(surge, stateAt(game, 60));
    expectGoodUpdate(surge, stateAt(game, 60), text);
    expect(text).toContain(String(surge.swing!.amount));
    expect(text).toMatch(/gap went from/);
  });

  it("calls a comeback and the new leader, with no result before the end", () => {
    const game = storyGame();
    const back = summarizeSince(game, 190, 240, 7);
    expect(back.comeback?.side).toBe("blue");
    const text = describeUpdate(back, stateAt(game, 240));
    expectGoodUpdate(back, stateAt(game, 240), text);
    expect(text).toContain(String(back.comeback!.behind));
    expect(text).not.toMatch(RESULT_WORDS);

    // A comeback, then the lead flips back in the same stretch: the update
    // must not say the comeback side leads now.
    const flipBack: LiveUpdate = {
      ...back,
      leadChanges: [
        { turn: 220, side: "blue" },
        { turn: 235, side: "red" },
      ],
    };
    const twist = describeUpdate(flipBack, stateAt(game, 240));
    expect(twist).toMatch(/Ada .*(in front again|lead right back)/);
    expect(twist).not.toMatch(/Bo (is )?now (leads|in front)/);
  });

  it("does not call a side the leader when the board shows it level or behind", () => {
    // Bo goes 4 up at turn 15 (a lead change), then Ada edges 1 ahead by
    // turn 25: not enough to take the lead back, so Bo still "leads".
    const game = fakeGame(
      Array.from(
        { length: 40 },
        (_, i) =>
          (i < 15 ? [10, 10] : i < 20 ? [10, 14] : [16, 15]) as [
            number,
            number,
          ],
      ),
    );
    const update = { ...summarizeSince(game, 0, 25, 3), flipped: 0 };
    const state = stateAt(game, 25);
    expect(update.leadChanges.at(-1)?.side).toBe("blue");
    expect(state.score.red).toBeGreaterThan(state.score.blue);
    const text = describeUpdate(update, state);
    expect(text).toMatch(/Ada is back up by 1|now Ada is 1 square ahead/);
    expect(text).not.toMatch(
      /Out in front now is Bo|Bo now ahead|Bo goes in front/,
    );
  });

  it("tells a story from the running stats when nothing new happened", () => {
    const game = storyGame();
    const texts = [8, 9, 10, 11, 12, 13].map((line) =>
      describeUpdate(summarizeSince(game, 170, 190, line), stateAt(game, 190)),
    );
    // Over a few quiet lines it uses several facts: the momentum, the longest
    // lead, the biggest swing so far, the painted share and the turns to go.
    expect(new Set(texts.map(opening)).size).toBeGreaterThan(3);
    const all = texts.join(" ");
    expect(all).toMatch(/Momentum belongs to Bo|Bo is the busier painter/);
    expect(all).toMatch(/biggest move/);
    expect(all).toMatch(/turns (to go|left)/);
    for (let i = 1; i < texts.length; i++)
      expect(opening(texts[i])).not.toBe(opening(texts[i - 1]));
  });

  it("says when the trailing side is stalled", () => {
    // Ada creeps ahead; Bo stops growing after turn 20.
    const game = fakeGame(
      Array.from(
        { length: 120 },
        (_, i) =>
          [10 + Math.floor(i / 2), 10 + Math.min(i, 20)] as [number, number],
      ),
    );
    const state = stateAt(game, 100);
    expect(state.stalled?.side).toBe("blue");
    // fakeGame shifts blue's squares on the board as red grows: not real flips.
    const texts = [8, 9, 10, 11, 12].map((line) =>
      describeUpdate(
        { ...summarizeSince(game, 80, 100, line), flipped: 0 },
        state,
      ),
    );
    expect(texts.join(" ")).toMatch(/No new ground for Bo|Bo has not grown/);
  });

  it("mentions bombs and squares that changed color", () => {
    const game = fakeGame(
      Array.from(
        { length: 60 },
        (_, i) => [20 + i, 20 + i] as [number, number],
      ),
    );
    game.turns[20].board = "*" + game.turns[20].board.slice(1);
    const update: LiveUpdate = {
      ...summarizeSince(game, 20, 40, 5),
      bombs: 1,
      flipped: 7,
    };
    const text = describeUpdate(update, stateAt(game, 40));
    expect(text).toMatch(/1 bomb went off/);
    expect(text).toMatch(/7 squares changed color/);
  });

  it("names the winner only in the final and the wrap-up, and handles a draw", () => {
    const game = storyGame();
    const last = game.turns.length - 1;
    const final = summarizeSince(game, 280, last, 15);
    const text = describeUpdate(final, stateAt(game, last));
    expectGoodUpdate(final, stateAt(game, last), text);
    expect(text).toMatch(/Bo (wins|beats)/);
    const post = postgameUpdate(game, 16);
    const wrap = describeUpdate(post, stateAt(game, last));
    expectGoodUpdate(post, stateAt(game, last), wrap);
    expect(opening(wrap)).not.toBe(opening(text));

    const draw = storyGame({ winner: "draw" });
    expect(describeUpdate(final, stateAt(draw, last))).toMatch(/draw/);
    const none = storyGame({ winner: null });
    expect(describeUpdate(final, stateAt(none, last))).toMatch(
      /No official result/,
    );
  });

  it("stays within 60 words on a busy line by dropping only optional sentences", () => {
    const game = fakeGame(
      Array.from(
        { length: 60 },
        (_, i) => [20 + 2 * i, 20 + i] as [number, number],
      ),
    );
    game.red = "The Red Baron Bot";
    game.blue = "The Blue Wave Bot";
    const update: LiveUpdate = {
      ...summarizeSince(game, 20, 40, 3),
      showScore: true,
      comeback: { side: "red", behind: 30 },
      leadChanges: [{ turn: 30, side: "red" }],
      swing: { side: "red", amount: 22 },
      energy: "HUGE",
    };
    const state = stateAt(game, 40);
    const text = describeUpdate(update, state);
    expect(words(text)).toBeLessThanOrEqual(60);
    expect(text, "the comeback").toContain("30 squares");
    expect(text, "the swing").toContain("22");
    expect(text, "the score").toContain(String(state.score.red));
    expect(text, "the score").toContain(String(state.score.blue));
    expect(text, "the optional gains were dropped").not.toMatch(
      /since the last call/,
    );
  });
});

describe("describeUpdate on all 45 bundled games", () => {
  it.each([30, 60, 90])(
    "keeps every rule on every line, stepping %i turns at a time",
    async (step) => {
      for (const summary of listGames()) {
        const game = await loadGame(summary.id);
        const last = game.turns.length - 1;
        let previous = describeUpdate(pregameUpdate(game), stateAt(game, 0));
        expectGoodUpdate(pregameUpdate(game), stateAt(game, 0), previous);
        let line = 1;
        let from = 0;
        for (let to = Math.min(25, last); ; to = Math.min(last, to + step)) {
          const update = summarizeSince(game, from, to, ++line);
          const state = stateAt(game, to);
          const text = describeUpdate(update, state);
          expectGoodUpdate(update, state, text);
          expect(opening(text), `${game.id} line ${line}`).not.toBe(
            opening(previous),
          );
          previous = text;
          from = to;
          if (to === last) break;
        }
        const post = postgameUpdate(game, ++line);
        const wrap = describeUpdate(post, stateAt(game, last));
        expectGoodUpdate(post, stateAt(game, last), wrap);
        expect(opening(wrap)).not.toBe(opening(previous));
      }
    },
  );
});
