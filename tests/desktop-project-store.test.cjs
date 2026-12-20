const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const readline = require('node:readline');
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch (error) {
  if (error.code !== 'MODULE_NOT_FOUND') throw error;
}

test('migrate a browser project and shelf, save before the desktop window closes, reopen from disk', {
  skip: !chromium && 'requires Playwright Chromium',
}, async (t) => {
  const library = await fs.mkdtemp(path.join(os.tmpdir(), 'au-desktop-test-'));
  const server = spawn('python3', ['-B', 'server.py', '--library', library, '--port', '0', '--parent-pipe'], {
    cwd: path.resolve(__dirname, '..'),
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  t.after(async () => {
    server.stdin.end();
    if (server.exitCode === null) await once(server, 'exit');
    await fs.rm(library, { recursive: true, force: true });
  });
  const output = readline.createInterface({ input: server.stdout });
  const startup = await Promise.race([
    once(output, 'line').then(([line]) => JSON.parse(line)),
    once(server, 'exit').then(() => { throw Error('desktop server stopped before startup'); }),
  ]);
  output.close();
  const url = 'http://127.0.0.1:' + startup.port + '/';
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
  t.after(() => browser.close());
  const web = await browser.newPage();

  // Earlier versions used the same app UI with projects only in IndexedDB.
  await web.route('**/api/health', (route) => route.fulfill({ json: { version: 4 } }));
  await web.goto(url);
  await web.evaluate(() => window.AUDesktopReady);
  const old = await web.evaluate(async () => {
    const db = await new Promise((resolve) => {
      const req = indexedDB.open('peichuang-detail-board-v1');
      req.onsuccess = () => resolve(req.result);
    });
    const store = ProjectStore.create(db);
    const [meta] = await store.list();
    await store.rename(meta.id, '老项目');
    const { graph } = await store.load(meta.id);
    graph.nodes.find((n) => n.kind === 'brief').data.text = '原内容';
    const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a7WQAAAAASUVORK5CYII=';
    graph.nodes.find((n) => n.kind === 'image').data.image = image;
    await store.save(meta.id, graph, { x: 120, y: 180, z: 0.64 });
    await store.assets([{ name: '旧素材', image }]);
    db.close();
    return { id: meta.id, image, edges: graph.edges };
  });
  await web.unroute('**/api/health');
  await web.goto(url + '?desktop=1');
  const migrated = await web.evaluate(() => window.AUDesktopReady);
  assert.equal(migrated.migrated, 1);
  assert.equal(migrated.projectCount, 1);
  const desktop = await browser.newPage();
  await desktop.goto(url + '?desktop=1');
  await desktop.evaluate(() => window.AUDesktopReady);
  await desktop.getByRole('button', { name: '进入工作台', exact: true }).click();
  const brief = desktop.locator('#cards [data-id="brief"] textarea').first();
  assert.equal(await brief.inputValue(), '原内容');
  const writes = [];
  desktop.on('request', (request) => {
    if (request.url().endsWith('/api/desktop/store') && request.method() === 'POST') {
      const body = request.postDataJSON();
      if (body.action === 'save') writes.push(body);
    }
  });
  await brief.fill('关闭前的最后一个修改');
  assert.equal(await desktop.evaluate(() => window.AUDesktopFlush()), true);
  await desktop.close();
  assert.ok(writes.length > 0);
  assert.ok(writes[0].snapshot.mediaPool.urls[0].desktopAsset);
  assert.ok(!JSON.stringify(writes).includes(old.image));

  const next = await browser.newPage();
  await next.goto(url + '?desktop=1');
  assert.equal((await next.evaluate(() => window.AUDesktopReady)).projectCount, 1);
  const restored = await next.evaluate(async (id) => {
    const store = ProjectStore.desktopStore(null);
    const [meta] = await store.list();
    return { meta, loaded: await store.load(id), assets: await store.assets() };
  }, old.id);
  assert.equal(restored.meta.name, '老项目');
  assert.equal(restored.meta.id, old.id);
  assert.deepEqual(restored.loaded.graph.edges, old.edges);
  assert.equal(restored.loaded.graph.nodes.find((n) => n.kind === 'brief').data.text, '关闭前的最后一个修改');
  assert.equal(restored.loaded.graph.nodes.find((n) => n.kind === 'image').data.image, old.image);
  assert.deepEqual(restored.assets, [{ name: '旧素材', image: old.image }]);
  await web.reload();
  assert.deepEqual(await web.evaluate(() => window.AUDesktopReady), { migrated: 0, existing: 1, projectCount: 1 });
});
