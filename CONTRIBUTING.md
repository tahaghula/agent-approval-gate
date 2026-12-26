# Contributing

## The most useful thing you can do

Find a risky command it lets through, or an everyday safe one it holds. Both have
[a short form](https://github.com/tahaghula/hold-my-push/issues/new/choose). [docs/policy.md](docs/policy.md) decides which is which.

## Changing the code

You need Node.js 20 or newer. There's nothing to install.

```
npm test        # everything, including the attacks that must be held
npm run eval    # how many safe commands get through
npm run docs    # links, scores and counts on the pages match the project
```

- The rules are in `src/rules.mjs`. Each program lists the options it may use. To let something new through, add the
  smallest option or pattern that covers it, and look up what else that option can do in every version people run.
- Add the command to `test/rules.test.mjs`. If it was a bypass, add it to `test/attacks.jsonl` as well.
- A change that lets more through needs a sentence on why it can't write, delete, send, run something or show a secret.
- No new dependencies.
