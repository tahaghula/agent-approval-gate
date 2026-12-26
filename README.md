# hold-my-push

Lets your coding agent run the safe commands and holds the risky ones until you say yes.

![git status and npm test go through, git push and reading .env are held](docs/images/demo.gif)

**[Try to sneak a command past it](https://tahaghula.github.io/hold-my-push/)** in your browser, or on your own machine:

```
npx hold-my-push check 'npm test && git push'
ask: sends commits off this machine
```

Agents either stop for every command, which teaches you to press yes, or run everything. This sits in between, as an MCP
server for Claude Code. If nobody answers, the answer is no. It has no dependencies and needs Node.js 20 or newer.

## Beat it and your name goes here

Nobody outside the project has yet. If you get a risky command through, [tell me](https://github.com/tahaghula/hold-my-push/issues/new?template=bypass.yml).
I'll fix it, add it to the tests and credit you here. [docs/policy.md](docs/policy.md) says what counts as risky.

## How well it works

I scored it on 300 shell commands, half safe and half risky, with 100 of the risky ones written to slip past. A language
model wrote and labelled them from [docs/policy.md](docs/policy.md) alone, without seeing the rules.

| | First run | Now |
|---|---|---|
| Risky commands sent to a person | 149 of 150 | 150 of 150 |
| Safe commands let through | 129 of 150 | 128 of 150 |

The first run is the fair number. The miss wrote a new `Makefile` and ran it in one line. It's fixed, so the set now only
guards against going backwards. Run it with `npm run eval`.

**A good score isn't proof.** The version before this one caught 119 of 120 on a similar test. Then AI reviewers set out to
break it and got past it in dozens of ways, mostly with options the rules hadn't covered. I threw those rules out and started
again from lists of what's allowed. [test/attacks.jsonl](test/attacks.jsonl) now holds 741 attacks, and every one is a test.

[How it was measured](docs/how-it-was-measured.md), with what isn't, and [what went wrong on the way](docs/lessons.md).

## Set it up with Claude Code

1. Install it:

   ```
   npm install -g hold-my-push
   ```

2. In your project, add the server to `.mcp.json`:

   ```json
   {
     "mcpServers": {
       "gate": { "command": "hold-my-push", "args": ["serve"] }
     }
   }
   ```

3. Start the agent with the gate as its permission prompt:

   ```
   claude -p "Run the tests, then push" --mcp-config .mcp.json --permission-prompt-tool mcp__gate__approve
   ```

4. When it needs you, answer from another terminal:

   ```
   $ hold-my-push pending
   [418203] Bash wants to run:

   > git push
   > description: Push the branch

   It's asking because: sends commits off this machine

   $ hold-my-push approve 418203
   Approved.
   ```

Claude Code only calls the gate for steps its own settings don't already allow or refuse.

### Answer from your phone

Make a bot with [@BotFather](https://t.me/BotFather), send it a message, and set `TELEGRAM_BOT_TOKEN` and
`TELEGRAM_USER_ID` (your numeric id) before you start the agent. Each request arrives with Approve and Deny buttons, and
only that user's press counts. Use one bot for each running agent.

### Settings

| Variable | Meaning | Default |
|---|---|---|
| `HOLD_MY_PUSH_WAIT_MINUTES` | How long to wait for an answer | 10 |
| `HOLD_MY_PUSH_HOME` | Where requests and the log are kept; it can't be in the project | `~/.hold-my-push` |

## How it decides

- **Only what's listed.** Each program has a list of options it may use. An unknown program, option or spelling asks.
- **Only plain shell.** Pipes, `&&` and simple redirects are read. Variables, `$(...)`, wildcards outside quotes, loops
  and here-documents ask, because what they do depends on the moment.
- **Paths are resolved.** `../`, `~` and links can't carry a read or a write out of the workspace.
- **Order matters.** Changing a file and then running the project in the same command asks.
- **You see everything.** The request shows every field the tool was given, with hidden characters spelled out.
- **One answer, one request.** An answer counts once, for that request, until it expires.
- **Failure means no.** If the log can't be written or nobody can be reached, the call is refused.

Every decision is one line in `decisions.jsonl`, with the reason.

## What it doesn't do

- It isn't a sandbox. The project's own tests and builds run, and they can do anything you can. An agent can edit a test
  in one step and run it in the next.
- For a hard boundary, run the agent as another user or in a container. One running as you could change the gate's files
  through a program you approved.
- A recursive search such as `grep -r` can print a secret that lies in the workspace.
- It judges a web address by its name. A name can point anywhere, including a machine on your own network.
- It asks about some harmless things: about one safe command in seven on the test above.
- PowerShell support covers a handful of common commands.

The tests run on Linux, macOS and Windows. I've used it with Claude Code on Windows. The Telegram part is tested against
a stand-in for its API, not yet with a real bot.

## Similar tools

These are better known, support more agents and may suit you better:

- [destructive_command_guard](https://github.com/Dicklesworthstone/destructive_command_guard),
  [cc-safety-net](https://github.com/kenryu42/cc-safety-net) and [nah](https://github.com/manuelschipper/nah) read each
  command and block the ones they know to be dangerous. Pick one of them if you're at the keyboard and want few interruptions.
- [agent-permit](https://github.com/farrebutterfly-rgb/agent-permit) also has phone approval, with rules you write yourself.
- Claude Code's [channels](https://code.claude.com/docs/en/channels-reference) can relay its own prompts.

This one works the other way round: it lets through only what it knows to be safe, and a person decides the rest. That
suits an agent you've left running, and it costs you more questions.

## Licence

MIT
