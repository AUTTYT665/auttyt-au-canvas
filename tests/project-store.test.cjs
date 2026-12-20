const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch (error) {
  if (error.code !== 'MODULE_NOT_FOUND') throw error;
}

test(
  'project storage in real IndexedDB',
  { skip: !chromium && 'requires Playwright Chromium' },
  async (t) => {
    const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
    t.after(() => browser.close());
    const context = await browser.newContext();
    async function openWindow() {
      const page = await context.newPage();
      await page.route('http://127.0.0.1:38761/test', (route) =>
        route.fulfill({ contentType: 'text/html', body: '<title>test</title>' }),
      );
      await page.goto('http://127.0.0.1:38761/test');
      await page.addScriptTag({ path: path.resolve(__dirname, '../project-store.js') });
      await page.evaluate(() => {
        window.openDatabase = (name) =>
          new Promise((resolve, reject) => {
            const request = indexedDB.open(name, 1);
            request.onupgradeneeded = () => request.result.createObjectStore('work');
            request.onsuccess = () => {
              window.db = request.result;
              window.ps = ProjectStore.create(db);
              resolve();
            };
            request.onerror = () => reject(request.error);
          });
        window.write = (key, value) =>
          new Promise((resolve, reject) => {
            const tx = db.transaction('work', 'readwrite');
            tx.objectStore('work').put(value, key);
            tx.oncomplete = resolve;
            tx.onabort = () => reject(tx.error);
          });
        window.read = (key) =>
          new Promise((resolve, reject) => {
            const req = db.transaction('work').objectStore('work').get(key);
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
          });
        window.graph = (label) => ({
          nodes: [{ id: 'n', kind: 'image', x: 11, y: 42, data: { label, image: 'large-image-bytes' } }],
          edges: [],
        });
        window.view = { x: -145, y: 97, z: 0.64 };
      });
      return page;
    }
    const [a, b] = await Promise.all([openWindow(), openWindow()]);

    await t.test('two windows initialize one migrated project without touching the old keys', async () => {
      await Promise.all([a, b].map((page) => page.evaluate(() => openDatabase('project-migration-test'))));
      await a.evaluate(async () => {
        await write('active', { graph: graph('legacy-only'), view });
        await write('image-assets', [{ image: 'shared-asset' }]);
      });
      const [first, same] = await Promise.all(
        [a, b].map((page) => page.evaluate(() => ps.initialize(graph('default')))),
      );
      assert.equal(first.id, same.id);
      assert.equal(first.name, '电商详情');
      const state = await a.evaluate(
        async (id) => ({
          rows: await ps.list(),
          loaded: await ps.load(id),
          legacy: await read('active'),
          assets: await read('image-assets'),
        }),
        first.id,
      );
      assert.deepEqual(state.loaded, state.legacy);
      assert.equal(state.legacy.graph.nodes[0].data.label, 'legacy-only');
      assert.equal(state.rows.length, 1);
      assert.equal(state.rows[0].assetCount, 1);
      assert.ok(!JSON.stringify(state.rows).includes('large-image-bytes'));
      assert.deepEqual(state.assets, [{ image: 'shared-asset' }]);
    });

    await t.test(
      'save snapshots the caller immediately, keeps rename and touch, isolates projects, rejects stale tabs',
      async () => {
        const [first] = await a.evaluate(() => ps.list());
        const other = await a.evaluate(() => ps.create('第二项目', graph('project-two')));
        await Promise.all([a, b].map((page) => page.evaluate((id) => ps.load(id), first.id)));
        const [renamed] = await Promise.all([
          b.evaluate((id) => ps.rename(id, '新名称'), first.id),
          a.evaluate(async (id) => {
            const local = graph('saved-value');
            const pending = ps.save(id, local, view);
            local.nodes[0].data.label = 'mutated-after-save-call';
            return pending;
          }, first.id),
          a.evaluate((id) => ps.touch(id), other.id),
        ]);
        assert.equal(renamed.name, '新名称');
        let list = await a.evaluate(() => ps.list());
        assert.equal(list.find((p) => p.id === first.id).name, '新名称');
        const stale = await b.evaluate(async (id) => {
          try {
            await ps.save(id, graph('must-not-overwrite'), null);
          } catch (error) {
            return error.code;
          }
        }, first.id);
        assert.equal(stale, 'PROJECT_CONFLICT');
        const state = await a.evaluate(
          async ([id, other]) => [await ps.load(id), await ps.load(other)],
          [first.id, other.id],
        );
        assert.equal(state[0].graph.nodes[0].data.label, 'saved-value');
        assert.equal(state[1].graph.nodes[0].data.label, 'project-two');
        assert.equal(state[0].view.z, 0.64);
        // A rename/touch from another tab does not invalidate a loaded graph.
        await b.evaluate(async (id) => {
          await ps.rename(id, '再改名');
          await ps.touch(id);
        }, first.id);
        await a.evaluate((id) => ps.save(id, graph('fresh'), null), first.id);
        list = await a.evaluate(() => ps.list());
        assert.equal(list.find((p) => p.id === first.id).name, '再改名');
        assert.equal((await b.evaluate((id) => ps.load(id), first.id)).graph.nodes[0].data.label, 'fresh');
      },
    );

    await t.test('corrupt migration or snapshot is reported and remains recoverable', async () => {
      const result = await a.evaluate(async () => {
        db.close();
        await openDatabase('project-corruption-test');
        const broken = { graph: { nodes: null, edges: [] }, view };
        await write('active', broken);
        let code;
        try {
          await ps.initialize(graph('default'));
        } catch (error) {
          code = error.code;
        }
        return { code, original: await read('active'), marker: await read('project:index:v1') };
      });
      assert.equal(result.code, 'PROJECT_CORRUPT');
      assert.equal(result.original.graph.nodes, null);
      assert.equal(result.marker, undefined);
      const later = await b.evaluate(async () => {
        db.close();
        await openDatabase('project-missing-test');
        const item = await ps.initialize(graph('first'));
        await write('project:graph:' + item.id, { graph: null, view: null });
        let code, saveError;
        try {
          await ps.load(item.id);
        } catch (error) {
          code = error.code;
        }
        try {
          await ps.save(item.id, graph('must-not-replace'), null);
        } catch (error) {
          saveError = error.code;
        }
        return { code, saveError, snapshot: await read('project:graph:' + item.id) };
      });
      assert.equal(later.code, 'PROJECT_CORRUPT');
      assert.equal(later.saveError, 'PROJECT_NOT_LOADED');
      assert.equal(later.snapshot.graph, null);
    });

    await t.test('overlapping writes in one window commit in order and never cross project ids', async () => {
      const result = await a.evaluate(async () => {
        db.close();
        await openDatabase('project-overlap-test');
        const first = await ps.initialize(graph('one'));
        const second = await ps.create('二', graph('two'));
        const writes = await Promise.all([
          ps.save(first.id, graph('one-1'), view),
          ps.save(second.id, graph('two-1'), null),
          ps.save(first.id, graph('one-2'), view),
        ]);
        return {
          revs: writes.map((meta) => meta.graphRevision),
          a: await ps.load(first.id),
          b: await ps.load(second.id),
        };
      });
      assert.deepEqual(result.revs, [2, 2, 3]);
      assert.equal(result.a.graph.nodes[0].data.label, 'one-2');
      assert.equal(result.b.graph.nodes[0].data.label, 'two-1');
    });
  },
);
