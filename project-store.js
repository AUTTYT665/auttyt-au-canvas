(() => {
  'use strict';

  const ROOT_KEY = 'project:index:v1';
  const META = 'project:meta:';
  const SNAPSHOT = 'project:graph:';
  const range = (prefix) => IDBKeyRange.bound(prefix, prefix + '\uffff');
  const hasText = (value) => typeof value === 'string' && value.trim().length > 0;
  const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
  const integer = (value) => Number.isSafeInteger(value) && value >= 0;

  function problem(code, message) {
    const error = new Error(message);
    error.code = code;
    return error;
  }
  function damaged(message) {
    return problem('PROJECT_CORRUPT', message + '。已保留原始数据。');
  }
  function checkName(name) {
    if (!hasText(name)) throw problem('PROJECT_NAME', '请输入项目名称。');
    return name.trim();
  }
  function checkView(view) {
    if (view == null) return;
    if (!record(view) || ![view.x, view.y, view.z].every(Number.isFinite) || view.z <= 0) {
      throw damaged('画布视口格式无效');
    }
  }

  function summarize(graph) {
    if (!record(graph) || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) {
      throw damaged('画布缺少节点或连线列表');
    }
    const ids = new Set();
    const definitions = globalThis.CanvasTypes?.definitions;
    let assetCount = 0;
    const nodes = graph.nodes.map((node) => {
      if (
        !record(node) ||
        !hasText(node.id) ||
        ids.has(node.id) ||
        !hasText(node.kind) ||
        !Number.isFinite(node.x) ||
        !Number.isFinite(node.y) ||
        !record(node.data) ||
        (definitions && !Object.hasOwn(definitions, node.kind))
      ) {
        throw damaged('画布节点格式无效');
      }
      ids.add(node.id);
      if (hasText(node.data.image) || hasText(node.data.media)) assetCount++;
      const width = definitions?.[node.kind]?.width || 280;
      return {
        id: node.id,
        kind: node.kind,
        x: node.x,
        y: node.y,
        w: Number.isFinite(node.w) && node.w > 0 ? node.w : width,
        h: Number.isFinite(node.h) && node.h > 0 ? node.h : 180,
      };
    });
    const edges = [];
    for (const edge of graph.edges) {
      if (!record(edge) || !ids.has(edge.source) || !ids.has(edge.target) || edge.source === edge.target) {
        throw damaged('画布连线引用的节点无效');
      }
      // A thumbnail needs a bounded number of paths; the snapshot retains every edge.
      if (edges.length < 256) edges.push({ source: edge.source, target: edge.target });
    }
    const linkError = globalThis.CanvasLinks?.validate(graph.nodes, graph.edges).error;
    if (linkError) throw damaged(linkError);
    return { nodeCount: nodes.length, edgeCount: graph.edges.length, assetCount, preview: { nodes, edges } };
  }

  function checkMeta(meta, id) {
    if (meta === undefined) throw problem('PROJECT_MISSING', '项目不存在或记录缺失。已保留原始数据。');
    if (
      !record(meta) ||
      !hasText(meta.id) ||
      meta.id !== id ||
      !hasText(meta.name) ||
      ![meta.createdAt, meta.updatedAt, meta.lastOpenedAt].every(Number.isFinite) ||
      ![meta.nodeCount, meta.edgeCount, meta.assetCount, meta.graphRevision].every(integer) ||
      !meta.graphRevision ||
      !record(meta.preview) ||
      !Array.isArray(meta.preview.nodes) ||
      !Array.isArray(meta.preview.edges) ||
      meta.nodeCount !== meta.preview.nodes.length
    ) {
      throw damaged('项目索引格式无效');
    }
    return meta;
  }

  function checkRoot(root) {
    if (!record(root) || root.version !== 1 || !hasText(root.firstId)) throw damaged('项目库索引无效');
    return root.firstId;
  }

  function checkSnapshot(snapshot) {
    if (!record(snapshot)) throw damaged('项目画布快照缺失或损坏');
    checkView(snapshot.view);
    return summarize(snapshot.graph);
  }

  function create(db) {
    // A revision belongs to this window's last loaded/saved snapshot, not to
    // the last metadata row it listed, renamed, or opened on the home screen.
    const known = new Map();

    // All dependent IndexedDB requests are enqueued from native IDB callbacks;
    // this keeps Safari transactions active. Publish results only after commit.
    function transaction(mode, run) {
      return new Promise((resolve, reject) => {
        const tx = db.transaction('work', mode);
        const store = tx.objectStore('work');
        let result, failure, onCommit;
        const guarded = (fn) => () => {
          if (failure) return;
          try {
            fn();
          } catch (error) {
            failure = error;
            tx.abort();
          }
        };
        const read = (request, accept) => {
          request.onsuccess = guarded(() => accept(request.result));
        };
        const finish = (value, committed) => {
          result = value;
          onCommit = committed;
        };
        tx.oncomplete = () => {
          if (onCommit) onCommit();
          resolve(result);
        };
        tx.onabort = () => reject(failure || tx.error || new Error('项目存储事务已取消。'));
        guarded(() => run(store, read, finish))();
      });
    }

    function insert(store, name, snapshot, summary, finish, first = false, importInfo) {
      const id = crypto.randomUUID(),
        now = Date.now();
      const meta = {
        id,
        name: checkName(name),
        createdAt: now,
        updatedAt: now,
        lastOpenedAt: 0,
        graphRevision: 1,
        ...summary,
        ...(importInfo ? { importInfo } : {}),
      };
      store.add(snapshot, SNAPSHOT + id);
      store.add(meta, META + id);
      if (first) store.add({ version: 1, firstId: id }, ROOT_KEY);
      finish(meta, () => known.set(id, 1));
      return id;
    }

    function initialize(defaultGraph) {
      return transaction('readwrite', (store, read, finish) => {
        read(store.get(ROOT_KEY), (root) => {
          if (root !== undefined) {
            const id = checkRoot(root);
            read(store.get(META + id), (raw) => {
              const meta = checkMeta(raw, id);
              read(store.getKey(SNAPSHOT + id), (key) => {
                if (key === undefined) throw damaged('首个项目的画布快照缺失');
                finish(meta);
              });
            });
            return;
          }
          read(store.getKey(range('project:')), (existing) => {
            if (existing !== undefined) throw damaged('已有项目记录但缺少有效索引');
            read(store.getKey('active'), (key) => {
              const migrate = (snapshot) =>
                insert(store, '电商详情', snapshot, checkSnapshot(snapshot), finish, true);
              if (key === undefined) migrate({ graph: defaultGraph, view: null });
              else read(store.get('active'), migrate); // Keep the legacy record as a recovery copy.
            });
          });
        });
      });
    }

    function list() {
      return transaction('readonly', (store, read, finish) => {
        read(store.get(ROOT_KEY), checkRoot);
        const metas = [];
        read(store.openCursor(range(META)), (cursor) => {
          if (cursor) {
            metas.push(checkMeta(cursor.value, cursor.key.slice(META.length)));
            cursor.continue();
            return;
          }
          finish(
            metas.sort(
              (a, b) =>
                b.lastOpenedAt - a.lastOpenedAt ||
                b.updatedAt - a.updatedAt ||
                b.createdAt - a.createdAt ||
                a.id.localeCompare(b.id),
            ),
          );
        });
      });
    }

    function createProject(name, graph) {
      return transaction('readwrite', (store, read, finish) => {
        read(store.get(ROOT_KEY), checkRoot);
        insert(store, name, { graph, view: null }, summarize(graph), finish);
      });
    }
    function importProject(name, graph, view, info, reuse = false) {
      checkView(view);
      const summary = summarize(graph);
      const snapshot = window.ProjectMedia.pack(graph, view);
      return transaction('readwrite', (store, read, finish) => {
        read(store.get(ROOT_KEY), checkRoot);
        const sourceKey = 'project:source:' + info.sha256;
        read(store.get(sourceKey), (existingId) => {
          if (existingId && reuse) {
            read(store.get(META + existingId), (raw) => finish(checkMeta(raw, existingId)));
            return;
          }
          read(store.getAll(range(META)), (metas) => {
            const used = new Set(metas.map((m) => m.name));
            let title = name,
              suffix = 1;
            while (used.has(title)) title = name + ' (' + ++suffix + ')';
            const id = insert(store, title, snapshot, summary, finish, false, info);
            if (!existingId) store.add(id, sourceKey);
          });
        });
      });
    }

    function load(id) {
      return transaction('readonly', (store, read, finish) => {
        read(store.get(META + id), (raw) => {
          const meta = checkMeta(raw, id);
          read(store.get(SNAPSHOT + id), (stored) => {
            const snapshot = stored?.mediaPool ? window.ProjectMedia.unpack(stored) : stored;
            const counts = checkSnapshot(snapshot);
            if (counts.nodeCount !== meta.nodeCount || counts.edgeCount !== meta.edgeCount) {
              throw damaged('项目索引与画布内容不一致');
            }
            finish({ graph: snapshot.graph, view: snapshot.view ?? null }, () =>
              known.set(id, meta.graphRevision),
            );
          });
        });
      }).catch((error) => {
        known.delete(id);
        throw error;
      });
    }

    function save(id, graph, view) {
      return transaction('readwrite', (store, read, finish) => {
        checkView(view);
        const summary = summarize(graph);
        read(store.get(META + id), (raw) => {
          const meta = checkMeta(raw, id);
          if (!known.has(id)) throw problem('PROJECT_NOT_LOADED', '请先打开该项目，再保存画布。');
          if (known.get(id) !== meta.graphRevision) {
            throw problem(
              'PROJECT_CONFLICT',
              '其他窗口已保存了较新的画布。请先导出当前修改，再重新打开该项目。',
            );
          }
          const updated = {
            ...meta,
            ...summary,
            updatedAt: Math.max(Date.now(), meta.updatedAt + 1),
            graphRevision: meta.graphRevision + 1,
          };
          store.put(updated, META + id);
          finish(updated, () => known.set(id, updated.graphRevision));
        });
        read(store.getKey(SNAPSHOT + id), (key) => {
          if (key === undefined) throw damaged('待保存项目的旧快照缺失');
        });
        // IDB clones at put(), before the caller can switch projects or mutate
        // the graph. A stale revision or missing record aborts this whole write.
        const snapshot = graph.nodes.some((n) => n.data.originalType)
          ? window.ProjectMedia.pack(graph, view ?? null)
          : { graph, view: view ?? null };
        store.put(snapshot, SNAPSHOT + id);
      });
    }

    function updateMeta(id, changedFields) {
      return transaction('readwrite', (store, read, finish) => {
        read(store.get(META + id), (raw) => {
          const meta = checkMeta(raw, id);
          const updated = { ...meta, ...changedFields(meta) };
          store.put(updated, META + id);
          finish(updated);
        });
      });
    }

    function assets(items = []) {
      return transaction(items.length ? 'readwrite' : 'readonly', (store, read, finish) => {
        read(store.get('image-assets'), (saved) => {
          const result = saved ?? [];
          if (!Array.isArray(result)) throw damaged('素材库格式无效');
          if (items.length) {
            const seen = new Set(result.map((item) => item.image));
            for (const item of items) {
              if (!seen.has(item.image)) {
                result.push(item);
                seen.add(item.image);
              }
            }
            store.put(result, 'image-assets');
          }
          finish(result);
        });
      });
    }

    // Read the metadata and graph at the same revision while an older tab might be saving.
    function migrationRecord(id) {
      return transaction('readonly', (store, read, finish) => {
        read(store.get(META + id), (raw) => {
          const meta = checkMeta(raw, id);
          read(store.get(SNAPSHOT + id), (rawSnapshot) => {
            const snapshot = window.ProjectMedia.unpack(rawSnapshot);
            const counts = checkSnapshot(snapshot);
            if (counts.nodeCount !== meta.nodeCount || counts.edgeCount !== meta.edgeCount) {
              throw damaged('项目索引与画布内容不一致');
            }
            finish({ meta, snapshot: window.ProjectMedia.pack(snapshot.graph, snapshot.view, true) });
          });
        });
      });
    }

    return {
      initialize,
      list,
      assets,
      migrationRecord,
      hasLegacyProjects: () =>
        transaction('readonly', (store, read, finish) => {
          read(store.getKey(range('project:')), (key) => {
            if (key !== undefined) finish(true);
            else read(store.getKey('active'), (key) => finish(key !== undefined));
          });
        }),
      create: createProject,
      importProject,
      load,
      save,
      rename: (id, name) =>
        updateMeta(id, (meta) => ({
          name: checkName(name),
          updatedAt: Math.max(Date.now(), meta.updatedAt + 1),
        })),
      touch: (id) =>
        updateMeta(id, (meta) => ({ lastOpenedAt: Math.max(Date.now(), meta.lastOpenedAt + 1) })),
    };
  }

  function desktopStore(legacy) {
    const revisions = new Map();
    const mediaRefs = new Map();
    const migration = { migrated: 0, existing: 0 };

    async function request(action, fields = {}) {
      const response = await fetch('/api/desktop/store', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...fields }),
      });
      const data = await response.json();
      if (!response.ok) throw problem(data.code || 'DISK_STORE', data.error || '本机项目库读写失败');
      return data;
    }

    function capture(graph, view) {
      checkView(view);
      return { summary: summarize(graph), snapshot: window.ProjectMedia.pack(graph, view ?? null, true) };
    }

    function remember(id, urls, refs) {
      if (Array.isArray(refs) && refs.length === urls.length) {
        mediaRefs.set(id, new Map(urls.map((url, i) => [url, refs[i]])));
      } else {
        mediaRefs.delete(id);
      }
    }

    function receiveMeta(result) {
      const { assetRefs, ...meta } = result;
      checkMeta(meta, meta.id);
      revisions.set(meta.id, meta.graphRevision);
      return meta;
    }

    async function initialize(graph) {
      let firstId;
      if (legacy && await legacy.hasLegacyProjects()) {
        firstId = (await legacy.initialize(graph)).id;
        const diskIds = new Set((await request('list')).map((meta) => meta.id));
        for (const { id } of await legacy.list()) {
          if (diskIds.has(id)) {
            migration.existing++;
            continue;
          }
          const result = await request('migrate', await legacy.migrationRecord(id));
          if (result.status === 'imported') migration.migrated++;
          else migration.existing++;
        }
      }
      if (legacy) {
        const savedAssets = await legacy.assets();
        if (savedAssets.length) await request('assets', { items: savedAssets });
      }
      if (firstId) {
        const first = (await request('list')).find((meta) => meta.id === firstId);
        if (first) return first;
      }
      return receiveMeta(await request('initialize', capture(graph, null)));
    }

    async function load(id) {
      revisions.delete(id);
      mediaRefs.delete(id);
      const { snapshot, revision, assetRefs } = await request('load', { id });
      const urls = snapshot.mediaPool?.urls || [];
      const loaded = window.ProjectMedia.unpack(snapshot);
      checkSnapshot(loaded);
      revisions.set(id, revision);
      remember(id, urls, assetRefs);
      return loaded;
    }

    async function save(id, graph, view) {
      if (!revisions.has(id)) throw problem('PROJECT_NOT_LOADED', '请先打开该项目，再保存画布。');
      const { snapshot, summary } = capture(graph, view);
      const urls = snapshot.mediaPool.urls;
      const known = mediaRefs.get(id);
      if (known) snapshot.mediaPool.urls = urls.map((url) => known.get(url) || url);
      const result = await request('save', { id, revision: revisions.get(id), snapshot, summary });
      remember(id, urls, result.assetRefs);
      return receiveMeta(result);
    }

    return {
      migration, initialize, load, save,
      list: () => request('list'),
      create: async (name, graph) => receiveMeta(await request('create', { name: checkName(name), ...capture(graph, null) })),
      importProject: async (name, graph, view, info, reuse = false) =>
        receiveMeta(await request('import', { name: checkName(name), ...capture(graph, view), info, reuse })),
      rename: (id, name) => request('rename', { id, name: checkName(name) }),
      touch: (id) => request('touch', { id }),
      assets: (items) => request('assets', items ? { items } : {}),
      release(id) {
        revisions.delete(id);
        mediaRefs.delete(id);
      },
    };
  }

  window.ProjectStore = Object.freeze({ create, desktopStore });
})();
