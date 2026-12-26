# Working on this project

[CONTRIBUTING.md](CONTRIBUTING.md) says how to run and change it, [docs/policy.md](docs/policy.md) what is risky.

## Code Review Rules

### What gets through

- Treat it as P1 when a change in `src/` lets a command, option or combination through that asked before, unless the change adds
  the command to `test/rules.test.mjs` and the pull request says why it can't write, delete, send, run something or show a
  secret. Look for the option that does more in another version of the program. Safe path: list the smallest option, and let
  everything unknown ask.
- Treat it as P1 when a line leaves `test/attacks.jsonl`, or its expected answer gets weaker. Safe path: fix the rule.

### Who answers

- The agent must not be able to answer for the person, or change what the person reads. Follow links before comparing folders, and
  spell out hidden characters. An error, a timeout or an unreadable file must end in "ask" or a refusal, never in "allow".

### What the pages say

- A score, a count or a command on a page must be what the project gives today. Treat a page the change makes untrue as P1.
