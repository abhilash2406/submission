import http from 'node:http';

/**
 * Sends a single HTTP request to an Express app without `supertest`,
 * spinning up an ephemeral localhost server and closing keep-alive sockets immediately afterward.
 *
 * @param {import('express').Express} app
 * @param {{
 *   method: string,
 *   path: string,
 *   body?: unknown,
 *   rawBody?: string,
 *   headers?: Record<string, string>,
 *   auth?: [string, string]
 * }} options
 */
export async function sendAppRequest(
  app,
  { method, path, body, rawBody, headers = {}, auth }
) {
  const server = http.createServer(app);

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  try {
    const address = server.address();
    const baseUrl = `http://127.0.0.1:${address.port}`;
    const requestHeaders = { ...headers };

    if (auth) {
      const token = Buffer.from(`${auth[0]}:${auth[1]}`, 'utf8').toString('base64');
      requestHeaders.Authorization = `Basic ${token}`;
    }

    let payload;
    if (rawBody !== undefined) {
      payload = rawBody;
      if (!requestHeaders['Content-Type'] && !requestHeaders['content-type']) {
        requestHeaders['Content-Type'] = 'application/json';
      }
    } else if (body !== undefined) {
      payload = JSON.stringify(body);
      if (!requestHeaders['Content-Type'] && !requestHeaders['content-type']) {
        requestHeaders['Content-Type'] = 'application/json';
      }
    }

    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: requestHeaders,
      body: payload
    });

    const text = await response.text();
    let parsedBody = text;
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json') && text.length > 0) {
      try {
        parsedBody = JSON.parse(text);
      } catch {
        parsedBody = text;
      }
    }

    return {
      status: response.status,
      headers: Object.fromEntries(response.headers.entries()),
      body: parsedBody,
      text
    };
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
}

export const httpClient = (app) => ({
  get: (path, options = {}) => sendAppRequest(app, { method: 'GET', path, ...options }),
  post: (path, options = {}) => sendAppRequest(app, { method: 'POST', path, ...options })
});
