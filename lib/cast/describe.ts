// Module 6, Step 2: what the live commentator is told. Each time it finishes
// a line, the app sums up what happened since (lib/cast/events.ts) and sends
// this text to the commentator, who answers it out loud.
//
// Rules (specs/module-6/spec.md section 1): start with the energy tag, at most
// 60 words, name both players, give the score only when showScore is true,
// prefer changes to totals, vary the opening by update.line, and say who won
// only in the final and the wrap-up.
import {
  ENERGY_TAGS,
  type LiveState,
  type LiveUpdate,
} from "@/lib/cast/events";
import type { Side, Standing } from "@/lib/cast/types";

const MAX_WORDS = 60;

/** A sentence of the update. Optional ones are dropped first if it runs long. */
type Part = { text: string; optional?: boolean };
const say = (text: string): Part => ({ text });
const maybe = (text: string): Part => ({ text, optional: true });

/**
 * Picks one wording by line number. Every list has two or three wordings, and
 * no two wordings in this file start with the same words, so two lines in a
 * row never open the same way.
 */
const pick = <T>(options: readonly T[], line: number): T =>
  options[line % options.length];

const words = (text: string) => text.split(/\s+/).filter(Boolean).length;
const other = (side: Side): Side => (side === "red" ? "blue" : "red");
const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;

/** "(seed 3, 7-0-2, 21 points)": rank, wins-draws-losses and points. */
function record(s: Standing | null): string {
  return s
    ? `(seed ${s.rank}, ${s.w}-${s.d}-${s.l}, ${plural(s.points, "point")})`
    : "(no record yet)";
}

/** "Bot 4 up 12" or "level": the gap (red minus blue) in words. */
function gapText(gap: number, state: LiveState): string {
  if (gap === 0) return "level";
  return gap > 0 ? `${state.red} up ${gap}` : `${state.blue} up ${-gap}`;
}

const gainText = (name: string, n: number) =>
  n >= 0 ? `${name} added ${n}` : `${name} lost ${-n}`;

function scoreSentence(state: LiveState, line: number): string {
  const { red, blue, score } = state;
  return pick(
    [
      `Score: ${red} ${score.red}, ${blue} ${score.blue}.`,
      `That makes it ${red} ${score.red}, ${blue} ${score.blue}.`,
      `On the board, ${red} ${score.red} to ${blue} ${score.blue}.`,
    ],
    line,
  );
}

function swingSentence(update: LiveUpdate, state: LiveState): string {
  const { side, amount } = update.swing!;
  return `${state[side]} moved the gap ${amount} squares in a few turns.`;
}

/** "2 bombs went off and 14 squares changed color". */
function bombText(update: LiveUpdate): string {
  const bombs =
    update.bombs > 0 ? `${plural(update.bombs, "bomb")} went off` : "";
  const flips =
    update.flipped > 0
      ? `${plural(update.flipped, "square")} changed color`
      : "";
  return [bombs, flips].filter(Boolean).join(" and ");
}

/** What changed since the last update: the gap then and now, or the gains. */
function change(update: LiveUpdate, state: LiveState): string {
  const gapNow = state.score.red - state.score.blue;
  if (update.gapThen !== gapNow && !update.comeback)
    return `The gap went from ${gapText(update.gapThen, state)} to ${gapText(gapNow, state)}.`;
  return `${gainText(state.red, update.gained.red)} and ${gainText(state.blue, update.gained.blue)} since the last call.`;
}

/** The biggest news since the last update: a comeback or a new leader. */
function leadNews(update: LiveUpdate, state: LiveState): string {
  const n = update.line;
  const changes = update.leadChanges;
  const side = changes.length > 0 ? changes[changes.length - 1].side : null;
  if (update.comeback) {
    const { behind } = update.comeback;
    const [us, them] = [
      state[update.comeback.side],
      state[other(update.comeback.side)],
    ];
    // The lead can flip back after the comeback, in the same stretch.
    if (side && side !== update.comeback.side)
      return pick(
        [
          `Wild stretch: ${us} came back from ${behind} down to lead, but ${them} is in front again.`,
          `Twist after twist! ${us} erased a ${behind}-square hole, then ${them} took the lead right back.`,
        ],
        n,
      );
    return pick(
      [
        `What a comeback! ${us} was ${plural(behind, "square")} down and now leads ${them}.`,
        `From ${plural(behind, "square")} behind, ${us} is now in front of ${them}!`,
        `Turnaround complete: ${us} trailed ${them} by ${behind} and now leads.`,
      ],
      n,
    );
  }
  if (!side) return story(update, state);
  const [us, them] = [state[side], state[other(side)]];
  // A lead holds until the other side is a few squares ahead, so the board
  // can already show the leader level or behind. Do not call it a lead then.
  const gap = state.score.red - state.score.blue;
  if (side === "red" ? gap <= 0 : gap >= 0) {
    const margin = Math.abs(gap);
    return pick(
      margin === 0
        ? [
            `Neck and neck: ${us} grabbed the lead, but it is dead level with ${them} now.`,
            `Nothing in it: ${us} edged in front, and ${them} has pulled level.`,
          ]
        : [
            `Neck and neck: ${us} grabbed the lead, but ${them} is back up by ${margin}.`,
            `Nothing in it: ${us} edged in front, and now ${them} is ${plural(margin, "square")} ahead.`,
          ],
      n,
    );
  }
  const extra =
    changes.length > 1
      ? ` The lead changed ${changes.length} times in this stretch.`
      : "";
  return (
    pick(
      [
        `New leader: ${us} goes in front of ${them}.`,
        `The lead changes hands, ${us} now ahead of ${them}.`,
        `Out in front now is ${us}, past ${them}.`,
      ],
      n,
    ) + extra
  );
}

function swingNews(update: LiveUpdate, state: LiveState): string {
  const { side, amount } = update.swing!;
  const [us, them] = [state[side], state[other(side)]];
  return pick(
    [
      `Big move: ${us} shifts the gap ${amount} squares in a few turns against ${them}.`,
      `In just a few turns, ${us} swings it ${amount} squares on ${them}.`,
      `A ${amount}-square swing for ${us}, and ${them} has to answer.`,
    ],
    update.line,
  );
}

function bombNews(update: LiveUpdate, state: LiveState): string {
  return pick(
    [
      `Chaos on the board: ${bombText(update)} between ${state.red} and ${state.blue}.`,
      `Boom, ${bombText(update)} as ${state.red} and ${state.blue} collide.`,
    ],
    update.line,
  );
}

/**
 * A quiet stretch: one story from the running stats. The story rotates with
 * the line, so a long quiet stretch does not repeat one fact, and its wording
 * alternates, so the same story never opens two lines in a row the same way.
 */
function story(update: LiveUpdate, state: LiveState): string {
  const n = update.line;
  const { red, blue } = state;
  const stories: string[][] = [];

  if (state.stalled) {
    const { side, turns } = state.stalled;
    const [stuck, rival] = [state[side], state[other(side)]];
    // Only say the rival is painting when it actually grew lately.
    stories.push(
      state.momentum[other(side)] > 0
        ? [
            `No new ground for ${stuck} in ${turns} turns, while ${rival} keeps painting.`,
            `Stuck: ${stuck} has not grown in ${turns} turns, and ${rival} smells it.`,
          ]
        : [
            `No new ground for ${stuck} in ${turns} turns, and ${rival} has gone quiet too.`,
            `Stuck: ${stuck} has not grown in ${turns} turns, and ${rival} is not moving either.`,
          ],
    );
  }
  const { momentum } = state;
  if (momentum.red !== momentum.blue) {
    const hot: Side = momentum.red > momentum.blue ? "red" : "blue";
    const [us, them] = [state[hot], state[other(hot)]];
    const [mine, theirs] = [momentum[hot], momentum[other(hot)]];
    stories.push([
      `Momentum belongs to ${us}, ${mine} new squares lately to ${theirs} for ${them}.`,
      `Lately ${us} is the busier painter, ${mine} squares to ${theirs} for ${them}.`,
    ]);
  } else if (momentum.red === 0 && !state.stalled) {
    stories.push([
      `Frozen board: neither ${red} nor ${blue} has added a square lately.`,
      `Nothing moving right now, ${red} and ${blue} both stuck where they are.`,
    ]);
  }
  const gap = state.score.red - state.score.blue;
  if (state.leader && Math.sign(gap) === (state.leader === "red" ? 1 : -1)) {
    const [us, them] = [state[state.leader], state[other(state.leader)]];
    stories.push([
      `Gap check: ${us} sits ${plural(Math.abs(gap), "square")} clear of ${them}.`,
      `Daylight between them, ${us} ahead of ${them} by ${Math.abs(gap)}.`,
    ]);
  }
  if (state.longestLead) {
    const { side, turns } = state.longestLead;
    const [us, them] = [state[side], state[other(side)]];
    stories.push([
      `Longest run in front so far: ${us}, leading ${them} for ${turns} turns.`,
      `So far the longest lead belongs to ${us}, ${turns} turns in front of ${them}.`,
    ]);
  }
  if (state.biggestSwing) {
    const { side, amount, turn } = state.biggestSwing;
    const [us, them] = [state[side], state[other(side)]];
    stories.push([
      `Remember turn ${turn}? ${us} swung the gap ${amount} squares on ${them}, the biggest move yet.`,
      `Still the biggest move: ${us}'s ${amount}-square swing on ${them} back at turn ${turn}.`,
    ]);
  }
  if (state.leadChanges > 1) {
    const swaps = state.leadChanges;
    stories.push([
      `Back and forth: the lead has changed ${swaps} times between ${red} and ${blue}.`,
      `Seesaw so far, ${swaps} lead changes between ${red} and ${blue}.`,
    ]);
  }
  const toGo = plural(state.lastTurn - state.turn, "turn");
  stories.push([
    `${state.painted}% of the board is painted, ${toGo} to go for ${red} and ${blue}.`,
    `With ${toGo} left, ${red} and ${blue} have painted ${state.painted}% of the board.`,
  ]);
  return pick(pick(stories, n), n);
}

function pregame(update: LiveUpdate, state: LiveState): Part[] {
  const { red, blue } = state;
  const r = state.stakes.red;
  const b = state.stakes.blue;
  const intro = pick(
    [
      `Tonight: ${red} on red ${record(r)}, against ${blue} on blue ${record(b)}.`,
      `Welcome in! ${red} takes red ${record(r)}. ${blue} takes blue ${record(b)}.`,
    ],
    update.line,
  );
  if (!r || !b) return [say(intro)];
  const high = r.rank < b.rank ? red : blue;
  const stakes =
    r.points === b.points
      ? `They sit level on ${plural(r.points, "point")} in the standings.`
      : `${high} is the higher seed, and ${plural(Math.abs(r.points - b.points), "point")} separate them in the standings.`;
  return [say(intro), maybe(stakes)];
}

function start(update: LiveUpdate, state: LiveState): Part[] {
  const { red, blue } = state;
  const opening = pick(
    [
      `The game is on: ${red} in red, ${blue} in blue.`,
      `Here we go, ${red} in red against ${blue} in blue.`,
      `And they're off, ${red} on red, ${blue} on blue.`,
    ],
    update.line,
  );
  if (update.comeback || update.leadChanges.length > 0)
    return [say(opening), say(leadNews(update, state))];
  if (update.turn > update.fromTurn && !update.swing)
    return [say(opening), maybe(change(update, state))];
  return [say(opening)];
}

function play(update: LiveUpdate, state: LiveState): Part[] {
  if (update.comeback || update.leadChanges.length > 0)
    return [say(leadNews(update, state)), maybe(change(update, state))];
  if (update.swing)
    return [say(swingNews(update, state)), maybe(change(update, state))];
  if (update.bombs > 0 || update.flipped > 0)
    return [say(bombNews(update, state))];
  return [say(story(update, state))];
}

/** Who won, with both scores. Only for the final and the wrap-up. */
function resultSentence(state: LiveState, line: number): string {
  const { red, blue, score } = state;
  const winner = state.result?.winner;
  if (winner === "red" || winner === "blue") {
    const loser = other(winner);
    return pick(
      [
        `${state[winner]} wins it, ${score[winner]} to ${score[loser]} over ${state[loser]}.`,
        `${state[winner]} beats ${state[loser]}, ${score[winner]} to ${score[loser]}.`,
      ],
      line,
    );
  }
  if (winner === "draw")
    return `It ends in a draw, ${red} ${score.red}, ${blue} ${score.blue}.`;
  return `No official result: ${red} ${score.red}, ${blue} ${score.blue} on the board.`;
}

function final(update: LiveUpdate, state: LiveState): Part[] {
  const opening = pick(
    [
      "That's it, the game is over!",
      "It's all over!",
      "And that is the final turn!",
    ],
    update.line,
  );
  return [say(opening), say(resultSentence(state, update.line))];
}

function postgame(update: LiveUpdate, state: LiveState): Part[] {
  const opening = pick(
    ["Wrapping up:", "One last look:", "So, to sum it up:"],
    update.line,
  );
  const facts: string[] = [];
  if (state.biggestSwing) {
    const { side, amount, turn } = state.biggestSwing;
    facts.push(
      `The biggest swing was ${state[side]}'s ${amount} squares at turn ${turn}.`,
    );
  }
  if (state.leadChanges > 0)
    facts.push(
      `The lead changed hands ${plural(state.leadChanges, "time")} along the way.`,
    );
  if (state.longestLead) {
    const { side, turns } = state.longestLead;
    facts.push(`${state[side]} led for ${turns} turns in a row.`);
  }
  const parts = [say(`${opening} ${resultSentence(state, update.line)}`)];
  if (facts.length > 0) parts.push(say(pick(facts, update.line)));
  return parts;
}

const BUILD: Record<
  LiveUpdate["kind"],
  (update: LiveUpdate, state: LiveState) => Part[]
> = { pregame, start, play, final, postgame };

/**
 * One short update about `update`, in plain English, starting with its
 * energy tag. Uses only `update` and `state` (what has happened so far).
 */
export function describeUpdate(update: LiveUpdate, state: LiveState): string {
  const parts = BUILD[update.kind](update, state);

  // The swing's number always goes in, right after the opening. In a play
  // update with no new leader, the swing is already the headline.
  const swingIsHeadline =
    update.kind === "play" &&
    !update.comeback &&
    update.leadChanges.length === 0;
  if (update.swing && !swingIsHeadline)
    parts.splice(1, 0, say(swingSentence(update, state)));

  // The final and the wrap-up already give both scores with the result.
  if (update.showScore && update.kind !== "final" && update.kind !== "postgame")
    parts.push(say(scoreSentence(state, update.line)));

  const tag = ENERGY_TAGS[update.energy];
  const text = () => `${tag} ${parts.map((p) => p.text).join(" ")}`;
  // Keep it short: drop optional sentences, last first, until it fits.
  while (words(text()) > MAX_WORDS) {
    const drop = parts.findLastIndex((p) => p.optional);
    if (drop < 0) break;
    parts.splice(drop, 1);
  }
  return text();
}
