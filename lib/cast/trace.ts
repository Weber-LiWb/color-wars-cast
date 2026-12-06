// Module 6, Step 4: send each commentator line to Langfuse, so you can see
// what the commentator costs. The app calls traceLine() on the server after
// every line, with its tokens, cost and timing in `line`, and sends (flushes)
// to Langfuse after it.
//
// In Langfuse: one broadcast is one trace (named "broadcast"), and its own
// session. Each line is one "commentary-line" generation in that trace, with
// the model, tokens, cost, latency and who said it.
// The rules are in specs/module-6/spec.md, section 3.
import { propagateAttributes, startObservation } from "@langfuse/tracing";
import { isLangfuseConfigured, traceParent } from "@/lib/ai/langfuse";
import type { TracedLine } from "@/lib/live/report";

export async function traceLine(line: TracedLine): Promise<void> {
  // No keys: send nothing. The app still logs the line ([ai_calls]).
  if (!isLangfuseConfigured()) return;

  // The same id gives the same trace, so every line of a broadcast lands in
  // one trace even though each line comes in its own request.
  const parentSpanContext = await traceParent(line.broadcastId);

  propagateAttributes(
    { sessionId: line.broadcastId, traceName: "broadcast" },
    () => {
      const generation = startObservation(
        "commentary-line",
        {
          model: line.model,
          input: line.update,
          output: line.transcript,
          // Langfuse shows startTime to completionStartTime as the latency.
          ...(line.firstAudioAt !== null
            ? { completionStartTime: new Date(line.firstAudioAt) }
            : {}),
          usageDetails: line.tokens,
          // Langfuse has no price for this model, so it uses this cost.
          costDetails: line.cost,
          metadata: {
            gameId: line.gameId,
            line: line.line,
            energy: line.energy,
            persona: line.persona,
            voice: line.voice,
            latencyMs: line.latencyMs,
            audioSeconds: line.audioSeconds,
          },
        },
        {
          asType: "generation",
          startTime: new Date(line.sentAt),
          parentSpanContext,
        },
      );
      generation.end(new Date(line.endedAt));
    },
  );
}
