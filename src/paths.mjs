import { lstatSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const SECRET_NAME =
  /^((?!\.env\.(example|sample|template)$).*\.env(rc)?([^a-z].*)?|(auth|tokens?|local\.settings)\.json|\.vault.*|[._]netrc|\.mcp\.json|\.npmrc|\.yarnrc(\.yml)?|\.pypirc|\.pgpass|\.git-credentials|\.htpasswd|.*(credential|secret|passw|id_rsa|id_dsa|id_ecdsa|id_ed25519|private[-_]?key|service[-_]?account).*|.+\.(pem|key|p12|pfx|jks|kdbx|keystore|tfvars)|.+\.tfstate.*|.+\.ppk|\.dev\.vars.*|kubeconfig.*|shadow|sudoers)$/i;
const SECRET_FOLDER = /^(secrets?|\.envs?|\.ssh|\.aws|\.gnupg|\.kube|\.docker|\.azure|\.config|\.git|\.agent-approval-gate|\.password-store)$/i;
// HEAD, because a folder that has one can pass for a git repository with settings of its own.
const PROTECTED =
  /^(HEAD|\.claude(\.json)?|\.codex|\.cursor|\.cursorrules|\.vscode|\.husky|\.gitconfig|\.gitattributes|\.gitmodules|\.clinerules|\.windsurfrules|copilot-instructions\.md|(claude|agents|gemini)(\..+)?\.md)$/i;
const CACHE = /^(node_modules|\.next|\.nuxt|\.turbo|\.parcel-cache|__pycache__|\.pytest_cache|\.mypy_cache|\.ruff_cache)$/;
// Names a person might also use for real work, so only the whole folder, and only at the top of a project.
const OUTPUT = /^((packages|apps)[\\/][^\\/]+[\\/])?(dist|build|coverage)$/;

const split = (p) => p.split(/[\\/]+/);

/** Spellings that can open a different file from the one they seem to name. */
function isOdd(p) {
  if (!p || /^~[^\\/]/.test(p) || /~\d/.test(p)) return true; // another user's home, Windows short names
  if (p.replace(/^[A-Za-z]:(?=[\\/])/, '').includes(':')) return true; // Windows streams, PowerShell drives
  if (path.sep === '/' && p.includes('\\')) return true; // part of a name here, a separator elsewhere
  const parts = split(p);
  if (parts.some((part) => /[. ]$/.test(part) && part !== '.' && part !== '..')) return true; // Windows drops these
  // Through a link, "link/.." isn't the folder it looks like, so ".." may only come first.
  const named = parts.findIndex((part) => part && part !== '.' && part !== '..');
  return named >= 0 && parts.slice(named).includes('..');
}

const toAbsolute = (p, cwd) => path.resolve(cwd, /^~([\\/]|$)/.test(p) ? homedir() + p.slice(1) : p);

/** Follows links in the part of the path that exists. Returns null for a link that leads nowhere yet. */
function real(p) {
  const rest = [];
  for (let at = p; ; at = path.dirname(at)) {
    try {
      return path.join(realpathSync.native(at), ...rest);
    } catch {
      if (lstatSync(at, { throwIfNoEntry: false })?.isSymbolicLink()) return null;
      if (path.dirname(at) === at) return p;
      rest.unshift(path.basename(at));
    }
  }
}

function relative(p, { cwd, workspace }) {
  const target = real(toAbsolute(p, cwd));
  if (target === null) return null;
  const rel = path.relative(real(workspace), target);
  return rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel) ? null : rel;
}

function isSecret(p) {
  const parts = split(p).filter(Boolean);
  return /^[\\/](proc|dev|sys)[\\/]/.test(p) || parts.some((part) => SECRET_FOLDER.test(part)) || SECRET_NAME.test(parts.at(-1) ?? '');
}

export function canRead(p, where) {
  if (isOdd(p) || relative(p, where) === null) return false;
  const full = toAbsolute(p, where.cwd);
  return ![p, full, real(full)].some(isSecret);
}
export const canWrite = (p, where) => canRead(p, where) && !split(relative(p, where)).some((part) => PROTECTED.test(part));
export const isRebuilt = (p, where) => canWrite(p, where) && (split(relative(p, where)).some((part) => CACHE.test(part)) || OUTPUT.test(relative(p, where)));

/** The full path of a folder to work in, or null. One behind a link is refused, because ".." would lead elsewhere. */
export function folderIn(p, where) {
  const full = toAbsolute(p, where.cwd);
  return canWrite(p, where) && relative(p, where) === path.relative(where.workspace, full) ? full : null;
}
