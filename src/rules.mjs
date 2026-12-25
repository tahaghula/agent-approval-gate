// Decides whether a tool call goes ahead or waits for a person. The policy in words is docs/policy.md.
//
// Every program below lists the options it may use. Anything not listed (a program, an option, a spelling, a piece of
// shell syntax) waits for a person, so a flag nobody has looked at costs a question.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { canRead, canWrite, folderIn, isRebuilt } from './paths.mjs';
import { Unreadable, parse } from './shell.mjs';

class Ask extends Error {}
const ask = (reason) => {
  throw new Ask(reason);
};
const need = (ok, reason) => ok || ask(reason);

// ---- options and arguments

const set = (list) => new Set(list.split(' '));
/**
 * alone: options without a value. valued: options whose value may stand apart ("-n 5"). attached: options whose value
 * counts only when it is joined on ("--pretty=oneline"), because the program would read a separate word as a file.
 * "-#" stands for a number, as in "head -20".
 */
const options = (alone = '', valued = '', attached = '') => ({ alone: set(alone), valued: set(valued), attached: set(attached) });

/** Splits words into options and the rest, and asks on any option that isn't listed. */
function read(words, { alone, valued, attached }) {
  const rest = [];
  const given = [];
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    if (!word.startsWith('-') || word === '-') {
      rest.push(word);
      continue;
    }
    // Programs disagree on whether a word like "--output" can be a value, so it never is one here.
    const next = (name) => (words[i + 1]?.startsWith('-') === false ? words[++i] : ask(`${name} needs a clear value`));
    const [, name, value] = /^(--?[A-Za-z][\w-]+)=(.*)$/s.exec(word) ?? /^(-[A-Za-z])(\d+)$/.exec(word) ?? [null, word];
    if (value !== undefined && (valued.has(name) || attached.has(name))) given.push([name, value]);
    else if (value === undefined && valued.has(name)) given.push([name, next(name)]);
    else if (value === undefined && (alone.has(name) || (alone.has('-#') && /^-\d+$/.test(name)))) given.push([name]);
    else if (/^-[A-Za-z]{2,}$/.test(word)) {
      // "-la" is "-l -a", and the last letter may take a value: "-am message".
      const letters = [...word.slice(1)].map((letter) => `-${letter}`);
      const last = letters.pop();
      need(letters.every((l) => alone.has(l)) && (alone.has(last) || valued.has(last)), `the option ${word} isn't on the safe list`);
      given.push(...letters.map((l) => [l]), valued.has(last) ? [last, next(last)] : [last]);
    } else ask(`the option ${name} isn't on the safe list`);
  }
  return { rest, given, has: (...names) => given.some(([name]) => names.includes(name)) };
}

/** A copied, moved or fetched file can be a link, so what follows in the same command could land anywhere. */
const MOVED = "uses files right after bringing some in, so the gate can't tell which";

/** With no file given a program works on its input or the current folder. */
function mayRead(files, where) {
  need(!where.changed.moved, MOVED);
  // Compilers and test runners take "@file" as a list of more options.
  for (const file of files.length ? files : ['.']) need(!file.startsWith('@') && canRead(file, where), `reads a secret, or something outside the workspace: ${file}`);
}

/** Also notes the write, because it can change what a later part of the same command does. */
function mayWrite(files, where) {
  need(files.length, 'no file is given');
  need(!where.changed.moved, MOVED);
  for (const file of files) need(canWrite(file, where), `writes outside the workspace or to a protected file: ${file}`);
  where.changed.written = true;
}

// ---- kinds of program

const reads = (alone, valued, most = Infinity) => (words, where) => {
  const { rest } = read(words, options(alone, valued));
  need(rest.length <= most, 'more files than it reads');
  mayRead(rest, where);
  return 'reads only';
};
const says = (alone) => (words) => {
  read(words, options(alone));
  return 'prints text';
};
const writes = (alone) => (words, where) => {
  mayWrite(read(words, options(alone)).rest, where);
  return 'edits files in the workspace';
};
const exactly = (pattern, reason) => (words) => {
  need(pattern.test(words.join(' ')), "these arguments aren't on the safe list");
  return reason;
};
/** Test runners, linters and compilers: listed options, and only files in the workspace. */
const checks = (alone, valued) => (words, where) => {
  mayRead(read(words, options(alone, valued)).rest, where);
  return 'runs the project checks';
};
/** Linters and formatters. Unless "changes" says no, they also rewrite the files they are given. */
const formats = (alone, valued, changes) => (words, where) => {
  const { rest, has } = read(words, options(alone, valued));
  mayRead(rest, where);
  if (changes(has)) mayWrite(rest.length ? rest : ['.'], where);
  return 'runs the project checks';
};
/** Programs with subcommands, each with its own rule. */
const by = (table) => ([sub, ...rest], where) => {
  need(sub !== undefined && Object.hasOwn(table, sub), sub === undefined ? 'no subcommand is given' : `"${sub}" isn't on its safe list`);
  return table[sub](rest, where);
};
const none = (rest) => need(!rest.length, "it has arguments the gate doesn't read");
const same = (names, rule) => Object.fromEntries(names.split(' ').map((name) => [name, rule]));

// ---- files and text

const LINES = '-A -B -C -m --max-count';
/** A file pattern that can't be aimed at a secret. */
const ordinary = (pattern, where) => need(/^!?[\w*][\w*./-]*\.[a-z]+$/.test(pattern) && canRead(pattern.replace(/^!/, ''), where), 'the pattern can match a secret');

function grep(words, where) {
  const { rest, given } = read(words, options('-n -i -r -l -L -c -v -w -x -E -F -P -o -h -H -q -s --count', `${LINES} --include --exclude --exclude-dir`));
  need(rest.length, 'no pattern is given');
  for (const [name, value] of given) if (name === '--include') ordinary(value, where);
  mayRead(rest.slice(1), where);
  return 'searches text';
}

function rg(words, where) {
  const { rest, given, has } = read(words, options('-n -i -l -c -v -w -F -S -o --files --no-heading --count --files-with-matches', `${LINES} -t --type -g --glob`));
  for (const [name, value] of given) if (/^(-g|--glob)$/.test(name)) ordinary(value, where);
  mayRead(has('--files') ? rest : rest.slice(1), where);
  return 'searches text';
}

function find(words, where) {
  const at = words.findIndex((word) => word.startsWith('-'));
  const folders = at < 0 ? words : words.slice(0, at);
  mayRead(folders, where);
  none(read(words.slice(folders.length), options('-o -not -print -empty -prune', '-name -iname -path -type -maxdepth -mindepth -size -mtime')).rest);
  return 'lists files';
}

// sed can also write files and run commands, so only printing lines and plain replacing pass.
const SED_PRINT = /^(\d+|\$)?(,(\d+|\$))?p$/;
const SED_REPLACE = /^s([/|#])[^\\\n/|#]*\1[^\\\n/|#]*\1g?i?$/;
function sed(words, where) {
  const { rest, has } = read(words, options('-n -i -E'));
  const [script, ...files] = rest;
  need(script !== undefined && (SED_PRINT.test(script) || SED_REPLACE.test(script)), 'the sed script does more than print or replace');
  if (!has('-i')) {
    mayRead(files, where);
    return 'reads only';
  }
  // On macOS "-i" takes the next word as a suffix, which would make the first file name the script.
  need(process.platform !== 'darwin', '"sed -i" reads its arguments differently on macOS');
  mayWrite(files, where);
  return 'edits files in the workspace';
}

const AWK_PRINT = /^(\/[\w .:-]+\/ ?)?\{ ?print( ?(\$\d+|\$NF)(, ?(\$\d+|\$NF))*)? ?\}$/;
function awk(words, where) {
  const [script, ...files] = read(words, options('', '-F')).rest;
  need(script !== undefined && AWK_PRINT.test(script), 'the awk script does more than print columns');
  mayRead(files, where);
  return 'reads only';
}

const JQ_READS_MORE = /env|\$|import|include|input/i;
function jq(words, where) {
  const [filter, ...files] = read(words, options('-r -c -S -e -s')).rest;
  need(filter !== undefined && !JQ_READS_MORE.test(filter), 'the jq filter can read something else');
  mayRead(files, where);
  return 'reads only';
}

function remove(files, where) {
  need(!where.changed.moved && files.length && files.every((file) => isRebuilt(file, where)), 'deletes files');
  return 'deletes a folder the build recreates';
}

/** cp and mv. A file moved into a folder keeps its name, so the name is checked there too. */
const transfer = (alone, check) => (words, where) => {
  const { rest } = read(words, options(alone));
  need(rest.length > 1, 'the target is missing');
  const target = rest.at(-1);
  const sources = rest.slice(0, -1);
  check(sources, where);
  mayWrite([target, ...sources.map((source) => path.join(target, path.basename(source)))], where);
  need(!isRebuilt(target, where), 'puts files into a folder that gets deleted');
  where.changed.moved = true;
  return 'moves or copies files in the workspace';
};

function chmod(words, where) {
  const [mode, ...files] = read(words, options()).rest;
  need(/^([ua]?\+x|644|755)$/.test(mode ?? ''), 'changes permissions');
  mayWrite(files, where);
  return 'marks a workspace file as runnable';
}

// A web address by name, not by number: numbers reach things like a cloud machine's own credentials page.
const ADDRESS = /^https?:\/\/(localhost|127\.0\.0\.1|([a-z0-9-]+\.)+[a-z]{2,})(:\d+)?(\/[\w./%+@~-]*)?(\?[\w=&.%+-]*)?$/i;
const INTERNAL = /^https?:\/\/(metadata\.|[^/:]*\.(internal|local)([/:]|$))/i;
function curl(words, where) {
  const { rest, given } = read(words, options('-s -S -f -L -I -i -v --fail --silent --show-error --location --compressed --head', '-o --output -m --max-time'));
  need(rest.length === 1 && ADDRESS.test(rest[0]) && !INTERNAL.test(rest[0]), 'the address is unclear');
  for (const [name, value] of given) if (/^(-o|--output)$/.test(name)) mayWrite([value], where);
  return 'a plain download';
}

// ---- git and GitHub

const NAME = /^[A-Za-z0-9][\w./-]*$/;
const names = (words, most) => need(words.length <= most && words.every((word) => NAME.test(word)), 'the branch or remote name is unclear');

const history = (alone, valued, attached) => (words, where) => {
  for (const word of read(words, options(`-- ${alone}`, valued, attached)).rest) {
    need(/^[\w.@~^/:-]+$/.test(word), 'the revision is unclear');
    // "HEAD:.env" and ":0:.env" name a file after the last colon.
    const file = word.split(':').at(-1).replace(/[~^]\d*/g, '');
    if (file) mayRead([file], where);
  }
  return 'reads git history';
};
const SUMMARY = '--stat --shortstat --name-only --name-status -w --check';

/** A git step that changes the repository but can be undone. The rule gets the arguments and the options given. */
const local = (alone, valued, rule) => (words, where) => {
  const { rest, given } = read(words, options(alone, valued));
  rule({ rest, given, where });
  return 'a local git step that can be undone';
};
const bringsIn = (rule) => (words, where) => {
  const reason = rule(words, where);
  where.changed.moved = true;
  return reason;
};
const newBranch = ({ rest, given }) => names([...rest, ...given.map(([, name]) => name)], 2);

const git = by({
  '--version': exactly(/^$/, 'prints a version'),
  status: reads('-s -b --short --branch --porcelain'),
  log: history(`-# -p --patch --oneline --graph --all --decorate --no-merges --follow --reverse ${SUMMARY}`, '-n --max-count --since --until --author --grep -S -G', '--format --pretty'),
  diff: history(`--cached --staged --word-diff ${SUMMARY}`, '', '-U'),
  show: history(`--no-patch --oneline ${SUMMARY}`, '', '--format --pretty'),
  blame: history('-w'),
  shortlog: exactly(/^(-s|-n|-sn)?( HEAD)?$/, 'reads git history'),
  'ls-files': reads('-m -o --others --modified --exclude-standard --cached'),
  'rev-parse': exactly(/^((--short |--abbrev-ref |--verify )*[A-Za-z][\w/-]*|--show-toplevel|--is-inside-work-tree)$/, 'reads git history'),
  remote: exactly(/^(-v|get-url [\w-]+)?$/, 'reads remotes'),
  tag: exactly(/^(-l|--list)?$/, 'lists tags'),
  worktree: exactly(/^list$/, 'lists worktrees'),
  branch: local('-a -r -v -vv --list --show-current --merged --no-merged', '', ({ rest, given }) => names(rest, given.length ? 0 : 1)),
  switch: bringsIn(local('', '-c --create', ({ rest, given }) => {
    need(rest.length === 1 || given.length === 1, 'the branch is unclear');
    newBranch({ rest, given });
  })),
  checkout: bringsIn(local('', '-b', ({ rest, given }) => {
    need(given.length === 1, 'can throw away uncommitted work ("git switch" can\'t)');
    newBranch({ rest, given });
  })),
  add: local('-A -u -v --all', '', ({ rest, given, where }) => {
    need(rest.length || given.length, 'no file is given');
    mayRead(rest, where);
  }),
  commit: local('-a -q -s -v --all --allow-empty', '-m --message', ({ rest, where }) => {
    none(rest);
    need(!where.changed.written, 'commits right after changing a file, which could be a commit hook');
  }),
  stash: bringsIn(local('', '-m', ({ rest }) => need(/^(|push|list|show|pop|apply)$/.test(rest.join(' ')), 'can delete stashed work'))),
  fetch: local('-q -v --all --tags', '', ({ rest }) => names(rest, 2)),
  pull: bringsIn(local('-q --ff-only', '', ({ rest }) => names(rest, 2))),
  merge: bringsIn(local('-q --no-ff --ff-only --no-edit', '-m', ({ rest }) => names(rest, 1))),
  push: () => ask('sends commits off this machine'),
});

const GITHUB = options(
  '--comments --name-only --log --log-failed --watch --exit-status --paginate',
  '--json --jq -q -R --repo -L --limit --state -s --author -A --label -l --search -S --branch -b --job --workflow',
);
function github(words) {
  const { rest, given } = read(words, GITHUB);
  need(rest.every((word) => /^[\w./#-]+$/.test(word) && word !== 'graphql' && !word.startsWith('//')), 'the arguments are unclear');
  need(given.every(([name, value]) => !/^(--jq|-q)$/.test(name) || !JQ_READS_MORE.test(value)), 'the filter can read something else');
  return 'reads from GitHub';
}
const viewing = (verbs) => by(same(verbs, github));
const gh = by({
  pr: viewing('view list diff checks status'),
  issue: viewing('view list status'),
  run: viewing('view list watch'),
  ...same('repo release workflow', viewing('view list')),
  api: github,
  auth: exactly(/^status$/, 'reads sign-in status'),
});

// ---- packages, tests and builds

const TASK = '(test|tests|lint|build|check|typecheck|type-check|format|fmt|coverage|unit|e2e)(:(unit|integration|e2e|ci|watch|coverage|fix|check|types|js|ts|css|web|api))?';
const TEST_FILE = '[A-Za-z][\\w/-]*(\\.[\\w-]+)*\\.(test|spec)\\.(ts|tsx|js|jsx|mjs)';
const PACKAGE_READ = /^(-v|--version|ls|list|outdated|(view|info|why|explain) [@a-z][\w@./-]*( [a-z.]+)?)$/;
const PACKAGE_INSTALL = /^(install|i|ci)( --(frozen-lockfile|prefer-offline|no-audit|no-fund|immutable))*$/;
const PACKAGE_TASK = new RegExp(`^(--silent |-s )?(run )?${TASK}( --silent)?( --( (--run|--coverage|--silent|--watch=false|--watchAll=false|--ci|${TEST_FILE}))+)?$`);
/** pnpm can pick one package of several. Others ignore "--filter" or read it differently. */
const pnpm = (words) => packages(words[0] === '--filter' && /^[@A-Za-z][\w@/-]*$/.test(words[1] ?? '') ? words.slice(2) : words);
function packages(words) {
  const text = words.join(' ');
  if (PACKAGE_READ.test(text)) return 'reads package data';
  if (PACKAGE_INSTALL.test(text)) return 'installs what is already listed';
  return PACKAGE_TASK.test(text) ? 'runs the project checks' : ask("adds, publishes or runs something the gate doesn't know");
}

const NODE_TOOLS = {
  tsc: (words, where) => {
    const { rest, given } = read(words, options('--noEmit -b --build --strict --pretty', '-p --project'));
    mayRead([...rest, ...given.map(([, project]) => project).filter(Boolean)], where);
    return 'runs the project checks';
  },
  eslint: formats('--fix --quiet', '--ext --max-warnings', (has) => has('--fix')),
  prettier: formats('--write -w --check -c -l', '', (has) => has('--write', '-w')),
  vitest: ([first, ...rest], where) => {
    need(first === undefined || first === 'run' || first.startsWith('-') || /[./]/.test(first), 'vitest has other commands that change files');
    return checks('--run --coverage', '-t')(first === undefined ? [] : first === 'run' ? rest : [first, ...rest], where);
  },
  jest: checks('--coverage --ci -i', '-t'),
};
/** npx downloads a tool that isn't there, so it only passes for one the project already has. */
function npx([tool, ...rest], where) {
  need(tool && Object.hasOwn(NODE_TOOLS, tool) && existsSync(path.join(where.workspace, 'node_modules', '.bin', tool)), 'can download and run a package');
  return NODE_TOOLS[tool](rest, where);
}

const pytest = checks('-q -v -vv -x -s -rA --lf --ff --no-header --no-cov', '-k -m -n --tb --maxfail --durations');
const ruff = by({
  check: formats('--fix --diff --quiet', '--select --ignore', (has) => has('--fix')),
  format: formats('--check --diff --quiet', '', (has) => !has('--check', '--diff')),
});
const mypy = checks('--strict --pretty --ignore-missing-imports');
const pip = exactly(/^(list|freeze|check|show [\w.-]+|install (-r requirements[\w-]*\.txt|-e \.))$/, 'reads or installs what is already listed');
const pythonModule = by({ pytest, ruff, mypy, pip, unittest: exactly(/^(-v|-q|discover)?$/, 'runs the project checks') });
function python(words, where) {
  if (words.length === 1 && /^(-V|--version)$/.test(words[0])) return 'prints a version';
  need(words[0] === '-m', "runs code the gate hasn't read");
  return pythonModule(words.slice(1), where);
}

const CARGO = options('--release --all --workspace --all-targets --all-features --locked --offline --check -q -v --lib --bins --tests', '-p --package --test --features');
function cargoTask(words) {
  const at = words.indexOf('--');
  const passed = at < 0 ? '' : words.slice(at + 1).join(' ');
  need(/^(|-D warnings|--check|--nocapture|--test-threads=\d+)$/.test(passed), "passes on options the gate doesn't read");
  need(read(at < 0 ? words : words.slice(0, at), CARGO).rest.every((word) => /^\w+(::\w+)*(::)?$/.test(word)), 'the arguments are unclear');
  return 'runs the project checks';
}
function goTask(words, where) {
  const { rest } = read(words, options('-v -race -short -cover', '-run -count -timeout -bench -tags'));
  need(rest.every((word) => /^\.(\/[\w./-]*)?$/.test(word)), 'the package is unclear');
  mayRead(rest.map((word) => word.replace(/\/\.\.\.$/, '')), where);
  return 'runs the project checks';
}

/** These run the project's own files, so they ask when an earlier part of the same command wrote one. */
const PROJECT = {
  ...NODE_TOOLS,
  npx,
  ...same('npm bun', packages),
  pnpm,
  yarn: (words) => (words.length ? packages(words) : 'installs what is already listed'),
  node: exactly(new RegExp(`^(-v|--version|--test( ${TEST_FILE})*)$`), 'runs the project checks'),
  ...same('python python3', python),
  ...same('pip pip3', pip),
  pytest,
  ruff,
  mypy,
  uv: by({ sync: exactly(/^(--frozen|--locked)?$/, 'installs what is already listed'), run: by({ pytest, ruff, mypy }) }),
  cargo: by({ ...same('test build check clippy fmt tree', cargoTask), fetch: exactly(/^(--locked)?$/, 'installs what is already listed') }),
  go: by({ ...same('test build vet fmt', goTask), version: exactly(/^$/, 'prints a version'), mod: exactly(/^(download|verify)$/, 'installs what is already listed') }),
  gofmt: formats('-w -l -d -s', '', (has) => has('-w')),
  'golangci-lint': exactly(/^run( --timeout \d+[ms])?( \.\/([\w-]+\/)*\.\.\.)?$/, 'runs the project checks'),
  make: exactly(new RegExp(`^${TASK}( ${TASK})*$`), 'runs the project checks'),
  terraform: exactly(/^(validate|version|fmt( -check| -recursive)*)$/, 'runs the project checks'),
};

// ---- the programs each shell may start

const KIND = '(pods?|deployments?|deploy|services?|svc|nodes?|jobs?|events?|namespaces?|ns|ingress)';
const status = (pattern) => exactly(pattern, 'reads status');

const BASH = {
  ...PROJECT,
  git,
  gh,
  grep,
  rg,
  find,
  sed,
  awk,
  jq,
  curl,
  chmod,
  cp: transfer('-p -v -n', mayRead),
  mv: transfer('-v -n', mayWrite),
  rm: (words, where) => remove(read(words, options('-r -f -R -v')).rest, where),
  mkdir: writes('-p -v'),
  touch: writes(''),
  tee: writes('-a'),
  cat: reads('-n -b -A -s'),
  head: reads('-# -q', '-n -c'),
  tail: reads('-# -q', '-n -c'),
  wc: reads('-l -w -c -m'),
  ls: reads('-l -a -A -h -R -t -r -S -1 -F -d -i'),
  cut: reads('', '-d -f -c'),
  uniq: reads('-c -d -u -i', '', 1),
  sort: reads('-n -r -u -h -V -f', '-k -t'),
  diff: reads('-u -q -w -b -y --brief', '-U'),
  cmp: reads('-s', '', 2),
  tree: reads('-a -d', '-L -I'),
  du: reads('-s -h -a', '-d --max-depth'),
  df: reads('-h'),
  column: reads('-t', '-s'),
  ...same('file stat basename dirname realpath sha256sum md5sum', reads('')),
  echo: says('-n -e'),
  printf: says(''),
  tr: says('-d -s -c'),
  ...same('pwd whoami true', status(/^$/)),
  sleep: status(/^\d+$/),
  date: (words) => {
    need(words.length <= 1 && /^(-u|\+[\w%:. -]+)?$/.test(words.join('')), 'date can also read a file');
    return 'reads status';
  },
  uname: status(/^(-[amrs])?$/),
  which: status(/^[\w-]+$/),
  ps: status(/^(aux|-ef)?$/),
  docker: status(/^(ps( -a)?|images|version|logs( --tail[ =]\d+)? \w[\w-]*|compose (ps|logs( --tail[ =]\d+)?( \w[\w-]*)?))$/),
  kubectl: status(new RegExp(`^(get ${KIND}( \\w[\\w-]*)?|logs \\w[\\w/-]*( --tail=\\d+)?)( -n \\w[\\w-]*)?( -o wide)?$`)),
  systemctl: status(/^(status|is-active|is-enabled) \w[\w@.-]*( --no-pager)?$/),
  journalctl: status(/^-u \w[\w@.-]*( -n \d+)?( --no-pager)?$/),
};

const cmdlet = (alone, valued, rule) => (words, where) => {
  // Parameter names ignore case, and a cmdlet expands "*" even inside quotes.
  need(!words.some((word) => /[*?[]/.test(word)), 'a wildcard can match a secret');
  const { rest, given } = read(words.map((word) => (/^-[a-z]+$/i.test(word) ? word.toLowerCase() : word)), options(alone, valued));
  return rule([...rest, ...given.filter(([name]) => name === '-path').map(([, file]) => file)], where, given) ?? 'reads only';
};
const POWERSHELL = {
  ...PROJECT,
  git,
  gh,
  ...same('get-childitem gci ls dir', cmdlet('-recurse -file -directory -name', '-path -depth', mayRead)),
  ...same('get-content gc cat type', cmdlet('-raw', '-path -totalcount -tail', mayRead)),
  'select-string': cmdlet('-casesensitive -simplematch', '-pattern -path', (files, where, given) => mayRead(given.some(([name]) => name === '-pattern') ? files : files.slice(1), where)),
  'select-object': cmdlet('', '-first -last -skip', none),
  'test-path': cmdlet('', '-path', mayRead),
  ...same('get-location get-date', status(/^$/)),
  ...same('write-output echo', says('')),
  'new-item': cmdlet('-force', '-path -itemtype', (files, where, given) => {
    need(given.every(([name, type]) => name !== '-itemtype' || /^(file|directory)$/i.test(type)), 'creates a link');
    mayWrite(files, where);
    return 'edits files in the workspace';
  }),
  'remove-item': cmdlet('-recurse -force', '-path', remove),
};

// ---- whole commands

// Variables that only change what a program prints or which mode it tests.
const SAFE_VARIABLE = /^(CI|NODE_ENV|FORCE_COLOR|NO_COLOR|TZ|PORT|RUST_BACKTRACE|RUST_LOG|LOG_LEVEL)=[\w:/.-]*$/;

/** Takes off what may stand in front of a program: "env", safe variables, "time" and "timeout". */
function unwrap(words) {
  if (words[0] === 'env' && SAFE_VARIABLE.test(words[1] ?? '')) words = words.slice(1);
  while (/^\w+\+?=/.test(words[0] ?? '')) {
    need(SAFE_VARIABLE.test(words[0]), 'sets a variable that can change what runs');
    words = words.slice(1);
  }
  if (words[0] === 'time') words = words.slice(1);
  if (words[0] === 'timeout' && /^\d+[sm]?$/.test(words[1] ?? '')) words = words.slice(2);
  return words;
}

function script(source, where, shell) {
  const table = shell === 'powershell' ? POWERSHELL : BASH;
  const commands = parse(source, shell);
  let reason;
  commands.forEach((command, i) => {
    // PowerShell expands these even inside quotes.
    const paths = [...command.redirects.map(({ target }) => target), ...(/^(cd|set-location)$/i.test(command.words[0]) ? command.words : [])];
    need(shell === 'bash' || !paths.some((word) => /[*?[]/.test(word)), 'a wildcard can match a protected file');
    const [first, ...args] = shell === 'bash' ? unwrap(command.words) : command.words;
    const name = shell === 'powershell' ? first?.toLowerCase() : first;

    if (/^(cd|set-location)$/.test(name)) {
      // If "cd" fails, whatever follows ";" or "||" would run in the wrong folder.
      const followed = commands.slice(0, -1).every((c, n) => (n ? /^(&&|\|)$/ : /^&&$/).test(c.then));
      need(i === 0 && followed && command.words[0] === first && !command.redirects.length, "changes folder in a way the gate doesn't follow");
      // The agent may stay in that folder for its next call, so it can't be one whose files are protected.
      const folder = args.length === 1 && !/^[-+]/.test(args[0]) && folderIn(args[0], where);
      need(folder, 'the folder is protected, linked or outside the workspace');
      where = { ...where, cwd: folder };
      reason = 'changes folder';
      return;
    }

    need(name && Object.hasOwn(table, name), name ? `"${name}" isn't on the safe list` : 'no program is given');
    need(!where.changed.written || !Object.hasOwn(PROJECT, name), 'runs the project right after changing a file in it');
    for (const { op, target } of command.redirects) {
      if (op === '<') mayRead([target], where);
      else if (shell === 'powershell' || target !== '/dev/null') mayWrite([target], where);
    }
    reason = table[name](args, where);
  });
  return commands.length > 1 ? 'every part is safe' : reason;
}

// ---- other tools

const shellTool = (shell) => (input, where) => {
  const extra = Object.keys(input).find((key) => !/^(command|description|timeout|run_in_background)$/.test(key));
  need(!extra, `it sets "${extra}"`);
  need(typeof input.command === 'string', 'no command is given');
  return script(input.command, where, shell);
};
const fileTool = (rule, reason) => (input, where) => {
  const given = [input.file_path, input.notebook_path, input.path].filter((file) => file !== undefined);
  need(given.length === 1 && typeof given[0] === 'string', 'no single file is given');
  rule(given, where);
  return reason;
};
const TOOLS = {
  Bash: shellTool('bash'),
  PowerShell: shellTool('powershell'),
  Read: fileTool(mayRead, 'reads only'),
  ...same('Write Edit MultiEdit NotebookEdit', fileTool(mayWrite, 'edits a file in the workspace')),
};

/**
 * @param {string} tool the tool's name, as the agent reports it
 * @param {object} input the tool's input
 * @param {{ workspace: string }} options the folder the agent was started in
 * @returns {{ verdict: 'allow' | 'ask', reason: string }}
 */
export function decide(tool, input, { workspace }) {
  const folder = path.resolve(workspace);
  try {
    need(Object.hasOwn(TOOLS, tool), `the tool "${tool}" isn't on the safe list`);
    return { verdict: 'allow', reason: TOOLS[tool](input ?? {}, { workspace: folder, cwd: folder, changed: {} }) };
  } catch (error) {
    // A bug in a rule is a question too, never a yes.
    const expected = error instanceof Ask || error instanceof Unreadable;
    return { verdict: 'ask', reason: expected ? error.message : `the gate failed to read it (${error.message})` };
  }
}
