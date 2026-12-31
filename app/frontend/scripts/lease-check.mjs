// Lease state machine regression (V7 R06/R07): delayed open, busy+retry, expired recovery,
// switch while opening, Preview/Code without another open, and authenticated close on navigation.
import { build } from 'esbuild';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const [tmp] = process.argv.slice(2);
const clientStub = `
const fail = (status, detail) => ({ __error: true, status, detail });
const defaultHandlers = () => {
  const behavior = window.__behavior;
  const calls = key => (window.__callsBy[key] = (window.__callsBy[key] || []).concat([{}])).length;
  return {
    open: async data => {
      window.__openCalls = (window.__openCalls || []).concat([data]);
      if (behavior.openDelay) await new Promise(r => setTimeout(r, behavior.openDelay));
      if (behavior.openMode === 'pending') {
        window.__pendingOpens = window.__pendingOpens || [];
        return await new Promise(resolve => { window.__pendingOpens.push({ resolve }); });
      }
      if (behavior.openMode === 'busy') { behavior.openMode = 'resolve'; return fail(503, 'The app runtime is busy with another workspace.'); }
      if (behavior.failNextOpen > 0) { behavior.failNextOpen -= 1; return fail(409, 'The app runtime lease expired. Reopen the app.'); }
      behavior.openGen += 1;
      return { generation: behavior.openGen, revision: data.revision, app: 'mock' };
    },
    renew: async data => {
      window.__renewCalls = (window.__renewCalls || []).concat([data]);
      if (behavior.renew === 'fail') { behavior.renew = 'ok'; return fail(409, 'The app runtime lease changed. Reopen the app.'); }
      return { generation: data.generation };
    },
    close: async data => { window.__closeCalls = (window.__closeCalls || []).concat([data]); return { closed: true }; },
    actions: async () => ({ status: 200, body: { ok: true } }),
    loaded: async () => ({}),
    timeline: async () => ({ messages: [], revision: 1 }),
  };
};
window.__calls = window.__calls || [];
window.__fetches = window.__fetches || [];
window.__behavior = Object.assign({ openMode: 'resolve', openGen: 0, failNextOpen: 0, renew: 'ok', openDelay: 0 }, window.__behavior || {});
window.__projects = window.__projects || {};
window.__handlers = defaultHandlers();
export const client = { apiCall: { async invoke({ url, method, data }) {
  window.__calls.push({ url, method, data });
  const call = async key => {
    const handler = window.__handlers[key];
    if (!handler) throw Object.assign(new Error('No handler for ' + url), { status: 404, data: { detail: 'No handler for ' + url } });
    const result = await handler(data, url);
    if (result && result.__error) throw Object.assign(new Error(result.detail), { data: { detail: result.detail }, status: result.status });
    return { data: result };
  };
  if (url.endsWith('/runtime/open')) return call('open');
  if (url.endsWith('/runtime/renew')) return call('renew');
  if (url.endsWith('/runtime/close')) return call('close');
  if (url.endsWith('/actions')) return call('actions');
  if (url.endsWith('/loaded')) return call('loaded');
  if (url.endsWith('/timeline')) return call('timeline');
  const project = url.match(/\\/api\\/v1\\/builder\\/([^/?]+)$/);
  if (project && !url.endsWith('/api/v1/builder')) {
    const id = project[1];
    window.__projectCalls = (window.__projectCalls || []).concat([id]);
    if (!window.__projects[id]) throw Object.assign(new Error('Project not found'), { status: 404, data: { detail: 'Project not found' } });
    return { data: window.__projects[id] };
  }
  if (/\\/api\\/v1\\/builder$/.test(url)) return { data: [] };
  throw Object.assign(new Error('Unhandled ' + url), { status: 404, data: { detail: 'Unhandled' } });
} } };
`;
const stubs = {
  '@/contexts/AuthContext': `export const useAuth=()=>({user:{id:'test-a'},loading:false,login:async()=>{},logout:async()=>{}})`,
  './BuilderHome': `export const Brand=()=>null`,
  './StarterFrame': 'export default ()=>null',
  '@/lib/resume/api': 'export const errorDetail=(e,msg)=>e.message||msg',
  '@/lib/api': clientStub,
};
await build({
  stdin: {
    resolveDir: process.cwd(), loader: 'tsx',
    contents: `import {createRoot} from 'react-dom/client';import {HashRouter,Routes,Route} from 'react-router-dom';import Workspace from './src/pages/Workspace';
createRoot(document.getElementById('root')).render(<HashRouter><Routes><Route path="/projects/:projectId/edit" element={<Workspace/>}/><Route path="/projects" element={<Workspace/>}/></Routes></HashRouter>)`,
  },
  jsx: 'automatic', bundle: true, minify: true, outfile: tmp + '/lease.js',
  loader: { '.txt': 'text', '.css': 'empty' },
  plugins: [{
    name: 'fixture',
    setup(b) {
      b.onResolve({ filter: /.*/ }, args => Object.hasOwn(stubs, args.path) ? { path: args.path, namespace: 'fixture' } : undefined);
      b.onLoad({ filter: /.*/, namespace: 'fixture' }, a => ({ contents: stubs[a.path] }));
    },
  }],
});
fs.writeFileSync(tmp + '/lease.html', '<!doctype html><html><body><div id="root"></div><script src="lease.js"></script></body></html>');

const browser = await chromium.launch({ executablePath: chromium.executablePath() });
const project = id => ({
  id, title: id, idea: 'x', revision: 1, messages: [], execution: 'app-sandbox', history: [], records: [],
  files: {
    'index.html': '<!doctype html><html><body><div id="app"></div><script src="app.js" defer></script></body></html>',
    'styles.css': 'body{font-family:sans-serif}',
    'app.js': "document.body.textContent='preview ready';",
    'server.js': "function handle(action, input) { return {status: 200, body: {ok: true}}; }",
    'manifest.json': '{"actions":["ping"]}',
  },
});

async function open(initialHash, projects = ['proj-a'], patch = {}) {
  const p = await browser.newPage();
  p.setDefaultTimeout(8000);
  await p.addInitScript(() => {
    window.__fetchCalls = [];
    const realFetch = window.fetch ? window.fetch.bind(window) : null;
    window.fetch = (...args) => { window.__fetchCalls.push(String(args[0])); return realFetch ? realFetch(...args) : Promise.reject(new Error('no fetch')); };
    const realInterval = window.setInterval.bind(window);
    window.setInterval = (fn, ms, ...rest) => realInterval(fn, Math.min(ms, 60), ...rest);
  });
  const data = Object.fromEntries(projects.map(id => [id, project(id)]));
  await p.addInitScript(({ data, patch }) => { window.__projects = data; window.__behavior = patch; }, { data, patch });
  await p.goto(`file://${tmp}/lease.html#${initialHash}`);
  return p;
}
const behavior = (p, patch) => p.evaluate(patch => Object.assign(window.__behavior, patch), patch);
const waitOpenCalls = (p, n) => p.waitForFunction(count => (window.__openCalls || []).length >= count, n);
const calls = (p, key) => p.evaluate(key => window[key] || [], key);

// ---------- A: delayed open shows opening (no bridge), then Preview/Code reuse the lease ----------
let p = await open('/projects/proj-a/edit', ['proj-a'], { openMode: 'pending' });
await p.getByText('Opening the app runtime…').waitFor();
assert.equal(await p.locator('iframe').count(), 0, 'no preview iframe before the lease opens');
await waitOpenCalls(p, 1);
let opens = await calls(p, '__openCalls');
assert.ok(typeof opens[0].session === 'string' && opens[0].session.length >= 8, 'open sends the workspace session');
assert.equal(opens[0].revision, 1, 'open sends the active revision');
await p.evaluate(() => window.__pendingOpens[0].resolve({ generation: 7, revision: 1 }));
await p.locator('iframe').first().waitFor();
assert.equal(await p.locator('iframe').count(), 1, 'preview mounts after the lease is active');
await p.getByRole('tab', { name: 'Code' }).click();
await p.getByRole('tab', { name: 'Preview' }).click();
await p.locator('iframe').first().waitFor();
assert.equal((await calls(p, '__openCalls')).length, 1, 'Preview/Code changes do not open another Store');
// Navigating away closes the lease through the authenticated client, not raw fetch.
await p.locator('a', { hasText: 'My projects' }).click();
await p.getByRole('heading', { name: 'My projects' }).waitFor();
await p.waitForFunction(() => (window.__closeCalls || []).length >= 1);
const closeA = (await calls(p, '__closeCalls'))[0];
assert.equal(closeA.generation, 7, 'close releases the active generation');
assert.equal(closeA.session, opens[0].session, 'close uses the same workspace session');
assert.equal(await p.evaluate(() => window.__fetchCalls.some(url => String(url).includes('/runtime/close'))), false, 'runtime close is not sent through raw fetch');
assert.ok(await p.evaluate(() => window.__calls.some(call => call.url.endsWith('/runtime/close'))), 'runtime close goes through the authenticated API client');
await p.close();

// ---------- B: release a late lease after unmount ----------
p = await open('/projects/proj-a/edit', ['proj-a'], { openMode: 'pending' });
await waitOpenCalls(p, 1);
await p.evaluate(() => { window.location.hash = '#/projects'; });
await p.getByRole('heading', { name: 'My projects' }).waitFor();
assert.equal((await calls(p, '__closeCalls')).length, 0, 'no lease exists yet while opening');
await p.evaluate(() => window.__pendingOpens[0].resolve({ generation: 8, revision: 1 }));
await p.waitForFunction(() => (window.__closeCalls || []).length >= 1);
assert.equal((await calls(p, '__closeCalls'))[0].generation, 8, 'late lease is released after unmount');
await p.close();

// ---------- C: initial busy shows a retry control instead of a preview ----------
p = await open('/projects/proj-a/edit', ['proj-a'], { openMode: 'busy' });
await p.getByText('Another workspace is using the app runtime. Retry to open this preview.').waitFor();
assert.equal(await p.locator('iframe').count(), 0, 'no preview while the runtime is busy');
await p.getByRole('button', { name: 'Retry' }).click();
await p.locator('iframe').first().waitFor();
assert.equal((await calls(p, '__openCalls')).length, 2, 'retry opens the runtime again');
await p.close();

// ---------- D: expired lease recovery and renewing the latest generation ----------
p = await open('/projects/proj-a/edit');
await p.locator('iframe').first().waitFor();
await behavior(p, { renew: 'fail', failNextOpen: 1 });
await p.getByText('The app runtime lease expired. Retry to reopen the preview.').waitFor();
assert.equal(await p.locator('iframe').count(), 0, 'expired lease removes the action bridge');
await p.getByRole('button', { name: 'Retry' }).click();
await p.locator('iframe').first().waitFor();
const latest = await p.waitForFunction(() => {
  const renews = window.__renewCalls || [];
  const opens = window.__openCalls || [];
  return renews.length > 0 && renews.at(-1).generation === window.__behavior.openGen && opens.at(-1).revision === 1;
});
assert.ok(latest, 'heartbeat renews the latest lease generation after recovery');
await p.close();

// ---------- E: switching while opening releases only the abandoned lease ----------
p = await open('/projects/proj-a/edit', ['proj-a', 'proj-b'], { openMode: 'pending' });
await waitOpenCalls(p, 1);
await p.evaluate(() => { window.location.hash = '#/projects/proj-b/edit'; });
await waitOpenCalls(p, 2);
await p.evaluate(() => window.__pendingOpens[1].resolve({ generation: 21, revision: 1 }));
await p.locator('iframe').first().waitFor();
assert.equal((await calls(p, '__closeCalls')).length, 0, 'switching keeps the new lease');
await p.evaluate(() => window.__pendingOpens[0].resolve({ generation: 20, revision: 1 }));
await p.waitForFunction(() => (window.__closeCalls || []).length >= 1);
const closes = await calls(p, '__closeCalls');
assert.deepEqual(closes.map(c => c.generation), [20], 'only the abandoned lease is released');
assert.equal((await calls(p, '__openCalls')).length, 2, 'switch while opening did not reopen in a loop');
await p.close();

await browser.close();
console.log('Lease state machine regression passed (opening, busy/retry, expired recovery, switch while opening, authenticated close)');
