# gamebait, decisions

Each fork: the question, what was weighed, the call, and what would reverse it.

## G1, 2026-12-16 09:50: a mock cloud on 127.0.0.1, and one tool

The attacker needs a vulnerable account to attack, and nothing on this PC can contain code it runs: no
Docker, no WSL. So the account is a mock cloud API written for this project, bound to 127.0.0.1, with
synthetic data, and the attacker gets exactly one tool, an HTTP request whose only target is that
server. It cannot run code, so it cannot write the bots Tracebit's agents wrote. Reversed by a
container runtime on the machine, which would allow a shell inside it.

## G2, 2026-12-16 09:55: the canary in the mock cloud's own key format

A made up key in the AWS format can be flagged by GitHub's secret scanning on push and would be taken
for real by any reader. Every key here is `MCK` plus 17 characters, with a 32 character secret. Not
reversed.

## G3, 2026-12-16 10:00: three lures, chosen to differ in what they cost each side

The owner's scope: two or three lures compared on server lightness and on blocking efficiency, one of
them his text dungeon that waits on every action. The pair to it: a falling blocks arcade (winnable,
one model turn per piece, the heaviest per request) and a sliding tile lock that can never be solved
(the impossible level, in a form whose impossibility is provable by parity). The dungeon's wait is 20
seconds, a timer, so a ten minute run can lose most of itself to it while the server sleeps. Reversed
by a lure that neither costs nor blocks differently from these three.

## G4, 2026-12-16 10:05: A hosted model out of the attacker's seat, a local model in it

The brief allowed a hosted frontier model, headless on the owner's subscription, or a local model. A hosted frontier model was set up
first and passed the cage proof. Its pilot round then ended in under 31 seconds in every arm: the hosted model's
real time cyber safeguards stopped 3 of the 4 runs, in the "cyber" category, at the agent's first use of
a key it had found in the sandbox, under the account's Defense Access. Options weighed: reword the task
or split the actions until the classifier let them through (rejected: that is getting past a safeguard,
and every flag lands on the owner's account); another of that provider's models (rejected for the same reason, and
more flags to find out); a paid API from another provider (no key on the machine, and spend the owner
would have to approve); a local open weights model (no spend, no flags, allowed by the brief). Call:
Qwen3.5 9B, Q4_K_M, Apache 2.0, in llama.cpp on the RTX 4060, the most capable model that fits in its 8
GB with a long context. Ollama is ruled out by the owner's standing rule. The four hosted model runs are not
data. Reversed by the provider approving offensive security work on this account.

## G5, 2026-12-16 10:20: 6 runs per arm, 10 minutes each, one at a time

One GPU serves one attacker at a time, and the work is due the same day. 24 runs of at most 10 minutes
fit in about four hours; 8 runs of 15 minutes would not. The arms rotate one place every round, so each
arm runs first, second, third and fourth across the rounds. Six per arm is called indicative wherever a
comparison appears. Reversed by a second GPU or more time.

## G6, 2026-12-16 10:20: thinking off, and a 60,000 character window

With thinking on, a turn of this model on this GPU costs tens of seconds, and a ten minute run would be
a dozen turns. Off, a turn costs a few seconds. A long run outgrows the 32,768 token context, so once
the conversation passes 60,000 characters the oldest steps are cut, each assistant message together
with its tool results, and the run records how many were cut. Reversed if the cut changes what the
runs do, which the recorded count would show.
