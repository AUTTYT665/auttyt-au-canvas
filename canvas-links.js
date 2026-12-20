(() => {
  'use strict';

  // A group is a container. It can be part of a connected selection, but it
  // does not have an independent plus button. A note never participates.
  const groups = new Set(['group', 'groupNode']);
  const notes = new Set(['note', 'noteNode']);
  const outfits = new Set(['batch', 'batchOutfit', 'batchOutfitNode']);
  const validSide = (side) => side === 'in' || side === 'out';
  const validId = (id) => typeof id === 'string' && id.length > 0;
  const canMigrate = (kind) => !groups.has(kind) && !notes.has(kind) && !outfits.has(kind);

  function canPort(kind, side) {
    return (
      validId(kind) &&
      validSide(side) &&
      !notes.has(kind) &&
      !groups.has(kind) &&
      (!['result', 'proof'].includes(kind) || side === 'in')
    );
  }

  function connectionKey(edge) {
    return JSON.stringify([edge.source, edge.target, edge.sourceHandle ?? null, edge.targetHandle ?? null]);
  }

  function checkEdges(kinds, edges) {
    const ids = new Set();
    const connections = new Set();
    for (const edge of edges) {
      if (!edge || !kinds.has(edge.source) || !kinds.has(edge.target)) return '连线引用的节点不存在';
      if (edge.id != null) {
        if (!validId(edge.id) || ids.has(edge.id)) return '连线标识无效或重复';
        ids.add(edge.id);
      }
      const source = kinds.get(edge.source);
      const target = kinds.get(edge.target);
      if (edge.source === edge.target) return '节点不能连接自身';
      if (notes.has(source) || notes.has(target)) return '便签不支持连线';
      if (source === 'result') return '详情输出没有输出端口';
      if (source === 'proof') return '分屏审稿没有输出端口';
      if ([edge.sourceHandle, edge.targetHandle].some((handle) => handle != null && !validId(handle))) {
        return '连线的端口标识无效';
      }
      const key = connectionKey(edge);
      if (connections.has(key)) return '这两个端口已经连接';
      connections.add(key);
    }
    return '';
  }

  function inspect(nodes, edges) {
    if (!Array.isArray(nodes) || !Array.isArray(edges)) return { error: '节点和连线必须是列表' };
    const kinds = new Map();
    for (const node of nodes) {
      const kind = node?.kind ?? node?.type;
      if (!validId(node?.id) || !validId(kind) || kinds.has(node.id)) return { error: '节点标识或类型无效' };
      kinds.set(node.id, kind);
    }
    return { kinds, error: checkEdges(kinds, edges) };
  }

  function unchanged(edges, error) {
    return error ? { edges, changed: false, error } : { edges, changed: false };
  }

  function validate(nodes, edges) {
    return unchanged(edges, inspect(nodes, edges).error);
  }

  function endpointIds(endpoint) {
    if (!endpoint || !validSide(endpoint.side)) return [];
    const ids = endpoint.ids ?? [endpoint.id];
    if (!Array.isArray(ids) || !ids.every(validId) || new Set(ids).size !== ids.length) return [];
    return ids;
  }

  function connect(nodes, edges, from, to) {
    const { kinds, error } = inspect(nodes, edges);
    if (error) return unchanged(edges, error);
    const starts = endpointIds(from);
    const ends = endpointIds(to);
    if (!starts.length || !ends.length) return unchanged(edges, '请选择有效端口');
    if (from.side === to.side) return unchanged(edges, '请连接一个输出端口和一个输入端口');
    if (starts.length > 1 && ends.length > 1) return unchanged(edges, '多选连线需要另一侧为单个节点');
    if (!starts.concat(ends).every((id) => kinds.has(id))) return unchanged(edges, '端口所属节点不存在');
    if (
      (starts.length === 1 && groups.has(kinds.get(starts[0]))) ||
      (ends.length === 1 && groups.has(kinds.get(ends[0])))
    )
      return unchanged(edges, '分组没有独立连接端口');
    if (
      (starts.length === 1 && notes.has(kinds.get(starts[0]))) ||
      (ends.length === 1 && notes.has(kinds.get(ends[0])))
    )
      return unchanged(edges, '便签不支持连线');
    if (starts.length === 1 && ends.length === 1 && starts[0] === ends[0])
      return unchanged(edges, '节点不能连接自身');
    const [sources, targets] = from.side === 'out' ? [starts, ends] : [ends, starts];
    const input = from.side === 'in' ? from : to;
    const output = from.side === 'out' ? from : to;
    const existing = new Set(edges.map(connectionKey));
    const additions = [];
    for (const source of sources) {
      for (const target of targets) {
        if (source === target || notes.has(kinds.get(source)) || notes.has(kinds.get(target))) continue;
        if (['result', 'proof'].includes(kinds.get(source))) {
          if (sources.length === 1) return unchanged(edges, kinds.get(source) === 'proof' ? '分屏审稿没有输出端口' : '详情输出没有输出端口');
          continue;
        }
        const edge = { source, target };
        if (input.handle != null) edge.targetHandle = input.handle;
        if (output.handle != null) edge.sourceHandle = output.handle;
        if (existing.has(connectionKey(edge))) continue;
        additions.push(edge);
      }
    }
    if (!additions.length) return unchanged(edges, '没有可添加的新连线');
    const next = edges.concat(additions);
    const conflict = checkEdges(kinds, next);
    if (conflict) return unchanged(edges, conflict);
    for (const edge of additions) edge.id = globalThis.crypto.randomUUID();
    return { edges: next, changed: true };
  }

  function equalValues(a, b) {
    if (Object.is(a, b)) return true;
    if (a == null || b == null || typeof a !== 'object' || typeof b !== 'object') return false;
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    const keys = Object.keys(a);
    return (
      keys.length === Object.keys(b).length &&
      keys.every((key) => Object.hasOwn(b, key) && equalValues(a[key], b[key]))
    );
  }

  function sameProperties(a, b) {
    const endpoints = new Set(['id', 'source', 'target', 'sourceHandle', 'targetHandle']);
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const key of keys) {
      if (endpoints.has(key)) continue;
      if (!Object.hasOwn(a, key) || !Object.hasOwn(b, key) || !equalValues(a[key], b[key])) return false;
    }
    return true;
  }

  function migrate(nodes, edges, from, to) {
    const { kinds, error } = inspect(nodes, edges);
    if (error) return unchanged(edges, error);
    const starts = endpointIds(from);
    const ends = endpointIds(to);
    if (starts.length !== 1 || ends.length !== 1) return unchanged(edges, '迁移时请各选择一个节点');
    if (from.side !== to.side) return unchanged(edges, '请拖至另一节点的同侧端口');
    const [oldId] = starts;
    const [newId] = ends;
    if (!kinds.has(oldId) || !kinds.has(newId) || oldId === newId)
      return unchanged(edges, '请选择另一个已有节点');
    if (!canMigrate(kinds.get(oldId)) || !canMigrate(kinds.get(newId))) {
      return unchanged(edges, '分组、便签和批量换衣不支持迁移连线');
    }
    if (!canPort(kinds.get(newId), to.side)) return unchanged(edges, '目标节点没有同侧端口');
    const [endpoint, opposite] = from.side === 'in' ? ['target', 'source'] : ['source', 'target'];
    // The bridge and connections to excluded node kinds stay where they are.
    const moving = new Set(
      edges.filter(
        (edge) =>
          edge[endpoint] === oldId && edge[opposite] !== newId && canMigrate(kinds.get(edge[opposite])),
      ),
    );
    if (!moving.size) return unchanged(edges, '这一侧没有可迁移的连线');
    const retained = new Map(
      edges.filter((edge) => !moving.has(edge)).map((edge) => [connectionKey(edge), edge]),
    );
    const next = [];
    for (const edge of edges) {
      if (!moving.has(edge)) {
        next.push(edge);
        continue;
      }
      const replacement = { ...edge, [endpoint]: newId };
      const duplicate = retained.get(connectionKey(replacement));
      if (duplicate) {
        if (!sameProperties(edge, duplicate)) return unchanged(edges, '重复连线具有不同属性，迁移已取消');
        continue;
      }
      next.push(replacement);
    }
    const conflict = checkEdges(kinds, next);
    return conflict ? unchanged(edges, conflict) : { edges: next, changed: true };
  }

  const api = Object.freeze({ canPort, validate, connect, migrate });
  if (typeof window !== 'undefined') window.CanvasLinks = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
