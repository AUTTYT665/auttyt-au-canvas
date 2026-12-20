(() => {
  'use strict';

  function mapFields(value, visit, path = []) {
    if (Array.isArray(value)) return value.map((child, i) => mapFields(child, visit, [...path, i]));
    if (value && typeof value === 'object')
      return Object.fromEntries(
        Object.entries(value).map(([key, child]) => [key, mapFields(child, visit, [...path, key])]),
      );
    return visit(value, path);
  }

  // Reference substitutions are recorded separately so literal values inside the source workflow stay intact.
  function pack(graph, view, allMedia = false) {
    if (!allMedia && !graph.nodes.some((n) => n.data.originalType)) return { graph, view };
    const urls = [],
      slots = [],
      indexes = new Map();
    const compact = mapFields(graph, (value, path) => {
      if (typeof value !== 'string' || !/^data:(image|video|audio)\//i.test(value)) return value;
      if (!indexes.has(value)) {
        indexes.set(value, urls.length);
        urls.push(value);
      }
      slots.push([path, indexes.get(value)]);
      return null;
    });
    return { graph: compact, view, mediaPool: { urls, slots } };
  }
  function unpack(snapshot) {
    if (!snapshot?.mediaPool) return snapshot;
    const { urls, slots } = snapshot.mediaPool;
    const damaged = () => Error('项目图片索引不完整，原始数据已保留。');
    if (!Array.isArray(urls) || !Array.isArray(slots)) throw damaged();
    for (const [path, i] of slots) {
      if (!Array.isArray(path) || !path.length || !Number.isInteger(i) || typeof urls[i] !== 'string')
        throw damaged();
      let container = snapshot.graph;
      for (const key of path.slice(0, -1)) {
        if (!container || !Object.hasOwn(container, key)) throw damaged();
        container = container[key];
      }
      const key = path[path.length - 1];
      if (!container || !Object.hasOwn(container, key) || container[key] !== null) throw damaged();
      container[key] = urls[i];
    }
    return { graph: snapshot.graph, view: snapshot.view };
  }
  function resolveWorkflow(workflow, assets) {
    if (!assets || typeof assets !== 'object' || Array.isArray(assets)) throw Error('项目素材索引格式无效');
    return mapFields(workflow, (value) => {
      if (typeof value !== 'string' || !value.startsWith('package://')) return value;
      if (!Object.hasOwn(assets, value)) throw Error('项目包缺少引用的素材：' + value.slice(0, 160));
      return assets[value];
    });
  }
  window.ProjectMedia = { pack, unpack, resolveWorkflow };
})();
