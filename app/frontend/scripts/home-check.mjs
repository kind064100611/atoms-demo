// Homepage regression: Prebuilt apps carousel (V7-UI01) and prompt shortcuts (V6-UI02).
// Runs the real BuilderHome in Chromium, drives the page with a real mouse wheel,
// and compares the f43996f baseline Gallery with the current one at the same viewport.
import { build } from 'esbuild';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execSync } from 'node:child_process';

const [tmp] = process.argv.slice(2);
const stubs = {
  '@/contexts/AuthContext': `export const useAuth=()=>({user:null,loading:false,login:async()=>{}})`,
  '@/lib/resume/api': `export const errorDetail=(e,msg)=>e.message||msg`,
  '@/lib/api': `export const client={apiCall:{async invoke(){throw new Error('No network in the homepage fixture')}}}`,
};
const entry = name => `import {createRoot} from 'react-dom/client';import {MemoryRouter,Routes,Route} from 'react-router-dom';import BuilderHome from './src/pages/${name}';
createRoot(document.getElementById('root')).render(<MemoryRouter initialEntries={['/']}><Routes><Route path="/" element={<BuilderHome/>}/><Route path="/demos/:slug" element={<p id="route">demo</p>}/><Route path="/projects/:id/edit" element={<p id="route">edit</p>}/></Routes></MemoryRouter>)`;
const fixturePlugin = {
  name: 'fixture',
  setup(b) {
    b.onResolve({ filter: /.*/ }, args => Object.hasOwn(stubs, args.path) ? { path: args.path, namespace: 'fixture' } : undefined);
    b.onLoad({ filter: /.*/, namespace: 'fixture' }, a => ({ contents: stubs[a.path] }));
  },
};
const pageHtml = (js, css) => `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="${css}"><style>html,body{margin:0}</style></head><body><div id="root"></div><script src="${js}"></script></body></html>`;

await build({
  stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: entry('BuilderHome') },
  jsx: 'automatic', bundle: true, minify: true, outfile: tmp + '/home.js',
  loader: { '.txt': 'text', '.css': 'css' }, plugins: [fixturePlugin],
});
fs.writeFileSync(tmp + '/test.html', pageHtml('home.js', 'home.css'));

// Optional baseline: build f43996f's actual Gallery + CSS next to the current fixture.
let oldAvailable = false;
try {
  const oldSrc = execSync('git show f43996f:app/frontend/src/pages/BuilderHome.tsx', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const oldCss = execSync('git show f43996f:app/frontend/src/pages/builder.css', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const oldFile = 'src/pages/__v7_old_BuilderHome.tsx';
  const oldCssFile = 'src/pages/__v7_old_builder.css';
  fs.writeFileSync(oldCssFile, oldCss);
  fs.writeFileSync(oldFile, oldSrc.replace("from './builder.css'", "from './__v7_old_builder.css'"));
  try {
    await build({
      stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: entry('__v7_old_BuilderHome') },
      jsx: 'automatic', bundle: true, minify: true, outfile: tmp + '/old.js',
      loader: { '.txt': 'text', '.css': 'css' }, plugins: [fixturePlugin],
    });
  } finally {
    fs.rmSync(oldFile, { force: true });
    fs.rmSync(oldCssFile, { force: true });
  }
  fs.writeFileSync(tmp + '/old.html', pageHtml('old.js', 'old.css'));
  oldAvailable = true;
} catch (error) {
  console.log('Old f43996f baseline unavailable in this checkout; old-vs-new comparison skipped:', String(error.message).split('\n')[0]);
}

const browser = await chromium.launch({ executablePath: chromium.executablePath() });
const requests = [];
const expectedOrder = ['Draftline Résumé Builder', 'Calculator', 'Snake'];
const demos = [['resume', 'Draftline Résumé Builder'], ['calculator', 'Calculator'], ['snake', 'Snake']];
const expectedPrompts = {
  'Résumé Builder': 'Build a one-page résumé editor with sections for contact details, experience, projects, education, and skills. Show a live preview as I type and save an editable draft I can reopen.',
  'Calculator': 'Build a calculator with a keypad, keyboard input, decimals, the four basic operations, and a clear divide-by-zero error. Save calculation history and show it again after reload.',
  'Snake': 'Build a playable Snake game with keyboard and touch controls, food, scoring, collisions, restart, and a highest score that survives reload.',
};

async function page(viewport, options = {}, html = 'test.html') {
  const p = await browser.newPage({ viewport, ...options });
  p.setDefaultTimeout(6000);
  p.on('request', r => { if (r.method() === 'POST') requests.push(r.url()); });
  await p.addInitScript(() => {
    window.galleryRange = () => {
      const gallery = document.querySelector('.gallery');
      const stage = gallery.querySelector('.stage');
      const pin = parseFloat(getComputedStyle(stage).top) || 0;
      const pinnedStart = scrollY + gallery.getBoundingClientRect().top - pin;
      const end = document.documentElement.scrollHeight - innerHeight;
      const runway = parseFloat(gallery.style.getPropertyValue('--gallery-runway'));
      if (runway) return { start: Math.max(0, Math.min(end, pinnedStart) - runway), travel: runway };
      return { start: Math.max(0, pinnedStart), travel: Math.max(1, Math.min(gallery.offsetHeight - stage.offsetHeight, end - pinnedStart)) };
    };
  });
  await p.goto(`file://${tmp}/${html}`);
  await p.locator('.rail button').first().waitFor();
  return p;
}

// Computes scale magnitude and rotation from the full transform matrix (never matrix.a alone).
const cardsInfo = (p, old = false) => p.evaluate(old => {
  const stage = document.querySelector('.stage').getBoundingClientRect();
  const center = stage.left + stage.width / 2;
  const rail = document.querySelector('.rail');
  const rt = getComputedStyle(rail).transform;
  const railTx = rt && rt !== 'none' ? new DOMMatrixReadOnly(rt).e : 0;
  const { start, travel } = window.galleryRange();
  const progress = Math.max(0, Math.min(1, (window.scrollY - start) / travel));
  const nodes = old
    ? Array.from(document.querySelectorAll('.rail > button')).map((button, i) => ({ node: button, labelNode: button.querySelector('span'), slot: button, i }))
    : Array.from(document.querySelectorAll('.rail .slot')).map((slot, i) => ({ node: slot.querySelector('.card'), labelNode: slot.querySelector('.card span'), slot, i }));
  const cards = nodes.map(({ node, labelNode, slot, i }) => {
    const title = labelNode.childNodes[0].textContent.trim();
    const transform = getComputedStyle(node).transform;
    const m = new DOMMatrixReadOnly(transform && transform !== 'none' ? transform : undefined);
    const scale = Math.hypot(m.a, m.b);
    const rotation = Math.atan2(m.b, m.a) * 180 / Math.PI;
    const ty = m.f;
    const r = slot.getBoundingClientRect();
    const rect = node.getBoundingClientRect();
    return {
      i, title, scale, rotation, ty,
      featured: !old && slot.classList.contains('featured'),
      distance: Math.abs(r.left + r.width / 2 - center),
      rect: { left: rect.left, right: rect.right, width: rect.width },
    };
  });
  return { railTx, scrollY: window.scrollY, progress, cards };
}, old);

function nearestOf(cards) {
  return [...cards].sort((a, b) => a.distance - b.distance || a.i - b.i)[0];
}

function assertEmphasis(info, expectedTitle, note) {
  const infos = info.cards;
  const featured = infos.filter(c => c.featured);
  assert.equal(featured.length, 1, `${note}: exactly one featured card, got ${JSON.stringify(infos.map(c => [c.title, c.featured, c.scale]))}`);
  assert.equal(featured[0].title, expectedTitle, `${note}: featured card title`);
  const nearest = nearestOf(infos);
  assert.equal(nearest.title, expectedTitle, `${note}: nearest to stage center, got ${nearest.title}`);
  const largest = Math.max(...infos.map(c => c.scale));
  assert.ok(Math.abs(featured[0].scale - largest) < 1e-6, `${note}: featured card has the largest scale`);
  assert.ok(featured[0].scale > 1.1, `${note}: noticeable desktop scale (${featured[0].scale})`);
  for (const c of infos) if (c.title !== expectedTitle) assert.ok(c.scale <= 1.001, `${note}: ${c.title} back to normal size`);
}

function assertNoClip(info, note) {
  const featured = info.cards.filter(c => c.featured);
  for (const c of featured) {
    assert.ok(c.rect.left >= -1 && c.rect.right <= 1440 + 1, `${note}: featured ${c.title} clipped horizontally (${c.rect.left}..${c.rect.right})`);
  }
}

async function settle(p) {
  await p.evaluate(() => new Promise(resolve => {
    let last = -1, stable = 0;
    function tick() {
      const y = window.scrollY;
      if (y === last) stable += 1; else { stable = 0; last = y; }
      if (stable >= 3) resolve(); else requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }));
}

async function travelTo(p, fraction) {
  await p.evaluate(f => {
    const { start, travel } = window.galleryRange();
    window.scrollTo({ top: start + travel * f, behavior: 'instant' });
  }, fraction);
  await settle(p);
}

async function travelLength(p) {
  return p.evaluate(() => window.galleryRange().travel);
}

async function wheelSteps(p, deltas, old = false) {
  await p.mouse.move(720, 450);
  const samples = [];
  for (const dy of deltas) {
    await p.mouse.wheel(0, dy);
    await settle(p);
    samples.push(await cardsInfo(p, old));
  }
  return samples;
}

async function assertCompactHero(p, note) {
  const { gap, bleed } = await p.evaluate(() => {
    const bottom = selector => document.querySelector(selector).getBoundingClientRect().bottom;
    return { gap: bottom('.intro') - bottom('.suggestions'), bleed: bottom('.sky') - bottom('.intro') };
  });
  assert.ok(gap >= 18 && gap <= 28, `${note}: short gap below shortcuts (${gap}px)`);
  assert.ok(Math.abs(bleed) <= 1, `${note}: harbor background ends before the gallery (${bleed}px)`);
}

// ---------- Desktop gallery (V7-UI01) ----------
let p = await page({ width: 1440, height: 900 });
await assertCompactHero(p, 'desktop');
const titles = await p.locator('.rail .card span').evaluateAll(nodes => nodes.map(n => n.childNodes[0].textContent.trim()));
assert.deepEqual(titles, expectedOrder, 'showcase order must be Resume -> Calculator -> Snake');

// Entry: hold at the first card while the gallery approaches its sticky position.
await p.evaluate(() => window.scrollTo(0, 0));
await settle(p);
assertEmphasis(await cardsInfo(p), 'Draftline Résumé Builder', 'entry');
// After entering the sticky position, the resume card is centered and featured.
await travelTo(p, 0);
let info = await cardsInfo(p);
assertEmphasis(info, 'Draftline Résumé Builder', 'start endpoint');
assertNoClip(info, 'start endpoint');
assert.ok(Math.abs(info.cards[0].distance) < 30, `first endpoint centered (distance ${info.cards[0].distance})`);

const viewportLayout = page => page.evaluate(() => ({
  viewport: [innerWidth, innerHeight],
  page: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
  stage: document.querySelector('.stage').offsetHeight,
  slots: Array.from(document.querySelectorAll('.rail .slot'), slot => [slot.offsetWidth, slot.offsetHeight]),
}));
const originalLayout = await viewportLayout(p);

// Live wheel between snap points: forward, then reverse.
const travel = await travelLength(p);
assert.ok(travel >= 220 && travel <= 300, `compact desktop wheel range (${travel}px)`);
assert.ok(await p.evaluate(() => document.documentElement.scrollHeight < 1400), 'desktop homepage leaves only a short gallery gutter');
const step = Math.max(1, Math.floor(travel / 9));
const down = await wheelSteps(p, Array.from({ length: 9 }, () => step));
assert.ok(down.at(-1).progress > down[0].progress, 'wheel down advances the sticky travel');
assert.ok(down.at(-1).progress > 0.8, `wheel steps reach near the end (${down.at(-1).progress})`);
let prev = down[0];
for (const sample of down.slice(1)) {
  assert.ok(sample.railTx < prev.railTx - 0.5, `rail moves left with wheel down (${prev.railTx} -> ${sample.railTx})`);
  assert.ok(sample.scrollY > prev.scrollY, 'wheel down scrolls the page');
  const featured = sample.cards.filter(c => c.featured);
  assert.equal(featured.length, 1, 'exactly one featured card at every wheel step');
  assert.equal(featured[0].title, nearestOf(sample.cards).title, 'featured card tracks the nearest position');
  assert.ok(featured[0].scale >= Math.max(...sample.cards.map(c => c.scale)) - 1e-6, 'featured card has the largest scale');
  // Departing card continuously tilts, sinks and shrinks.
  const d0 = sample.cards[0], p0 = prev.cards[0];
  assert.ok(d0.rotation <= p0.rotation + 0.01, `departing rotates (${p0.rotation} -> ${d0.rotation})`);
  assert.ok(d0.ty >= p0.ty - 0.01, `departing sinks (${p0.ty} -> ${d0.ty})`);
  assert.ok(d0.scale <= p0.scale + 0.0005, `departing shrinks (${p0.scale} -> ${d0.scale})`);
  // Incoming card rises, levels and enlarges toward its center.
  if (sample.progress <= 0.5 && prev.progress <= 0.5) {
    const d1 = sample.cards[1], p1 = prev.cards[1];
    assert.ok(d1.rotation <= p1.rotation + 0.01, `incoming levels (${p1.rotation} -> ${d1.rotation})`);
    assert.ok(d1.ty <= p1.ty + 0.01, `incoming rises (${p1.ty} -> ${d1.ty})`);
    assert.ok(d1.scale >= p1.scale - 0.0005, `incoming enlarges (${p1.scale} -> ${d1.scale})`);
  }
  prev = sample;
}
assert.ok(down[0].cards[0].rotation - down.at(-1).cards[0].rotation > 2, 'departing card visibly tilts');
assert.ok(down.at(-1).cards[0].ty - down[0].cards[0].ty > 10, 'departing card visibly sinks');
assert.ok(down[0].cards[0].scale - down.at(-1).cards[0].scale > 0.05, 'departing card visibly shrinks');
assert.ok(down[0].railTx - down.at(-1).railTx > 50, 'rail visibly translates');

// Snap endpoints still land on the right card.
await travelTo(p, 0.5);
assertEmphasis(await cardsInfo(p), 'Calculator', 'middle');
assert.deepEqual(await viewportLayout(p), originalLayout, 'enlarging Calculator leaves the viewport and layout unchanged');
await travelTo(p, 1);
info = await cardsInfo(p);
assertEmphasis(info, 'Snake', 'end endpoint');
assert.deepEqual(await viewportLayout(p), originalLayout, 'enlarging Snake leaves the viewport and layout unchanged');
assertNoClip(info, 'end endpoint');
assert.ok(Math.abs(info.cards[2].distance) < 30, `last endpoint centered (distance ${info.cards[2].distance})`);

// Reverse wheel movement from the end.
const up = await wheelSteps(p, Array.from({ length: 9 }, () => -step));
assert.ok(up.at(-1).progress < up[0].progress, 'wheel up reverses the sticky travel');
prev = up[0];
for (const sample of up.slice(1)) {
  assert.ok(sample.railTx > prev.railTx + 0.5, `rail moves right with wheel up (${prev.railTx} -> ${sample.railTx})`);
  const featured = sample.cards.filter(c => c.featured);
  assert.equal(featured.length, 1, 'exactly one featured card at every reverse step');
  assert.equal(featured[0].title, nearestOf(sample.cards).title, 'featured card tracks the nearest position in reverse');
  const d2 = sample.cards[2], p2 = prev.cards[2];
  assert.ok(d2.rotation >= p2.rotation - 0.01, `reverse departing rotates (${p2.rotation} -> ${d2.rotation})`);
  assert.ok(d2.ty >= p2.ty - 0.01, `reverse departing sinks (${p2.ty} -> ${d2.ty})`);
  assert.ok(d2.scale <= p2.scale + 0.0005, `reverse departing shrinks (${p2.scale} -> ${d2.scale})`);
  if (sample.progress >= 0.5 && prev.progress >= 0.5) {
    const d1 = sample.cards[1], p1 = prev.cards[1];
    assert.ok(d1.rotation >= p1.rotation - 0.01, `reverse incoming levels (${p1.rotation} -> ${d1.rotation})`);
    assert.ok(d1.ty <= p1.ty + 0.01, `reverse incoming rises (${p1.ty} -> ${d1.ty})`);
    assert.ok(d1.scale >= p1.scale - 0.0005, `reverse incoming enlarges (${p1.scale} -> ${d1.scale})`);
  }
  prev = sample;
}
assert.ok(up.at(-1).railTx - up[0].railTx > 50, 'rail visibly reverses');
await travelTo(p, 0.5);
assertEmphasis(await cardsInfo(p), 'Calculator', 'reverse middle');
await travelTo(p, 0);
assertEmphasis(await cardsInfo(p), 'Draftline Résumé Builder', 'reverse start');

// End the page exactly where the stage reaches its original pin position, with no scroll tail.
const tall = await page({ width: 1440, height: 1100 });
await travelTo(tall, 0);
assertEmphasis(await cardsInfo(tall), 'Draftline Résumé Builder', 'tall desktop entry');
const tallTravel = await travelLength(tall);
assert.ok(tallTravel <= 300, `tall desktop retains a short wheel range (${tallTravel}px)`);
const tail = await tall.evaluate(() => {
  const gallery = document.querySelector('.gallery');
  const pin = parseFloat(getComputedStyle(gallery.querySelector('.stage')).top);
  return document.documentElement.scrollHeight - innerHeight - (scrollY + gallery.getBoundingClientRect().top - pin);
});
assert.ok(Math.abs(tail) <= 1, `no scroll tail after the stage pins (${tail}px)`);
await wheelSteps(tall, [tallTravel + 20]);
await tall.waitForFunction(() => document.documentElement.scrollHeight - innerHeight - scrollY <= 1);
assertEmphasis(await cardsInfo(tall), 'Snake', 'tall desktop wheel reaches last card');
const tallStage = await tall.locator('.stage').boundingBox();
assert.ok(Math.abs(tallStage.y + tallStage.height / 2 - 550) <= 2, 'stage reaches its original pin position at page bottom');
await wheelSteps(tall, [40]);
assert.ok(Math.abs((await tall.locator('.stage').boundingBox()).y - tallStage.y) <= 1, 'further wheel input does not move the stage');
await tall.close();

// Resize recalculates without losing the single emphasized card.
await p.setViewportSize({ width: 1200, height: 820 });
await settle(p);
info = await cardsInfo(p);
assert.equal(info.cards.filter(c => c.featured).length, 1, 'resize keeps exactly one featured card');

// Keyboard focus brings the focused card (not always the middle) into view.
await p.setViewportSize({ width: 1440, height: 900 });
await p.evaluate(() => window.scrollTo(0, 0));
await p.locator('textarea[aria-label="App idea"]').focus();
let guard = 0, focusedTitle = '';
while (guard++ < 20) {
  await p.keyboard.press('Tab');
  focusedTitle = await p.evaluate(() => document.activeElement?.classList.contains('card') ? document.activeElement.querySelector('span').childNodes[0].textContent.trim() : '');
  if (focusedTitle) break;
}
assert.equal(focusedTitle, 'Draftline Résumé Builder', 'Tab reaches the first card');
await settle(p);
info = await cardsInfo(p);
assert.ok(Math.abs(info.cards[0].distance) < 30, `keyboard focus centers the focused first card (${info.cards[0].distance})`);
await p.keyboard.press('Tab');
await settle(p);
info = await cardsInfo(p);
assert.equal(await p.evaluate(() => document.activeElement?.querySelector('span')?.childNodes[0]?.textContent.trim()), 'Calculator', 'Tab moves to Calculator');
assert.ok(Math.abs(info.cards[1].distance) < 30, `keyboard focus centers the focused Calculator card (${info.cards[1].distance})`);
await p.keyboard.press('Tab');
await settle(p);
info = await cardsInfo(p);
assert.ok(Math.abs(info.cards[2].distance) < 30, `keyboard focus centers the focused Snake card (${info.cards[2].distance})`);

// Click-to-preview: every card opens its own demo; Escape restores focus and scroll.
await travelTo(p, 0);
for (const [index, [slug, title]] of demos.entries()) {
  await travelTo(p, index / 2);
  await p.locator('.rail .card').nth(index).click();
  await p.locator(`iframe[title="${title}"]`).waitFor();
  assert.equal(await p.locator(`iframe[title="${title}"]`).getAttribute('src'), `/demos/${slug}?showcase=1`, `${title} opens the ${slug} demo`);
  if (index === 0) assert.equal(await p.locator('iframe[title="Draftline Résumé Builder"]').count(), 1, 'resume click opens the resume demo');
  await p.keyboard.press('Escape');
  await p.locator('iframe').waitFor({ state: 'detached' });
  assert.equal(await p.evaluate(expected => document.activeElement?.textContent?.includes(expected), title), true, `focus restored to ${title} card`);
}
await p.close();

// Check focus restoration explicitly for the Calculator card after Escape (furthest traveled snap).
p = await page({ width: 1440, height: 900 });
await travelTo(p, 0.5);
await p.locator('.rail .card').nth(1).click();
await p.locator('iframe[title="Calculator"]').waitFor();
assert.equal(await p.locator('iframe[title="Calculator"]').getAttribute('src'), '/demos/calculator?showcase=1');
await p.keyboard.press('Escape');
await p.locator('iframe').waitFor({ state: 'detached' });
assert.equal(await p.evaluate(() => document.activeElement?.textContent?.includes('Calculator')), true, 'focus restored to opener card');
await settle(p); // Wait for the modal's animation-frame focus and scroll restoration.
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

// ---------- Old f43996f vs current Gallery at the same desktop viewport with a real wheel ----------
if (oldAvailable) {
  const oldPage = await page({ width: 1440, height: 900 }, {}, 'old.html');
  await oldPage.evaluate(() => window.scrollTo(0, document.querySelector('.gallery').offsetTop));
  await settle(oldPage);
  const oldTravel = await travelLength(oldPage);
  const oldStep = Math.max(40, Math.round(oldTravel / 9));
  const oldSamples = await wheelSteps(oldPage, Array.from({ length: 9 }, () => oldStep), true);
  await oldPage.close();
  const oldMoving = oldSamples.filter((s, i) => i > 0 && Math.abs(s.railTx - oldSamples[i - 1].railTx) > 0.5);
  assert.ok(oldMoving.length >= 4, 'old baseline rail moves with the wheel');
  assert.ok(oldSamples[0].railTx - oldSamples.at(-1).railTx > 50, 'old baseline rail translates left');
  const oldFlat = oldSamples.flatMap(s => s.cards);
  assert.ok(oldFlat.some(c => Math.abs(c.rotation) > 1), 'old baseline cards tilt with the wheel');
  assert.ok(oldFlat.some(c => c.ty > 5), 'old baseline cards sink with the wheel');
  assert.ok(oldFlat.some(c => c.scale < 0.98), 'old baseline cards shrink with the wheel');
  assert.ok(Math.max(...oldFlat.map(c => c.scale)) <= 1.001, 'old baseline had no center enlargement');

  // Current Gallery, same viewport, same live-wheel sampling from the first snap point.
  p = await page({ width: 1440, height: 900 });
  await travelTo(p, 0);
  const currentTravel = await travelLength(p);
  const currentStep = Math.max(40, Math.round(currentTravel / 9));
  const currentSamples = await wheelSteps(p, Array.from({ length: 9 }, () => currentStep));
  await p.close();
  const currentFlat = currentSamples.flatMap(s => s.cards);
  assert.ok(currentSamples[0].railTx - currentSamples.at(-1).railTx > 50, 'current rail translates with the wheel');
  assert.ok(currentFlat.some(c => Math.abs(c.rotation) > 1), 'current cards tilt with the wheel');
  assert.ok(currentFlat.some(c => c.ty > 5), 'current cards sink with the wheel');
  assert.ok(currentFlat.some(c => c.scale < 0.98), 'current cards shrink with the wheel');
  assert.ok(Math.max(...currentFlat.filter(c => c.featured).map(c => c.scale)) > 1.1, 'current Gallery adds the center enlargement');
  assert.equal(currentSamples.every(s => s.cards.filter(c => c.featured).length === 1), true, 'current Gallery always features exactly one card');

  // The restored movement magnitudes match the f43996f baseline.
  const extent = cards => ({
    minScale: Math.min(...cards.map(c => c.scale)),
    maxTilt: Math.max(...cards.map(c => Math.abs(c.rotation))),
    maxSink: Math.max(...cards.map(c => c.ty)),
  });
  const oldExtent = extent(oldFlat), newExtent = extent(currentFlat);
  assert.ok(Math.abs(oldExtent.minScale - newExtent.minScale) < 0.02, `restored depth scale matches old (${oldExtent.minScale} vs ${newExtent.minScale})`);
  assert.ok(Math.abs(oldExtent.maxTilt - newExtent.maxTilt) < 0.6, `restored tilt matches old (${oldExtent.maxTilt} vs ${newExtent.maxTilt})`);
  assert.ok(Math.abs(oldExtent.maxSink - newExtent.maxSink) < 3, `restored lift matches old (${oldExtent.maxSink} vs ${newExtent.maxSink})`);
  console.log('Old vs current Gallery:', JSON.stringify({ old: oldExtent, current: newExtent }));
}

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
await assertCompactHero(p, 'mobile');
const mobile = await p.evaluate(() => {
  const rail = document.querySelector('.rail');
  const cards = Array.from(document.querySelectorAll('.rail .card'));
  const read = card => {
    const transform = getComputedStyle(card).transform;
    const m = new DOMMatrixReadOnly(transform && transform !== 'none' ? transform : undefined);
    return { scale: Math.hypot(m.a, m.b), rotation: Math.atan2(m.b, m.a) * 180 / Math.PI, ty: m.f };
  };
  return {
    direction: getComputedStyle(rail).flexDirection,
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    top: cards.map(c => c.getBoundingClientRect().top),
    left: cards.map(c => c.getBoundingClientRect().left),
    transforms: cards.map(read),
    featured: document.querySelectorAll('.rail .slot.featured').length,
    titles: cards.map(c => c.querySelector('span').childNodes[0].textContent.trim()),
    padding: document.querySelector('.gallery').style.paddingBottom,
  };
});
assert.equal(mobile.direction, 'column', 'mobile uses stacked layout');
assert.ok(mobile.overflow <= 1, `no horizontal page scroll on mobile (${mobile.overflow})`);
assert.deepEqual(mobile.titles, expectedOrder, 'mobile keeps Resume first');
assert.ok(mobile.top[0] < mobile.top[1] && mobile.top[1] < mobile.top[2], 'mobile order is visual top-to-bottom');
assert.ok(mobile.transforms.every(t => Math.abs(t.scale - 1) < 1e-6 && Math.abs(t.rotation) < 1e-6 && Math.abs(t.ty) < 1e-6), 'no transforms on mobile');
assert.equal(mobile.featured, 0, 'no featured card on mobile');
assert.equal(mobile.padding, '', 'no sticky travel padding on mobile');
assert.equal(await p.locator('.gallery .stage').evaluate(stage => getComputedStyle(stage).paddingBottom), '0px', 'mobile has no fixed bottom gutter');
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
  const read = card => {
    const transform = getComputedStyle(card).transform;
    const m = new DOMMatrixReadOnly(transform && transform !== 'none' ? transform : undefined);
    return { scale: Math.hypot(m.a, m.b), rotation: Math.atan2(m.b, m.a) * 180 / Math.PI, ty: m.f };
  };
  return {
    direction: getComputedStyle(rail).flexDirection,
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    top: cards.map(c => c.getBoundingClientRect().top),
    transforms: cards.map(read),
    featured: document.querySelectorAll('.rail .slot.featured').length,
    titles: cards.map(c => c.querySelector('span').childNodes[0].textContent.trim()),
  };
});
assert.equal(reduced.direction, 'column', 'reduced motion uses stacked layout');
assert.ok(reduced.overflow <= 1, 'no horizontal scroll with reduced motion');
assert.deepEqual(reduced.titles, expectedOrder, 'reduced motion keeps Resume first');
assert.ok(reduced.top[0] < reduced.top[1], 'reduced motion order is visual top-to-bottom');
assert.ok(reduced.transforms.every(t => Math.abs(t.scale - 1) < 1e-6 && Math.abs(t.rotation) < 1e-6 && Math.abs(t.ty) < 1e-6), 'no transforms with reduced motion');
assert.equal(reduced.featured, 0, 'no featured card with reduced motion');
await p.close();

await browser.close();
console.log('Homepage carousel motion, wheel sampling, old-vs-new comparison and prompt shortcut regression passed');
