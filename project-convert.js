(() => {
  'use strict';

  const types = new Map(
    Object.entries({
      plainTextNode: 'brief',
      textNode: 'legacyText',
      imageNode: 'image',
      generateNode: 'generate',
      noteNode: 'note',
      groupNode: 'group',
      compareNode: 'compare',
      artboardNode: 'artboard',
      runningHubNode: 'runningHub',
      batchOutfitNode: 'batch',
      videoNode: 'video',
      audioNode: 'audio',
      videoAssetNode: 'videoAsset',
      audioAssetNode: 'audioAsset',
    }),
  );
  const manxiangTypes = new Map(
    Object.entries({
      TEXT_TO_IMAGE: 'generateNode',
      IMAGE_TO_IMAGE: 'generateNode',
      IMAGE: 'imageNode',
      IMAGE_INPUT: 'imageNode',
      STORYBOARD: 'storyboardNode',
      TEXT: 'textNode',
    }),
  );
  const noteColors = new Map([
    ['yellow', 'gold'],
    ['green', 'mint'],
    ['blue', 'blue'],
    ['pink', 'pink'],
  ]);
  const object = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const text = (...values) => values.find((v) => typeof v === 'string' && v.length) || '';
  const number = (...values) => {
    for (const v of values) {
      if (Number.isFinite(v)) return v;
      if (typeof v === 'string' && /^[-+]?(?:\d+\.?\d*|\.\d+)(?:px)?$/.test(v.trim())) return parseFloat(v);
    }
    return undefined;
  };
  const idOf = (v) => (typeof v === 'string' && v.trim() ? v : Number.isFinite(v) ? String(v) : '');
  const point = (p) => Number.isFinite(number(p?.x)) && Number.isFinite(number(p?.y));
  const own = (v, key) => Object.prototype.hasOwnProperty.call(v, key);
  const dataMime = (v) =>
    typeof v === 'string' &&
    /^data:((?:image|audio|video)\/[a-z0-9.+-]+);base64,/i.exec(v.slice(0, 100))?.[1]?.toLowerCase();
  const raster = (v) => ['image/png', 'image/jpeg', 'image/webp'].includes(dataMime(v));
  const oldRef = (v) =>
    /^(?:package:\/\/|\/?__local-image-assets\/|https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\/__local-image-assets\/|blob:|file:\/\/)/i.test(
      v,
    );

  function media(node, value) {
    const key = object(value) ? value.$importMedia : value;
    if (typeof key !== 'string') return '';
    const store = node?.data?.legacyAssets;
    if (store && own(store, key)) return store[key];
    if (key === 'image' || key === 'media') return node.data?.[key] || '';
    return '';
  }

  // A source field may point to the live primary image. Freeze it only when an edit would overwrite it.
  function preserveMedia(node, patch) {
    if (!node?.data?.legacy || !object(patch)) return;
    for (const key of ['image', 'media']) {
      if (!own(patch, key) || patch[key] === node.data[key] || !dataMime(node.data[key])) continue;
      const originalKeys = node.data.legacyPrimaryFields;
      if (!Array.isArray(originalKeys) || !originalKeys.includes(key)) continue;
      const assets = (node.data.legacyAssets ||= {});
      if (!own(assets, key)) assets[key] = node.data[key];
    }
  }

  function plainHtml(value) {
    return value
      .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
      .replace(/<br\s*\/?>|<\/(?:div|p|li)>/gi, '\n')
      .replace(/<[^>]*>/g, '')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/gi, '&')
      .trim();
  }

  function nextId(suggested, used) {
    let result = suggested;
    for (let suffix = 2; used.has(result); suffix++) result = suggested + '-' + suffix;
    used.add(result);
    return result;
  }

  function convert(workflow, nameHint = '') {
    if (!object(workflow)) throw Error('工作流内容必须是 JSON 对象。');
    const manxiang =
      !workflow.flow &&
      (workflow.packageFormat === 'manxiang-package' || Array.isArray(workflow.connections));
    const flow = workflow.flow || workflow;
    const sourceEdges = manxiang ? flow.connections : flow.edges;
    if (!Array.isArray(flow.nodes) || !Array.isArray(sourceEdges)) throw Error('工作流缺少节点或连线列表。');
    const name = text(workflow.canvasName, workflow.projectName, nameHint).trim() || '导入的画布';
    const report = {
      warnings: [],
      unknownTypes: [],
      missingAssets: [],
      nodeCount: flow.nodes.length,
      edgeCount: sourceEdges.length,
      assetCount: 0,
    };
    const warnings = new Set(),
      unknown = new Set(),
      assets = new Set();
    const all = new Map(),
      reservedIds = new Set(),
      missing = new Set();
    function issue(nodeId, field, reason) {
      const key = JSON.stringify([nodeId, field, reason]);
      if (missing.has(key)) return;
      missing.add(key);
      report.missingAssets.push({ nodeId, field, reason });
    }
    for (const node of flow.nodes) {
      if (!object(node)) throw Error('工作流包含无效节点。');
      const id = idOf(node.id);
      if (!id) continue;
      if (reservedIds.has(id)) throw Error('工作流包含重复的节点 ID：' + id);
      reservedIds.add(id);
    }
    for (const [index, raw] of flow.nodes.entries()) {
      const id = idOf(raw.id) || nextId('import-node-' + (index + 1), reservedIds);
      if (!idOf(raw.id)) warnings.add('缺少 ID 的节点已分配本地标识。');
      const sourceType = text(raw.type, raw.kind, 'unknown');
      const type = manxiang ? manxiangTypes.get(sourceType) || sourceType : sourceType;
      const kind = types.get(type) || 'legacyUnknown';
      if (kind === 'legacyUnknown') unknown.add(sourceType);
      const d = manxiang ? raw : object(raw.data) ? raw.data : {};
      all.set(id, { id, index, raw, d, sourceType, kind, parent: idOf(raw.parentId ?? raw.parentNode) });
    }

    const resolving = new Set(),
      coordinates = new Map();
    function position(entry) {
      if (coordinates.has(entry.id)) return coordinates.get(entry.id);
      if (resolving.has(entry.id)) throw Error('分组父子关系形成循环：' + entry.id);
      resolving.add(entry.id);
      const p = manxiang ? entry.raw : entry.raw.position;
      let x, y;
      if (point(p)) {
        x = number(p.x);
        y = number(p.y);
        if (entry.parent && all.has(entry.parent)) {
          const owner = position(all.get(entry.parent));
          x += owner.x;
          y += owner.y;
        } else if (entry.parent) {
          if (point(entry.raw.positionAbsolute)) {
            x = number(entry.raw.positionAbsolute.x);
            y = number(entry.raw.positionAbsolute.y);
          }
          warnings.add('部分节点原父组缺失，位置已按可用坐标恢复。');
        }
      } else if (point(entry.raw.positionAbsolute)) {
        x = number(entry.raw.positionAbsolute.x);
        y = number(entry.raw.positionAbsolute.y);
      } else {
        x = entry.index * 460;
        y = 0;
        warnings.add('部分节点缺少位置，已沿画布横向排列。');
      }
      resolving.delete(entry.id);
      coordinates.set(entry.id, { x, y });
      return coordinates.get(entry.id);
    }

    const nodes = [];
    for (const entry of all.values()) {
      const { id, kind, raw, d, sourceType } = entry;
      const data = { originalType: sourceType };
      const node = { id, kind, ...position(entry), data };
      const w = number(raw.style?.width, raw.width, raw.measured?.width),
        h = number(raw.style?.height, raw.height, raw.measured?.height);
      if (w > 0) node.w = w;
      if (h > 0) node.h = h;
      if (text(d.title, d.label, raw.title)) data.label = text(d.title, d.label, raw.title);
      const refs = new Map(),
        extra = {};
      const results = Array.isArray(d.results) ? d.results : [];
      const index = Number.isInteger(d.activeResultIndex) ? d.activeResultIndex : 0;
      const preferred = results[index] || results[0];
      const resultUrl = (value) => (typeof value === 'string' ? value : text(value?.url, value?.imageUrl));
      const candidates = [
        d.imageUrl,
        d.resourceUrl,
        resultUrl(preferred),
        ...results.map(resultUrl),
        d.image,
      ];
      const primary = candidates.find(raster);
      const avKind = ['audioAsset', 'audio'].includes(kind)
        ? 'audio'
        : ['videoAsset', 'video'].includes(kind)
          ? 'video'
          : '';
      const av =
        avKind &&
        [d[avKind + 'Url'], d.resourceUrl, d.media, ...results.map(resultUrl)].find((v) =>
          dataMime(v)?.startsWith?.(avKind + '/'),
        );
      if (primary) {
        data.image = primary;
        refs.set(primary, 'image');
      }
      if (av) {
        data.media = av;
        refs.set(av, 'media');
      }
      if (refs.size) data.legacyPrimaryFields = [...refs.values()];
      let serial = 0;
      function reference(url) {
        if (!dataMime(url)) return '';
        assets.add(url);
        if (refs.has(url)) return refs.get(url);
        const ref = 'asset' + ++serial;
        refs.set(url, ref);
        extra[ref] = url;
        return ref;
      }
      function archive(value, path) {
        if (typeof value === 'string') {
          const ref = reference(value);
          if (ref) return { $importMedia: ref };
          if (oldRef(value)) issue(id, path, '素材引用尚未还原');
          return value;
        }
        if (Array.isArray(value)) return value.map((item, i) => archive(item, path + '[' + i + ']'));
        if (object(value))
          return Object.fromEntries(
            Object.entries(value).map(([key, item]) => [key, archive(item, path ? path + '.' + key : key)]),
          );
        return value;
      }
      data.legacy = archive(raw, '');
      const saved = manxiang ? data.legacy : data.legacy.data || {};
      const mediaNode = ['image', 'generate', 'artboard', 'runningHub'].includes(kind);
      if (mediaNode || avKind) {
        data.name = text(d.imageName, d.videoName, d.audioName, d.localFileName, d.fileName, d.name);
        const dimensions = results.find((r) => resultUrl(r) === primary) || {};
        const iw = number(d.imageWidth, d.videoWidth, dimensions.width),
          ih = number(d.imageHeight, d.videoHeight, dimensions.height);
        if (iw > 0) data.width = iw;
        if (ih > 0) data.height = ih;
        if (primary || av) data.source = 'imported';
        const thumb = [d.thumbnailUrl, dimensions.thumbnailUrl].find(raster);
        if (thumb) data.thumbnailRef = reference(thumb);
        const failed = avKind
          ? text(d[avKind + 'Url'])
          : text(d.imageUrl, d.resourceUrl, resultUrl(preferred));
        if (!primary && !av && (failed || data.thumbnailRef || d.localFilePath || d.localFileName)) {
          data.mediaMissing = '原媒体未包含在项目中，或当前画布无法预览此格式。';
          if (!oldRef(failed)) issue(id, avKind ? avKind + 'Url' : 'imageUrl', data.mediaMissing);
        }
      }
      if (results.length) {
        data.gallery = results.map((r, i) => {
          const url = resultUrl(r),
            ref = reference(url);
          if (url && !ref && !oldRef(url))
            issue(id, 'data.results[' + i + '].url', '历史结果没有可用的包内媒体');
          return {
            ref,
            thumbnailRef: reference(r?.thumbnailUrl),
            width: number(r?.width) || 0,
            height: number(r?.height) || 0,
            seed: r?.seed ?? null,
          };
        });
        const selected = results.findIndex((r) => resultUrl(r) === primary);
        data.galleryIndex = selected >= 0 ? selected : index >= 0 && index < results.length ? index : 0;
      }
      if (Object.keys(extra).length) data.legacyAssets = extra;
      if (['legacyText', 'brief'].includes(kind)) {
        data.text =
          text(
            d.text,
            d.scriptPreviewDisplayText,
            d.scriptPreviewStructuredResult,
            d.storyboardOriginalPrompt,
          ) || plainHtml(text(d.html));
        if (kind === 'legacyText') {
          data.prompt = text(d.prompt);
          data.skillId = text(d.textSkillId);
          data.skillPrompt = text(d.textSkillPrompt);
          data.model = text(d.model);
          if (manxiang && !data.text) data.text = data.prompt;
        }
      } else if (kind === 'note') {
        data.text = text(d.noteText, d.text);
        data.color = noteColors.get(d.noteColor) || 'gold';
        data.noteColor = text(d.noteColor);
        data.fontSize = number(d.noteFontSize);
        data.pinned = d.notePinned === true;
        data.archived = d.noteArchived === true;
      } else if (kind === 'group') {
        const ids = new Set((Array.isArray(d.groupMemberIds) ? d.groupMemberIds : []).map(idOf));
        for (const item of all.values()) if (item.parent === id) ids.add(item.id);
        data.members = [...ids].filter((key) => key !== id && all.has(key));
        data.groupColor = text(d.groupColor);
        if (d.groupCustomColor) data.groupCustomColor = text(d.groupCustomColor);
      } else if (['generate', 'batch', 'video', 'audio'].includes(kind)) {
        data.prompt = text(d.prompt, d.resolvedPrompt);
        data.model = text(d.model);
        for (const key of ['aspectRatio', 'resolution', 'count', 'duration'])
          if (d[key] != null) data[key] = d[key];
        if (kind === 'generate' && data.width && data.height) data.size = data.width + 'x' + data.height;
      } else if (kind === 'runningHub') {
        data.workflow = text(d.runningHubAppId, d.workflowId, d.workflow);
        if (object(saved.runningHubValues)) data.params = JSON.stringify(saved.runningHubValues, null, 2);
      } else if (kind === 'artboard' && object(saved.canvasState)) {
        data.artboard = saved.canvasState;
        const state = d.canvasState;
        if (number(state.width) > 0 && number(state.height) > 0) data.size = state.width + 'x' + state.height;
        if (typeof state.background?.color === 'string') data.color = state.background.color;
        warnings.add('旧画板的图层和素材已保留，当前画板工具的编辑功能可能不同。');
      }
      nodes.push(node);
    }
    const edgeIds = new Set();
    for (const edge of sourceEdges) {
      if (!object(edge)) throw Error('工作流包含无效连线。');
      const edgeId = idOf(edge.id);
      if (!edgeId) continue;
      if (edgeIds.has(edgeId)) throw Error('工作流包含重复的连线 ID：' + edgeId);
      edgeIds.add(edgeId);
    }
    const edges = sourceEdges.map((edge, i) => {
      const source = idOf(edge.source ?? edge.sourceId),
        target = idOf(edge.target ?? edge.targetId);
      if (!all.has(source) || !all.has(target)) throw Error('第 ' + (i + 1) + ' 条连线引用了不存在的节点。');
      const id = idOf(edge.id) || nextId('import-edge-' + (i + 1), edgeIds);
      return { ...edge, id, source, target };
    });
    const v = flow.viewport || flow.transform;
    const z = number(v?.zoom, v?.k, v?.z);
    const view = point(v) && z > 0 ? { x: number(v.x), y: number(v.y), z } : null;
    if (v && !view) warnings.add('原视口无效，打开时将按画布内容定位。');
    if (unknown.size) warnings.add('部分旧节点类型以保留卡显示，原始参数未丢弃。');
    report.unknownTypes = [...unknown];
    report.warnings = [...warnings];
    report.assetCount = assets.size;
    return { name, graph: { nodes, edges }, view, report };
  }

  window.ProjectConvert = { convert, media, preserveMedia };
})();
