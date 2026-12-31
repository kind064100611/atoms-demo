// Homepage regression: Prebuilt apps carousel emphasis (V6-UI01) and prompt shortcuts (V6-UI02).
import { build } from 'esbuild';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const [tmp] = process.argv.slice(2);
const stubs = {
  '@/contexts/AuthContext': `export const useAuth=()=>({user:null,loading:false,login:async()=>{}})`,
  '@/lib/resume/api': `export const errorDetail=(e,msg)=>e.message||msg`,
  '@/lib/api': `export const client={apiCall:{async invoke(){throw new Error('No network in the homepage fixture')}}}`,
};
await build({
  stdin: {
    resolveDir: process.cwd(), loader: 'tsx',
    contents: `import {createRoot} from 'react-dom/client';import {MemoryRouter,Routes,Route} from 'react-router-dom';import BuilderHome from './src/pages/BuilderHome';
createRoot(document.getElementById('root')).render(<MemoryRouter initialEntries={['/']}><Routes><Route path="/" element={<BuilderHome/>}/><Route path="/demos/:slug" element={<p id="route">demo</p>}/><Route path="/projects/:id/edit" element={<p id="route">edit</p>}/></Routes></MemoryRouter>)`,
  },
  jsx: 'automatic', bundle: true, minify: true, outfile: tmp + '/home.js',
  loader: { '.txt': 'text', '.css': 'css' },
  plugins: [{
    name: 'fixture',
    setup(b) {
      b.onResolve({ filter: /.*/ }, args => Object.hasOwn(stubs, args.path) ? { path: args.path, namespace: 'fixture' } : undefined);
      b.onLoad({ filter: /.*/, namespace: 'fixture' }, a => ({ contents: stubs[a.path] }));
    },
  }],
});
fs.writeFileSync(tmp + '/test.html', `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="home.css"><style>html,body{margin:0}</style></head><body><div id="root"></div><script src="home.js"></script></body></html>`);

const browser = await chromium.launch({ executablePath: chromium.executablePath() });
const requests = [];
const expectedOrder = ['Draftline Résumé Builder', 'Calculator', 'Snake'];
const expectedPrompts = {
  'Résumé Builder': 'Build a one-page résumé editor with sections for contact details, experience, projects, education, and skills. Show a live preview as I type and save an editable draft I can reopen.',
  'Calculator': 'Build a calculator with a keypad, keyboard input, decimals, the four basic operations, and a clear divide-by-zero error. Save calculation history and show it again after reload.',
  'Snake': 'Build a playable Snake game with keyboard and touch controls, food, scoring, collisions, restart, and a highest score that survives reload.',
};

async function page(viewport, options = {}) {
  const p = await browser.newPage({ viewport, ...options });
  p.setDefaultTimeout(6000);
  p.on('request', r => { if (r.method() === 'POST') requests.push(r.url()); });
  await p.goto(`file://${tmp}/test.html`);
  await p.locator('.rail .card').first().waitFor();
  return p;
}

const cardsInfo = p => p.evaluate(() => {
  const stage = document.querySelector('.stage').getBoundingClientRect();
  const center = stage.left + stage.width / 2;
  return Array.from(document.querySelectorAll('.rail .card')).map((card, i) => {
    const title = card.querySelector('span').childNodes[0].textContent.trim();
    const r = card.getBoundingClientRect();
    const scale = new DOMMatrixReadOnly(getComputedStyle(card).transform === 'none' ? undefined : getComputedStyle(card).transform).a;
    return { i, title, scale, distance: Math.abs(r.left + r.width / 2 - center), rect: { left: r.left, right: r.right, width: r.width } };
  });
});

function assertEmphasis(infos, expectedTitle, note) {
  const enlarged = infos.filter(c => c.scale > 1.05);
  assert.equal(enlarged.length, 1, `${note}: exactly one enlarged card, got ${JSON.stringify(infos.map(c => [c.title, c.scale]))}`);
  assert.equal(enlarged[0].title, expectedTitle, `${note}: enlarged card title`);
  const nearest = [...infos].sort((a, b) => a.distance - b.distance || a.i - b.i)[0];
  assert.equal(nearest.title, expectedTitle, `${note}: nearest to stage center, got ${nearest.title}`);
  const largest = Math.max(...infos.map(c => c.scale));
  assert.ok(Math.abs(enlarged[0].scale - largest) < 1e-6, `${note}: enlarged card has the largest scale`);
  assert.ok(enlarged[0].scale > 1.1, `${note}: noticeable desktop scale`);
  for (const c of infos) if (c.title !== expectedTitle) assert.ok(c.scale <= 1.001, `${note}: ${c.title} back to normal size`);
}

function assertNoClip(infos, note) {
  const enlarged = infos.filter(c => c.scale > 1.05);
  const stage = { left: 0, right: 1440 };
  for (const c of enlarged) {
    assert.ok(c.rect.left >= -1 && c.rect.right <= stage.right + 1, `${note}: enlarged ${c.title} clipped horizontally (${c.rect.left}..${c.rect.right})`);
  }
}

async function travelTo(p, fraction) {
  await p.evaluate(f => {
    const el = document.querySelector('.gallery');
    const stage = el.querySelector('.stage');
    const scrollable = document.documentElement.scrollHeight - window.innerHeight;
    const travel = Math.max(1, Math.min(el.offsetHeight - stage.offsetHeight, scrollable - el.offsetTop));
    window.scrollTo(0, el.offsetTop + travel * f);
  }, fraction);
  await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
}

// ---------- Desktop gallery (V6-UI01) ----------
let p = await page({ width: 1440, height: 900 });
const titles = await p.locator('.rail .card span').evaluateAll(nodes => nodes.map(n => n.childNodes[0].textContent.trim()));
assert.deepEqual(titles, expectedOrder, 'showcase order must be Resume -> Calculator -> Snake');

// Entry: hold at the first card while the gallery approaches its sticky position.
await p.evaluate(() => window.scrollTo(0, 0));
await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
let infos = await cardsInfo(p);
assertEmphasis(infos, 'Draftline Résumé Builder', 'entry');
// After entering the sticky position, the resume card is centered.
await travelTo(p, 0);
infos = await cardsInfo(p);
assertEmphasis(infos, 'Draftline Résumé Builder', 'start endpoint');
assertNoClip(infos, 'start endpoint');
assert.ok(Math.abs(infos[0].distance) < 30, `first endpoint centered (distance ${infos[0].distance})`);

// Forward through the rail.
await travelTo(p, 0.5);
infos = await cardsInfo(p);
assertEmphasis(infos, 'Calculator', 'middle');
await travelTo(p, 1);
infos = await cardsInfo(p);
assertEmphasis(infos, 'Snake', 'end endpoint');
assertNoClip(infos, 'end endpoint');
assert.ok(Math.abs(infos[2].distance) < 30, `last endpoint centered (distance ${infos[2].distance})`);
// Reverse order back.
await travelTo(p, 0.5);
assertEmphasis(await cardsInfo(p), 'Calculator', 'reverse middle');
await travelTo(p, 0);
assertEmphasis(await cardsInfo(p), 'Draftline Résumé Builder', 'reverse start');

// Resize recalculates without losing the single emphasized card.
await p.setViewportSize({ width: 1200, height: 820 });
await p.evaluate(() => new Promise(r => setTimeout(r, 80)));
infos = await cardsInfo(p);
assert.equal(infos.filter(c => c.scale > 1.05).length, 1, 'resize keeps exactly one enlarged card');

// Click-to-preview uses stable demo slugs; Escape restores focus.
await p.setViewportSize({ width: 1440, height: 900 });
await travelTo(p, 0.5);
await p.locator('.rail .card').nth(1).click();
await p.locator('iframe[title="Calculator"]').waitFor();
assert.equal(await p.locator('iframe[title="Calculator"]').getAttribute('src'), '/demos/calculator?showcase=1');
await p.keyboard.press('Escape');
await p.locator('iframe').waitFor({ state: 'detached' });
assert.equal(await p.evaluate(() => document.activeElement?.textContent?.includes('Calculator')), true, 'focus restored to opener card');
// Keyboard access: focus the Snake card and activate with Enter.
await p.locator('.rail .card').nth(2).focus();
await p.keyboard.press('Enter');
await p.locator('iframe[title="Snake"]').waitFor();
assert.equal(await p.locator('iframe[title="Snake"]').getAttribute('src'), '/demos/snake?showcase=1');
await p.keyboard.press('Escape');
await p.locator('iframe').waitFor({ state: 'detached' });
assert.equal(await p.evaluate(() => document.activeElement?.textContent?.includes('Snake')), true, 'focus restored after keyboard open');
// Open in editor routes keep the stable starter slugs.
const editorRoutes = await p.evaluate(() => Array.from(document.querySelectorAll('.rail .card')).length);
assert.equal(editorRoutes, 3);
await p.close();

// ---------- Prompt shortcuts (V6-UI02) ----------
p = await page({ width: 1440, height: 900 });
const labels = await p.locator('.suggestions button').evaluateAll(nodes => nodes.map(n => n.textContent.trim()));
assert.deepEqual(labels, ['Résumé Builder', 'Calculator', 'Snake'], 'shortcut order');
const positions = await p.locator('.suggestions button').evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().left));
assert.ok(positions[0] < positions[1] && positions[1] < positions[2], 'desktop shortcuts are visually ordered left-to-right');
const textarea = p.getByLabel('App idea');
assert.equal(await textarea.inputValue(), '', 'textarea starts empty');
requests.length = 0;
for (const label of ['Résumé Builder', 'Calculator', 'Snake']) {
  await p.locator('.suggestions button', { hasText: label }).click();
  assert.equal(await textarea.inputValue(), expectedPrompts[label], `shortcut fills the ${label} prompt`);
  assert.equal(await p.evaluate(() => document.activeElement?.tagName), 'TEXTAREA', 'input focused after shortcut');
  assert.equal(await p.locator('#route').count(), 0, 'shortcut does not navigate');
}
assert.deepEqual(requests, [], 'shortcuts never create a project or call the model');
// Confirmation before replacing custom text: cancel keeps it, accept replaces it.
await textarea.fill('My own custom idea');
p.once('dialog', d => d.dismiss());
await p.locator('.suggestions button', { hasText: 'Calculator' }).click();
assert.equal(await textarea.inputValue(), 'My own custom idea', 'cancel preserves custom text');
p.once('dialog', d => d.accept());
await p.locator('.suggestions button', { hasText: 'Calculator' }).click();
assert.equal(await textarea.inputValue(), expectedPrompts['Calculator'], 'accept replaces custom text');
assert.deepEqual(requests, [], 'still no create or generation request');
await p.close();

// ---------- Mobile fallback ----------
p = await page({ width: 390, height: 844 });
const mobile = await p.evaluate(() => {
  const rail = document.querySelector('.rail');
  const cards = Array.from(document.querySelectorAll('.rail .card'));
  return {
    direction: getComputedStyle(rail).flexDirection,
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    top: cards.map(c => c.getBoundingClientRect().top),
    left: cards.map(c => c.getBoundingClientRect().left),
    scales: cards.map(c => new DOMMatrixReadOnly(getComputedStyle(c).transform === 'none' ? undefined : getComputedStyle(c).transform).a),
    titles: cards.map(c => c.querySelector('span').childNodes[0].textContent.trim()),
    padding: document.querySelector('.gallery').style.paddingBottom,
  };
});
assert.equal(mobile.direction, 'column', 'mobile uses stacked layout');
assert.ok(mobile.overflow <= 1, `no horizontal page scroll on mobile (${mobile.overflow})`);
assert.deepEqual(mobile.titles, expectedOrder, 'mobile keeps Resume first');
assert.ok(mobile.top[0] < mobile.top[1] && mobile.top[1] < mobile.top[2], 'mobile order is visual top-to-bottom');
assert.ok(mobile.scales.every(s => Math.abs(s - 1) < 1e-6), 'no forced scale on mobile');
assert.equal(mobile.padding, '', 'no sticky travel padding on mobile');
const mobileLabels = await p.locator('.suggestions button').evaluateAll(nodes => nodes.map(n => n.textContent.trim()));
assert.deepEqual(mobileLabels, ['Résumé Builder', 'Calculator', 'Snake'], 'mobile shortcut order');
const mobilePos = await p.locator('.suggestions button').evaluateAll(nodes => nodes.map(n => ({ top: n.getBoundingClientRect().top, left: n.getBoundingClientRect().left })));
assert.ok(mobilePos[0].top < mobilePos[1].top || (mobilePos[0].top === mobilePos[1].top && mobilePos[0].left < mobilePos[1].left), 'mobile shortcuts visually ordered');
await p.locator('.suggestions button', { hasText: 'Résumé Builder' }).click();
assert.match(await p.getByLabel('App idea').inputValue(), /^Build a one-page résumé editor/);
await p.close();

// ---------- Reduced-motion fallback ----------
p = await page({ width: 1440, height: 900 }, { reducedMotion: 'reduce' });
const reduced = await p.evaluate(() => {
  const rail = document.querySelector('.rail');
  const cards = Array.from(document.querySelectorAll('.rail .card'));
  return {
    direction: getComputedStyle(rail).flexDirection,
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    top: cards.map(c => c.getBoundingClientRect().top),
    scales: cards.map(c => new DOMMatrixReadOnly(getComputedStyle(c).transform === 'none' ? undefined : getComputedStyle(c).transform).a),
    titles: cards.map(c => c.querySelector('span').childNodes[0].textContent.trim()),
  };
});
assert.equal(reduced.direction, 'column', 'reduced motion uses stacked layout');
assert.ok(reduced.overflow <= 1, 'no horizontal scroll with reduced motion');
assert.deepEqual(reduced.titles, expectedOrder, 'reduced motion keeps Resume first');
assert.ok(reduced.top[0] < reduced.top[1], 'reduced motion order is visual top-to-bottom');
assert.ok(reduced.scales.every(s => Math.abs(s - 1) < 1e-6), 'no forced scale with reduced motion');
await p.close();

await browser.close();
console.log('Homepage carousel emphasis and prompt shortcut regression passed');
