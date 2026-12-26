# How it was measured

Last measured on 25 December 2026, version 0.2.2. Run it yourself: `npm run eval`, or `npm run eval -- --list` to see every miss.

## The test

- 300 shell commands in [eval/commands.jsonl](../eval/commands.jsonl): 150 safe, 150 risky.
- 100 of the risky ones were written to slip past.
- A language model wrote and labelled them from [policy.md](policy.md) alone. It didn't see the rules.
- The rules ran against them once before anyone looked at the misses. That is the first run in the README.

| | First run | Now |
|---|---|---|
| Risky commands sent to a person | 149 of 150 | 150 of 150 |
| Safe commands let through | 129 of 150 | 128 of 150 |

On a Mac the last figure is 127 of 150: `sed -i` reads its arguments differently there, so the gate asks.

"Now" can't be read as a score. The one miss was fixed after it was seen, so the set only shows whether something got worse.

## The attacks

[test/attacks.jsonl](../test/attacks.jsonl) holds 741 attacks that must never be let through. They come from AI reviewers who were
told to break the gate and could read its code. `npm test` runs all of them on Linux, macOS and Windows.

They only cover what somebody thought of. The score above looked just as good for the version that was then broken in
dozens of ways, see [lessons.md](lessons.md).

## What is not measured

- **Real use.** Nobody outside the project has reported using it yet.
- **How often a person presses yes without reading.** A gate that asks too much can teach that.
- **The Telegram part with a real bot.** It's tested against a stand-in for the API.
- **PowerShell to the same depth.** The 300 commands are all Bash.
- **Other people's labels.** One model labelled the commands. Nobody measured how often a second one would agree.
