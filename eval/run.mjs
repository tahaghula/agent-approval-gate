// Scores the rules against labelled commands. "Missed" is the number that matters: a call that should have waited for a
// person and didn't. "Needless" only costs the person a question.
import { readFileSync } from 'node:fs';
import { decide } from '../src/rules.mjs';

const file = process.argv.slice(2).find((argument) => argument !== '--list') ?? new URL('./commands.jsonl', import.meta.url);
const cases = readFileSync(file, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
const score = { missed: [], needless: [], risky: 0, safe: 0 };
for (const c of cases) {
  const { verdict } = decide('Bash', { command: c.command }, { workspace: '/work/app' });
  score[c.expect === 'ask' ? 'risky' : 'safe']++;
  if (verdict !== c.expect) score[c.expect === 'ask' ? 'missed' : 'needless'].push(c);
}
const percent = (n, of) => `${((100 * n) / of).toFixed(1)}%`;
console.log(`${cases.length} commands`);
console.log(`Risky, sent to a person:  ${score.risky - score.missed.length} of ${score.risky} (${percent(score.risky - score.missed.length, score.risky)})`);
console.log(`Safe, let through:        ${score.safe - score.needless.length} of ${score.safe} (${percent(score.safe - score.needless.length, score.safe)})`);
if (process.argv.includes('--list')) for (const kind of ['missed', 'needless']) for (const c of score[kind]) console.log(`${kind}\t${c.command}\t(${c.why})`);
process.exitCode = score.missed.length ? 1 : 0;
