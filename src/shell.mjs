// Reads the small part of shell syntax whose meaning is the same everywhere: words, quotes, pipes, && || ; and simple
// redirects. Everything else (variables, substitution, braces, escapes, here-documents) is refused, never guessed.

export class Unreadable extends Error {}

const REFUSED = { bash: /[$`\\(){}!*?[]/, powershell: /[$`(){}@,%*?[\]^#]/ };
// In bash a backslash inside double quotes only matters in front of these characters.
const REFUSED_IN_QUOTES = { bash: /[$`]|\\([$`"\\\n]|$)/, powershell: /[$`]/ };
const SYNTAX = "it uses shell syntax the gate doesn't read";

/**
 * @returns {{ words: string[], redirects: { op: string, target: string }[], then: string }[]}
 *   one entry for each command; "then" is the operator that follows it
 */
export function parse(source, shell = 'bash') {
  // Carriage returns, smart quotes and lookalike letters can make a command read differently from how it runs.
  if (!/^[\t\n\x20-\x7e]*$/.test(source)) throw new Unreadable('it has unusual characters');
  const commands = [];
  let current = { words: [], redirects: [], then: '' };
  let word = null;
  let redirect = null;

  const endWord = () => {
    if (word === null) return;
    if (redirect) current.redirects.push({ op: redirect, target: word });
    else current.words.push(word);
    word = redirect = null;
  };
  const endCommand = (then) => {
    endWord();
    if (redirect || !current.words.length) throw new Unreadable('a part of it is missing');
    commands.push({ ...current, then });
    current = { words: [], redirects: [], then: '' };
  };

  let i = 0;
  while (i < source.length) {
    const c = source[i];
    const rest = source.slice(i);
    if (c === "'" || c === '"') {
      const end = source.indexOf(c, i + 1);
      const text = source.slice(i + 1, end);
      if (end < 0) throw new Unreadable("a quote isn't closed");
      if (c === '"' && REFUSED_IN_QUOTES[shell].test(text)) throw new Unreadable(SYNTAX);
      // PowerShell splits or drops arguments when quotes touch other text, are empty, hold double quotes or end in "\".
      if (shell === 'powershell' && (word !== null || !/^[^"]*[^"\\]$/.test(text) || /^[^\s;|]/.test(source.slice(end + 1)))) throw new Unreadable(SYNTAX);
      word = (word ?? '') + text;
      i = end + 1;
    } else if (c === ' ' || c === '\t') {
      endWord();
      i++;
    } else if (word === null && shell === 'bash' && /^2>&1(?=[\s;|]|$)/.test(rest)) {
      i += 4;
    } else if (word === null && /^[12]>/.test(rest)) {
      i++; // the stream number; the redirect itself comes next
    } else if (/^(&&|\|\||;|\||\n)/.test(rest)) {
      const [op] = /^(&&|\|\||;|\||\n)/.exec(rest);
      const blank = op === '\n' && word === null && !redirect && !current.words.length;
      if (!blank) endCommand(op);
      i += op.length;
    } else if (/^[<>&]/.test(rest)) {
      const op = /^(>&2(?=[\s;|]|$)|&>|>>|>|<)(?![<>&(|])/.exec(rest)?.[0];
      endWord();
      if (!op || redirect) throw new Unreadable(SYNTAX);
      if (op !== '>&2') redirect = op;
      i += op.length;
    } else if (word === null && c === '#') {
      i += rest.includes('\n') ? rest.indexOf('\n') : rest.length;
    } else if (REFUSED[shell].test(c) || (word === null && c === '=')) {
      throw new Unreadable(SYNTAX);
    } else {
      word = (word ?? '') + c;
      i++;
    }
  }
  if (word !== null || redirect || current.words.length || !commands.length) endCommand('');
  if (/^(&&|\|\||\|)$/.test(commands.at(-1).then)) throw new Unreadable('a part of it is missing');
  return commands;
}
