# Color Wars Cast: economics

## 1. What one viewer costs

Where the numbers come from: Langfuse project `My Project` (Langfuse Cloud, US region). It also holds my Module 5 traces, so I filtered by trace name `broadcast` and by session id. Session (broadcast) ids: Run A `b0a0f188-707a-4a6d-b4e8-2459d65be7a6` (trace `549807bd4b3c7e793268e40c88bbc8b9`), Run B `5a860167-1445-41a6-9e57-5a7f29baf61a` (trace `833ae4de9cdd2cfd46749383c333734e`), Run C `2169f359-b22c-4a30-b962-ad22416dff55` (trace `815608a8e9a1b55ab2c420b0e2761d90`, Fenrir again, on the deployed site).
Game: `r01-s73` (red `Bot 5` vs blue `Bot 8`, 1,167 turns, Bot 5 wins 648 to 228). Voice: `Fenrir` (Run A). Persona: `Blaze`. Model: `gemini-3.8-live`.

| Number                                           | Value   | Where I found it                                                              |
| ------------------------------------------------ | ------- | ----------------------------------------------------------------------------- |
| Lines in the broadcast                           | 19      | Langfuse: generations in the trace                                            |
| Cost per line (average)                          | $0.0096 | Langfuse: trace cost / lines = $0.1827 / 19                                   |
| Cost per game (one broadcast, about 2.4 minutes) | $0.1827 | Langfuse: the trace's total cost (the UI rounds it to $0.183)                 |
| Latency (update to first audio, average)         | 671 ms  | Langfuse: the generations' latency (start to completion start), 534 to 889 ms |
| Audio seconds per game                           | 142.9 s | Langfuse metadata `audioSeconds`, summed over the 19 lines                    |
| Cost per viewer-hour                             | $4.51   | Cost per game x (60 / game minutes) = $0.1827 x (60 / 2.43)                   |

Game minutes: 2.43, from the first update sent to the end of the last line, in Langfuse. So one viewer-hour is about 24.7 games.

Which part costs the most: text in, audio in, text out (thinking) or audio out?
Audio in, by far: 61% of the cost ($0.111 of $0.183). The model hears its own past lines again on every turn, so the input audio grows line by line: line 1 cost $0.0048 and line 19 cost $0.0149, three times as much. Audio out is 24% ($0.044), text in 11% ($0.020) and thinking 4% ($0.0075).

How I split it: Langfuse's `usageDetails` gives the tokens (37,080 audio in, 26,429 text in, 3,682 audio out, 1,663 thinking). I multiplied each by Google's list price per million tokens ($3.00 audio in, $0.75 text in, $12.00 audio out, $4.50 thinking). The input and output parts add up exactly to the `costDetails` Langfuse stores ($0.1311 in, $0.0517 out).

Two notes on these numbers:

- The cost is Google's paid list price, which the app sends to Langfuse with each line. A real service pays it.
- About 7% of the input tokens (4,715 in Run A) come without a text or audio split, and the app does not price them. At the audio rate they would add about $0.014 a game, so the true cost could be up to 8% higher.

## 2. Two voices or two personas

I compared: two voices, Fenrir (Run A) and Puck (Run B), on the same game (`r01-s73`), with the same persona (Blaze). Run C is a second Fenrir run of the same game, on the deployed site.

|                               | Option A: Fenrir                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Option B: Puck                                                                                                                                                                                                                                                                                                                                                |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cost per game                 | $0.1827 (Run C: $0.1895)                                                                                                                                                                                                                                                                                                                                                                                                                                                                | $0.2067                                                                                                                                                                                                                                                                                                                                                       |
| Cost per line                 | $0.0096 (19 lines); Run C $0.0095 (20 lines)                                                                                                                                                                                                                                                                                                                                                                                                                                            | $0.0103 (20 lines)                                                                                                                                                                                                                                                                                                                                            |
| Audio seconds per game        | 142.9 (Run C: 144.1)                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | 157.3                                                                                                                                                                                                                                                                                                                                                         |
| Latency (average)             | 671 ms (Run C: 768 ms)                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | 698 ms                                                                                                                                                                                                                                                                                                                                                        |
| Which sounded better, and why | Better, but not every time. Run A stuck to the facts and never hinted at the winner before the final; its weak spot was the quiet stretch, where six of its lines were about one square changing hands ("Yet another square changes hands"). Run C gave the bots nicknames ("Red Baron", "Blue Bomber"), but it hinted twice ("becoming unstoppable" at turn 459, "insurmountable lead" at turn 1092), called Bot 5 "undefeated" (its record has a loss) and the game a "championship". | Livelier words ("dogfight", "in the dying light") and longer excited lines (10.1 s against 7.1 s for calm ones). But it gave the result away: "almost insurmountable lead" seven lines before the final, "grind out this victory" four lines before it, "coasting to a historic victory" on the line just before it, and it called the game a "championship". |

Judged from the transcripts and timings in Langfuse. Nobody listened to the runs, so this says nothing about how the two voices sound.

Which is cheaper? Which is better? Is the better one worth its cost?
Fenrir was cheaper in both of its runs ($0.183 and $0.190 a game, against $0.207 for Puck, 8% to 12% less). All three runs spoke at the same pace, 2.5 to 2.7 words a second, but Fenrir's runs gave shorter answers (143 and 144 s of audio against 157 s), so they cost less. With three runs I cannot pin that on the voice; it could be chance. Spoilers do not separate the voices either: Puck named the victory before the final, and Fenrir also hinted at the winner in Run C. So I keep Fenrir as the cheaper default, and I would fix the spoiler hints in the persona (no "unstoppable" or "insurmountable" before the final), not by switching voices.

## 3. My price

Model (pick one): **per viewer**, sold as a pack of live-called games.

|                                       | Value                                                       |
| ------------------------------------- | ----------------------------------------------------------- |
| Price                                 | $4.99 per pack of 10 live-called games (about $0.50 a game) |
| Cost to serve that unit               | $1.83 (10 x $0.1827)                                        |
| Gross margin = (price - cost) / price | 63% = ($4.99 - $1.83) / $4.99                               |

How I worked out the cost of one unit:
One pack is 10 games, and one game costs $0.1827 in Langfuse (Run A, Fenrir), so 10 x $0.1827 = $1.83. With Puck's cost ($0.2067 a game) the pack would cost $2.07, and the margin would drop to 59%. A viewer who watches a full hour (about 24.7 games) uses about 2.5 packs: about $12.30 in sales against $4.51 in cost, the same 63%.

Why a customer would pay this price:
Bot authors and classmates want to rewatch the tournament's games with a hype caster calling the big moments. About 50 cents a game is less than a snack, and a pack is one checkout, not ten small card charges.

## 4. How the viewer sees the price

Pricing model: freemium, with free replays and the live voice sold per game in packs of 10. The board replay is free, because it makes no model call. The live voice commentator, with its captions, is the paid add-on, and the first live-called game is free to try. That free game costs us $0.18 per new viewer; I count it as a marketing cost, not in the gross margin.

On the pricing page:

> Watch every replay free. Add Blaze, our live voice commentator with captions, for $4.99 per 10 games (about 50 cents a game), and your first live-called game is on us.

## 5. One residual risk

The cost of a game is not fixed. Each line costs more than the one before, because the model hears all its earlier audio again (line 19 cost three times line 1). The same game also cost 13% more in Run B, from one extra line and longer answers, and 4% more in Run C, the same voice on the deployed site ($0.190 against $0.183). A longer game or a chattier persona could push the cost well above $0.18: at $0.274 a game (50% more), the pack costs $2.74 to serve and its margin falls from 63% to 45%.

What I would do: watch the cost per game in Langfuse every week, by trace name `broadcast`. Price on the expensive games, not the average. If the cost climbs, shorten the persona's answers or cap the lines per game before I change the price.
