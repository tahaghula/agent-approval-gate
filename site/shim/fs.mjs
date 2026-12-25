// The page has no files to look at, so every path is judged by its name.
const missing = () => {
  throw new Error('no such file');
};
export const existsSync = () => false;
export const lstatSync = () => undefined;
export const realpathSync = { native: missing };
