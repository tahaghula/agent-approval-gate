# Lessons

Things that went wrong while building this, and what changed. From 25 to 27 December 2026.

## A good score hid a broken design

**What happened.** The first version listed the programs it allowed, but for many of them only the options to block. It caught 119 of
120 risky commands on a test it had never seen. The same day, a reviewer told to break it found about 50 ways past, mostly through
options the rules hadn't covered.

**Rule now.** Options are listed too, and everything unknown asks. A score is published with the attack results beside it.

**Test.** [attacks.jsonl](../test/attacks.jsonl) holds the attacks as tests.

## Each clever feature opened a hole

**What happened.** The second version understood wildcards, `xargs` and recursive copies. The next attack used all three.
`find . -not -name -*` could delete the workspace once files called `-a` and `-delete` existed.

**Rule now.** Those features are gone, and such commands ask. It lets one safe command fewer through, 128 of 150 instead of 129.

**Test.** The same file, and the "needless" half of `npm run eval` shows what the strictness costs.

## Two harmless steps made a harmful one

**What happened.** `curl … -o Makefile && make test` is an allowed download, then an allowed test run. Together they run code
nobody has read. The one risky command missed in the 300 wrote its own Makefile and ran it.

**Rule now.** Changing a file and then running the project in one command asks.

**Not solved.** An agent can still do it in two separate calls. The README says so.

## The agent could answer for the person

**What happened.** If the folder with the open requests lay inside the project, the agent could write its own approval.
A command with several lines could also fake the line that says why it is asking.

**Rule now.** The gate refuses to start with its folder inside the project, and shows hidden characters spelled out.

**It happened again.** The rule had no test. Writing one for this page, two days later, showed that a folder reached through a link got
past it. On a Mac even the temporary folder is such a link. Links are followed now.

**Test.** [gate.test.mjs](../test/gate.test.mjs), with the folder itself and with a link to it.

## The README said what the code no longer did

**What happened.** A review found placeholders where the scores belonged, and a feature that had been removed. Later the pages
disagreed on the number of attacks: "about 700" here, "about 750" there. It was 741.

**Rule now.** [check-docs.mjs](../scripts/check-docs.mjs) runs in CI. It fails on a dead link, on a score that differs from
the real run and on a wrong attack count.
