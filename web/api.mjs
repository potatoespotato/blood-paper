const RETRY_MS = 200;
const TRIES = 5;

export async function api(path, params = {}, options) {
  const url = `${path}?${new URLSearchParams(params)}`;
  let response;
  for (let tries = 0; !response; tries++) {
    try {
      response = await fetch(url, options);
    } catch (error) {
      // The server is away for a moment while a new build takes over.
      if (tries >= TRIES) throw error;
      await new Promise((done) => setTimeout(done, RETRY_MS));
    }
  }
  const body = await response.json();
  if (!response.ok) throw new Error(body.error);
  return body;
}

export const post = (path, body) => api(path, {}, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export const rawUrl = (path) => `/raw?${new URLSearchParams({ p: path })}`;
