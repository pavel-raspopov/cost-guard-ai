import { createServer } from 'node:http';

/**
 * Local OpenRouter stub: GET /api/v1/key controlled from the test process.
 * Records the last Authorization header so suites can assert the decrypted
 * key was sent upstream. Never logs the header.
 */
export async function startOpenRouterStub() {
  const state = {
    usage: 12.5,
    status: 200,
    lastAuth: null,
    requests: 0,
  };

  const server = createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/api/v1/key') {
      state.requests += 1;
      state.lastAuth = req.headers.authorization ?? null;
      if (state.status !== 200) {
        res.writeHead(state.status, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: { code: state.status, message: 'stub error' } }));
        return;
      }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ data: { usage: state.usage, label: 'QA stub' } }));
      return;
    }
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: { message: 'not found' } }));
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;

  return {
    state,
    baseUrl: `http://127.0.0.1:${port}/api/v1`,
    set(next) {
      if (next.usage !== undefined) state.usage = next.usage;
      if (next.status !== undefined) state.status = next.status;
    },
    reset() {
      state.usage = 12.5;
      state.status = 200;
      state.lastAuth = null;
      state.requests = 0;
    },
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
      }),
  };
}
