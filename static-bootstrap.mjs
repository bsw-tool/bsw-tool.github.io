import { createApi, browserStore } from './static-engine.mjs';
try {
  const cache = new Map();
  const load = (name, { transient = false } = {}) => {
    if (cache.has(name)) return cache.get(name);
    const request = fetch(new URL(`./data/${name}.json`, import.meta.url)).then(response => {
      if (!response.ok) throw new Error(`Data ${name} gagal dimuat (${response.status}).`);
      return response.json();
    }).catch(error => { if (!transient) cache.delete(name); throw error; });
    if (!transient) cache.set(name, request);
    return request;
  };
  const manifest = await load('manifest');
  const store = await browserStore(`cpns-static-v1:${new URL('.', import.meta.url).pathname}`);
  globalThis.cpnsStaticApi = createApi({ manifest, load, store });
  await import('./app.js');
} catch (error) {
  document.getElementById('error-message').textContent = error.message;
  document.getElementById('connection-error').hidden = false;
  document.getElementById('retry').addEventListener('click', () => location.reload());
}
