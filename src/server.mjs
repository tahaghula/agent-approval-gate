// MCP over stdio: one JSON-RPC message per line.
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

const TOOL = {
  name: 'approve',
  description: 'Decides whether a tool call may run. Safe calls pass; the rest wait for a person.',
  inputSchema: {
    type: 'object',
    properties: { tool_name: { type: 'string' }, input: { type: 'object' }, tool_use_id: { type: 'string' } },
    required: ['tool_name', 'input'],
  },
};
const VERSION = '2025-06-18';
const PACKAGE = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

export function serve(gate, { input = process.stdin, output = process.stdout } = {}) {
  const send = (message) => output.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  const lines = createInterface({ input });
  lines.on('line', async (line) => {
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      return send({ id: null, error: { code: -32700, message: 'Parse error' } });
    }
    const { id, method, params } = message ?? {};
    if (id === undefined) return; // a notification needs no reply
    if (method === 'initialize') {
      return send({ id, result: { protocolVersion: VERSION, capabilities: { tools: {} }, serverInfo: { name: 'hold-my-push', version: PACKAGE.version } } });
    }
    if (method === 'ping') return send({ id, result: {} });
    if (method === 'tools/list') return send({ id, result: { tools: [TOOL] } });
    if (method === 'tools/call' && params?.name === TOOL.name) {
      const { tool_name: tool, input: args } = params.arguments ?? {};
      const result = typeof tool === 'string' && args && typeof args === 'object' ? await gate.approve(tool, args) : { behavior: 'deny', message: 'The request had no tool name or input.' };
      return send({ id, result: { content: [{ type: 'text', text: JSON.stringify(result) }] } });
    }
    send({ id, error: { code: -32601, message: 'Method not found' } });
  });
  return lines;
}
