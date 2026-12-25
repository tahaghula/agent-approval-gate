// The parts of node:path that the rules use, for Linux and macOS paths.
const clean = (p) => {
  const out = [];
  for (const part of p.split('/')) {
    if (part === '..') out.pop();
    else if (part && part !== '.') out.push(part);
  }
  return `/${out.join('/')}`;
};
export const sep = '/';
export const isAbsolute = (p) => p.startsWith('/');
export const resolve = (...parts) => clean(parts.reduce((at, p) => (isAbsolute(p) ? p : `${at}/${p}`), '/'));
export const join = (...parts) => {
  const all = parts.filter(Boolean).join('/');
  if (isAbsolute(all)) return clean(all);
  const out = [];
  for (const part of all.split('/')) {
    if (part === '..' && out.length && out.at(-1) !== '..') out.pop();
    else if (part && part !== '.') out.push(part);
  }
  return out.join('/') || '.';
};
export const dirname = (p) => p.replace(/\/[^/]*$/, '') || '/';
export const basename = (p) => p.replace(/\/+$/, '').split('/').at(-1);
export const relative = (from, to) => {
  const a = clean(from).split('/').filter(Boolean);
  const b = clean(to).split('/').filter(Boolean);
  let same = 0;
  while (same < a.length && a[same] === b[same]) same++;
  return [...a.slice(same).map(() => '..'), ...b.slice(same)].join('/');
};
export default { sep, isAbsolute, resolve, join, dirname, basename, relative };
