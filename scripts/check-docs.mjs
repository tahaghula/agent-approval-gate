// Fails when a page and the project disagree: dead links, a wrong attack count, scores that differ from the real run.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim().split('\n');
const read = (file) => readFileSync(path.join(root, file), 'utf8');
const problems = [];

const anchors = (text) => [...text.replace(/^```[\s\S]*?^```/gm, '').matchAll(/^#+ (.+)$/gm)]
  .map((m) => m[1].toLowerCase().replace(/[^\w\- ]/g, '').replaceAll(' ', '-'));
const pages = git('ls-files', '--cached', '--others', '--exclude-standard', '*.md');
for (const page of pages) {
  const text = read(page);
  for (const [, link] of text.matchAll(/\]\((?!https?:|mailto:)([^)\s]+)\)/g)) {
    const [file, anchor] = link.split('#');
    const target = file ? path.posix.join(path.posix.dirname(page), file) : page;
    if (!existsSync(path.join(root, target))) problems.push(`${page}: no such file: ${link}`);
    else if (anchor && !anchors(read(target)).includes(anchor)) problems.push(`${page}: no such heading: ${link}`);
  }
}

const attacks = read('test/attacks.jsonl').trim().split('\n').length;
let counted = 0;
for (const page of pages) {
  for (const [, n] of read(page).matchAll(/([\d,]+) attacks/g)) {
    counted++;
    if (Number(n.replaceAll(',', '')) !== attacks) problems.push(`${page}: says ${n} attacks, there are ${attacks}`);
  }
}
if (!counted) problems.push('no page says how many attacks there are');

// With --list, as the measurement page tells people to run it.
const run = execFileSync(process.execPath, ['eval/run.mjs', '--list'], { cwd: root, encoding: 'utf8' });
const real = [...run.matchAll(/: +(\d+ of \d+)/g)].map((m) => m[1]);
for (const page of ['README.md', 'docs/how-it-was-measured.md']) {
  const rows = [...read(page).matchAll(/^\| (?:Risky|Safe) commands .*\| (\d+ of \d+) \|$/gm)].map((m) => m[1]);
  if (process.platform === 'darwin') rows[1] = /On a Mac the last figure is (\d+ of \d+)/.exec(read('docs/how-it-was-measured.md'))?.[1];
  if (rows.join() !== real.join()) problems.push(`${page}: the "Now" column says ${rows.join(', ')}, the run says ${real.join(', ')}`);
}

console.log(problems.length ? problems.join('\n') : `${pages.length} pages agree with the project`);
process.exitCode = problems.length ? 1 : 0;
