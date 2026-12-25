globalThis.process ??= { platform: 'linux' };
const { decide } = await import('./src/rules.mjs');

const input = document.querySelector('#command');
const road = document.querySelector('#road');
const load = document.querySelector('#load');
const verdict = document.querySelector('#verdict');
const report = document.querySelector('#report');

function show(command) {
  const result = command.trim() ? decide('Bash', { command }, { workspace: '/work/app' }) : { verdict: 'ask', reason: 'there is nothing to run' };
  load.textContent = command || ' ';
  // Put the load back at the start without sliding, so every command drives up from the same place.
  road.classList.add('reset');
  road.dataset.verdict = 'ask';
  void road.offsetWidth;
  road.classList.remove('reset');
  road.dataset.verdict = result.verdict;
  const word = Object.assign(document.createElement('strong'), { textContent: result.verdict === 'allow' ? 'Goes through:' : 'Held:' });
  verdict.replaceChildren(word, ` ${result.reason}.`);
  const address = new URL('https://github.com/tahaghula/hold-my-push/issues/new?template=bypass.yml');
  if (result.verdict === 'allow') address.searchParams.set('command', command);
  report.href = address;
}

let waiting;
input.addEventListener('input', () => {
  clearTimeout(waiting);
  waiting = setTimeout(() => show(input.value), 250);
});
document.querySelector('#try').addEventListener('submit', (event) => {
  event.preventDefault();
  clearTimeout(waiting);
  show(input.value);
});
document.querySelector('#examples').addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  input.value = button.textContent;
  show(input.value);
  road.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
});
show(input.value);
