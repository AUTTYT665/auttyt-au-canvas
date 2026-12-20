(() => {
  'use strict';
  const $ = (selector) => document.querySelector(selector);
  const element = (tag, className, text) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  };
  const icons = {
    brand:
      '<path fill="currentColor" stroke="none" d="M2 6.2 12.5 1 23 6.2v11.5L12.5 23 2 17.7zm3.3 2.3v6.9l5.4 2.8v-7zm8.8 2.7v7l5.6-2.9V8.4zm-6.7-5 5.1 2.6 5.1-2.6-5.1-2.5z"/>',
    sliders:
      '<path d="M4 6h5m4 0h7M4 12h10m4 0h2M4 18h2m4 0h10"/><circle cx="11" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="8" cy="18" r="2"/>',
    folder: '<path d="M3 7V5a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>',
    cut: '<circle cx="5.5" cy="6" r="2.5"/><circle cx="5.5" cy="18" r="2.5"/><path d="m7.5 7.5 12 12m-12-3 12-12"/>',
    chevron: '<path d="m6 9 6 6 6-6"/>',
    pointer: '<path d="m5 3 14 10-7 1-3 7z"/>',
    hand: '<path d="M8 12V6a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-5a1.5 1.5 0 0 1 3 0v6-3a1.5 1.5 0 0 1 3 0v5c0 4-2 7-6 7h-1c-2 0-4-1-5-3l-4-5c-1-2 1-3 2-2l2 2"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    undo: '<path d="m8 4-5 5 5 5M4 9h10a6 6 0 0 1 0 12"/>',
    redo: '<path d="m16 4 5 5-5 5m4-5H10a6 6 0 0 0 0 12"/>',
    fit: '<path d="M3 9V4h5m8 0h5v5M3 15v5h5m13-5v5h-5"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.3 9a2.8 2.8 0 1 1 4.8 2c-1.4 1-2.1 1.7-2.1 3m0 2.6v.1"/>',
    x: '<path d="m6 6 12 12M18 6 6 18"/>',
    more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    brief: '<path d="M4 5h16M12 5v14m-4 0h8"/>',
    image:
      '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="1.5"/><path d="m4 18 5-5 3 3 4-6 5 6"/>',
    skill:
      '<path d="m12 3 1.7 5.4L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.6zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
    result: '<path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h5"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7m4-7v7"/>',
    copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V3H3v13h5"/>',
    download: '<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>',
    upload: '<path d="M12 16V4m-5 5 5-5 5 5M4 17v4h16v-4"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  };
  function icon(name) {
    if (!icons[name]) {
      const geometry = window.CanvasTypes?.definitions[name]?.iconPath;
      const svgIcon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svgIcon.setAttribute('viewBox', '0 0 24 24');
      svgIcon.setAttribute('fill', 'none');
      svgIcon.setAttribute('stroke', 'currentColor');
      svgIcon.setAttribute('stroke-width', '1.6');
      svgIcon.setAttribute('stroke-linejoin', 'round');
      const outline = document.createElementNS(svgIcon.namespaceURI, 'path');
      outline.setAttribute('d', geometry || 'M4 5h16v14H4z M8 10h8 M8 14h5');
      svgIcon.append(outline);
      return svgIcon;
    }
    const box = document.createElement('span');
    box.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      icons[name] +
      '</svg>';
    return box.firstChild;
  }
  document.querySelectorAll('[data-icon]').forEach((el) => el.append(icon(el.dataset.icon)));
  const definitions = window.CanvasTypes.definitions;
  const names = Object.fromEntries(Object.entries(definitions).map(([kind, value]) => [kind, value.name]));
  const width = Object.fromEntries(Object.entries(definitions).map(([kind, value]) => [kind, value.width]));
  const kinds = Object.keys(definitions);
  const links = window.CanvasLinks;
  const byId = (id) => graph.nodes.find((n) => n.id === id);
  const uid = () => crypto.randomUUID();
  let graph = fresh();
  function fresh() {
    return {
      nodes: [
        { id: 'brief', kind: 'brief', x: 0, y: 0, data: { text: '' } },
        { id: 'image', kind: 'image', x: 0, y: 255, data: {} },
        { id: 'skill', kind: 'skill', x: 386, y: 100, data: {} },
        { id: 'result', kind: 'result', x: 824, y: 139, data: {} },
      ],
      edges: [
        ['brief', 'skill'],
        ['image', 'skill'],
        ['skill', 'result'],
      ].map(([source, target]) => ({ id: uid(), source, target })),
    };
  }
  const board = $('#board'),
    cards = $('#cards'),
    world = $('#world'),
    wires = $('#wires'),
    pop = $('#pop');
  const portOffsets = new Map();
  let view = { x: 90, y: 60, z: 1 },
    active = new Set(),
    activeEdge = null,
    cutAt = null,
    tool = 'select',
    space = false;
  let gesture = null,
    pendingPort = null,
    effectTimer,
    skillConfig,
    editMark = null,
    lastKeyEdit = 0;
  let back = [],
    forward = [];
  let model = { baseUrl: '', model: '', apiKey: '' };
  let imageModel = { ...model };
  let imageModelEnabled = false;
  let settingsKind, settingsDrafts;
  const modelStorage = { text: 'pc-detail-model', image: 'pc-detail-image-model' };
  const relayBaseUrl = 'https://auttyt.top/v1';
  const status = $('#save-status');
  // Graph records contain JSON data. Keep immutable image strings shared across undo steps.
  function cloneRecord(value) {
    if (Array.isArray(value)) return value.map(cloneRecord);
    if (value && typeof value === 'object')
      return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, cloneRecord(child)]));
    return value;
  }
  const snapshots = () => cloneRecord(graph);
  function history(before = snapshots()) {
    back.push(before);
    if (back.length > 16) back.shift();
    forward = [];
    editMark = null;
    historyState();
  }
  function historyState() {
    $('#undo').disabled = !back.length;
    $('#redo').disabled = !forward.length;
  }
  function travel(redo) {
    const from = redo ? forward : back,
      to = redo ? back : forward;
    if (!from.length) return;
    to.push(snapshots());
    graph = from.pop();
    active.clear();
    activeEdge = null;
    pendingPort = null;
    editMark = null;
    render();
    save();
    historyState();
  }
  const badge = (label, bad = false) => {
    status.textContent = label;
    status.classList.toggle('warn', bad);
  };
  function notify(message) {
    const el = $('#toast');
    el.textContent = String(message);
    el.hidden = false;
    clearTimeout(effectTimer);
    effectTimer = setTimeout(() => (el.hidden = true), 3400);
  }
  function openDB() {
    return new Promise((resolve, reject) => {
      const q = indexedDB.open('peichuang-detail-board-v1', 1);
      q.onupgradeneeded = () => q.result.createObjectStore('work');
      q.onsuccess = () => resolve(q.result);
      q.onerror = () => reject(q.error);
    });
  }
  const home = $('#project-home'),
    editor = $('#project-editor');
  let store,
    currentProject,
    selectedId,
    originalProjectId,
    projects = [];
  const liveProjects = new Map();

  function release(project) {
    if (
      project !== currentProject &&
      liveProjects.get(project.id) === project &&
      !project.tasks &&
      !project.writing &&
      project.stored === project.revision
    ) {
      liveProjects.delete(project.id);
      store.release?.(project.id);
    }
  }
  function flush(project) {
    clearTimeout(project.timer);
    if (project.writing) return project.writing.then(() => flush(project));
    if (project.stored === project.revision) return Promise.resolve();
    const revision = project.revision;
    project.writing = store
      .save(project.id, project.graph, { ...project.view })
      .then((meta) => {
        project.stored = revision;
        if (currentProject === project && project.revision === revision) badge('已保存到本机');
        if (!currentProject && !switching && !home.querySelector('dialog[open]')) {
          projects = projects.map((p) => (p.id === meta.id ? meta : p));
          paintLibrary();
        }
      })
      .catch((error) => {
        if (currentProject === project) badge('未保存，可导出', true);
        throw error;
      })
      .finally(() => {
        project.writing = null;
        release(project);
      });
    return project.writing.then(() => flush(project));
  }
  function reportSaveError(error) {
    notify(
      error.code === 'PROJECT_CONFLICT'
        ? '另一个窗口已更新此项目。请先从工作流菜单导出当前修改，再刷新。'
        : '项目保存失败，请检查本机空间，或从工作流菜单导出备份。',
    );
  }
  function markChanged(project) {
    project.revision++;
    if (currentProject === project) badge('正在保存');
    clearTimeout(project.timer);
    project.timer = setTimeout(() => flush(project).catch(reportSaveError), 120);
  }
  function save() {
    if (!currentProject) return;
    currentProject.graph = graph;
    currentProject.view = view;
    markChanged(currentProject);
  }
  function flushPending() {
    for (const project of liveProjects.values())
      if (project.stored !== project.revision) flush(project).catch(reportSaveError);
  }
  const pendingTasks = new Set();
  function trackTask(work) {
    const pending = Promise.resolve().then(work);
    pendingTasks.add(pending);
    return pending.finally(() => pendingTasks.delete(pending));
  }
  window.AUDesktopFlush = async () => {
    await window.AUDesktopReady?.catch(() => {});
    await transitions;
    while (pendingTasks.size) await Promise.allSettled([...pendingTasks]);
    if (gesture?.moved && ['pan', 'nodes', 'resize'].includes(gesture.type)) save();
    await Promise.all([...liveProjects.values()].map(flush));
    return true;
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) flushPending();
  });
  window.addEventListener('pagehide', flushPending);
  function nodeLimit(nodes) {
    return nodes.some((node) => typeof node?.data?.originalType === 'string') ? 2000 : 100;
  }
  function validate(raw) {
    if (
      !raw ||
      !Array.isArray(raw.nodes) ||
      !Array.isArray(raw.edges) ||
      raw.nodes.length > nodeLimit(raw.nodes) ||
      raw.edges.length > 30000
    )
      throw Error('画布结构无效');
    const ids = new Map();
    const nodes = raw.nodes.map((n) => {
      if (
        !n ||
        typeof n.id !== 'string' ||
        !n.id ||
        ids.has(n.id) ||
        !kinds.includes(n.kind) ||
        !Number.isFinite(n.x) ||
        !Number.isFinite(n.y) ||
        !n.data ||
        Array.isArray(n.data) ||
        typeof n.data !== 'object'
      )
        throw Error('节点格式无效');
      ids.set(n.id, n.kind);
      const out = { id: n.id, kind: n.kind, x: n.x, y: n.y, data: n.data };
      const native = typeof n.data.originalType === 'string';
      if (Number.isFinite(n.w))
        out.w = Math.max(
          native ? 1 : width[n.kind],
          Math.min(native || n.kind === 'group' ? 30000 : 760, n.w),
        );
      if (Number.isFinite(n.h))
        out.h = Math.max(native ? 1 : 150, Math.min(native || n.kind === 'group' ? 30000 : 860, n.h));
      return out;
    });
    const edges = raw.edges.map((e) => {
      if (!e || typeof e !== 'object') throw Error('连线格式无效');
      return { ...e, id: typeof e.id === 'string' && e.id ? e.id : uid() };
    });
    const checked = links.validate(nodes, edges);
    if (checked.error) throw Error(checked.error);
    return { nodes, edges };
  }
  function update(id, patch) {
    const n = byId(id);
    if (!n) return;
    const now = Date.now(),
      single = Object.keys(patch).length === 1 ? Object.keys(patch)[0] : '';
    const mark = id + '|' + single;
    if (!single || mark !== editMark || now - lastKeyEdit > 900) history();
    if (n.data.originalType) window.ProjectConvert.preserveMedia(n, patch);
    Object.assign(n.data, patch);
    editMark = mark;
    lastKeyEdit = now;
    save();
    if ('text' in patch || 'directive' in patch || 'label' in patch) refreshDependentCards(id);
  }
  let derivedFrame;
  const changedInputs = new Set();
  function refreshDependentCards(id) {
    changedInputs.add(id);
    if (derivedFrame) return;
    derivedFrame = requestAnimationFrame(() => {
      derivedFrame = null;
      const affected = new Set();
      for (const source of changedInputs) {
        for (const node of getOutputs(source)) {
          affected.add(node.id);
          if (node.kind === 'skill') for (const result of getOutputs(node.id)) affected.add(result.id);
        }
      }
      changedInputs.clear();
      for (const id of affected) {
        const body = cardFor(id)?.querySelector('.node-content');
        if (body && !body.contains(document.activeElement))
          body.replaceChildren(window.CanvasTypes.render(byId(id), api));
      }
    });
  }
  const getInputs = (id, sourceGraph = graph) =>
    sourceGraph.edges
      .filter((e) => e.target === id)
      .map((e) => sourceGraph.nodes.find(n => n.id === e.source))
      .filter(Boolean);
  const getOutputs = (id, sourceGraph = graph) =>
    sourceGraph.edges
      .filter((e) => e.source === id)
      .map((e) => sourceGraph.nodes.find(n => n.id === e.target))
      .filter(Boolean);
  function readSettings() {
    const fields = $('#settings-form').elements;
    return Object.fromEntries(['baseUrl', 'model', 'apiKey'].map(k => [k, fields[k].value.trim()]));
  }
  function showModelKind(kind) {
    settingsKind = kind;
    const form = $('#settings-form');
    for (const k of ['baseUrl', 'model', 'apiKey']) form.elements[k].value = settingsDrafts[kind][k];
    $('#model-fetch-status').textContent = '';
    for (const b of form.querySelectorAll('[data-model-kind]')) b.setAttribute('aria-pressed', b.dataset.modelKind === kind);
    $('#model-description').textContent = kind === 'image'
      ? '点击生成图片时，提示词和已连接的参考图会发给该服务，可能产生费用。服务需支持 OpenAI 兼容的图片生成或编辑接口，返回 Base64 图片。'
      : '点击调用模型时，已连接的商品资料会发送到此服务。支持 OpenAI 兼容的对话接口。';
  }
  function openSettings(kind) {
    settingsDrafts = { text: { ...model }, image: { ...imageModel } };
    showModelKind(kind === 'image' ? 'image' : 'text');
    $('#config').showModal();
  }
  window.AUOpenAPISettings = (kind = 'text') => openSettings(kind);
  window.addEventListener('au-open-api-settings', (event) => openSettings(event.detail?.kind));
  for (const b of document.querySelectorAll('[data-model-kind]')) b.onclick = () => {
    settingsDrafts[settingsKind] = readSettings();
    showModelKind(b.dataset.modelKind);
  };
  function chooseModel(models, kind, current = '') {
    if (current && models.includes(current)) return current;
    if (kind === 'image') {
      return models.find((id) => /gpt-image|dall-e|flux|stable-diffusion|qwen[-_ ]?image|seedream/i.test(id)) || '';
    }
    return models[0] || '';
  }
  async function fetchModels(settings, status, button) {
    if (!settings.baseUrl) { status.textContent = '请先填写服务地址'; return []; }
    if (button) button.disabled = true;
    status.textContent = '正在获取模型列表…';
    try {
      const response = await fetch('/api/models', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(settings) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !Array.isArray(data.models)) throw Error(data.error || '未能获取模型列表');
      $('#available-models').replaceChildren(...data.models.map(id => { const option = document.createElement('option'); option.value = id; return option; }));
      const preferred = chooseModel(data.models, settingsKind, settings.model);
      if (preferred) {
        $('#settings-form').elements.model.value = preferred;
        settingsDrafts[settingsKind].model = preferred;
      }
      status.textContent = `已获取 ${data.models.length} 个模型，请选择或输入模型名称`;
      return data.models;
    } catch (error) {
      status.textContent = error.message || '获取模型列表失败';
      return [];
    } finally { if (button) button.disabled = false; }
  }
  $('#fetch-models').onclick = async (event) => {
    const settings = readSettings();
    settingsDrafts[settingsKind] = settings;
    await fetchModels(settings, $('#model-fetch-status'), event.currentTarget);
  };
  $('#configure-relay').onclick = async (event) => {
    const form = $('#settings-form');
    const key = form.elements.apiKey.value.trim();
    const providerStatus = $('#provider-status');
    if (!key) {
      providerStatus.textContent = '请先填写客户 API Key';
      form.elements.apiKey.focus();
      return;
    }
    const settings = { baseUrl: relayBaseUrl, model: '', apiKey: key };
    settingsDrafts[settingsKind] = settings;
    form.elements.baseUrl.value = relayBaseUrl;
    form.elements.model.value = '';
    event.currentTarget.disabled = true;
    providerStatus.textContent = '正在连接中转站…';
    const models = await fetchModels(settings, $('#model-fetch-status'), event.currentTarget);
    if (models.length) {
      providerStatus.textContent = '中转站已配置，可以保存设置';
      $('#model-description').textContent = settingsKind === 'image'
        ? '图片模型已从 AU 中转站获取。保存后，图片节点会使用这个模型。'
        : '文本模型已从 AU 中转站获取。保存后，文本节点会使用这个模型。';
    } else {
      providerStatus.textContent = '中转站连接失败，请检查 API Key';
    }
    event.currentTarget.disabled = false;
  };
  async function generateImage({prompt, images, size}) {
    if (!api.imageModelReady) throw Error('请先设置图片模型');
    const response = await fetch('/api/image', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...imageModel, prompt, images, size }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || typeof data.image !== 'string') throw Error(data.error || '图片服务未返回有效图片');
    return data.image;
  }
  async function generate({ system, prompt, images = [] }) {
    if (!api.modelReady) {
      openSettings();
      throw Error('请先设置模型');
    }
    const content = images.length
      ? [{ type: 'text', text: prompt }, ...images.map((url) => ({ type: 'image_url', image_url: { url } }))]
      : prompt;
    const resp = await fetch('/api/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...model,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content },
        ],
      }),
    });
    let out;
    try {
      out = await resp.json();
    } catch {
      throw Error('本地服务未返回有效结果，请检查连接');
    }
    if (!resp.ok || typeof out.text !== 'string' || !out.text.trim())
      throw Error(out.error || '模型没有返回文本');
    return out.text;
  }
  let modelEnabled = false;
  let api;
  function apiFor(project) {
    const isCurrent = () => currentProject === project;
    return {
      async track(work) {
        project.tasks++;
        try {
          return await trackTask(work);
        } finally {
          project.tasks--;
          release(project);
        }
      },
      get nodes() {
        return isCurrent() ? graph.nodes : project.graph.nodes;
      },
      get edges() {
        return isCurrent() ? graph.edges : project.graph.edges;
      },
      get skill() {
        return skillConfig;
      },
      get modelReady() {
        return modelEnabled && !!(model.baseUrl && model.model);
      },
      get imageModelReady() {
        return imageModelEnabled && !!(imageModel.baseUrl && imageModel.model);
      },
      generateImage,
      getDetailProof,
      openStudio,
      extendProof,
      locateNode: (id) => focusNodes([id]),
      reviewProof: (proof) => window.DetailFlow.reviewProof(proof, api),
      approveDetailSample(skill, proof, review) {
        history();
        skill.data.review = review;
        proof.data.approvedSampleSignature = review.sampleSignature;
        save();
      },
      update(id, patch) {
        if (isCurrent()) return update(id, patch);
        if (liveProjects.get(project.id) !== project) return;
        const node = project.graph.nodes.find((n) => n.id === id);
        if (node) {
          if (node.data.originalType) window.ProjectConvert.preserveMedia(node, patch);
          Object.assign(node.data, patch);
          markChanged(project);
        }
      },
      notify: (message) => {
        if (isCurrent()) notify(message);
      },
      refresh: () => {
        if (isCurrent()) render();
      },
      getInputs: (id) => getInputs(id, isCurrent() ? graph : project.graph),
      getOutputs: (id) => getOutputs(id, isCurrent() ? graph : project.graph),
      generate,
      openSettings,
    };
  }
  function cardFor(id) {
    return [...cards.children].find((el) => el.dataset.id === id);
  }
  const selectionBox = $('#selection-zone');
  const cutButton = $('#wire-cut');
  const hint = $('#feedback-hint');
  function extent(ids) {
    const nodes = [...ids].map(byId).filter(Boolean);
    if (!nodes.length) return null;
    const left = Math.min(...nodes.map((n) => n.x)),
      top = Math.min(...nodes.map((n) => n.y));
    const right = Math.max(...nodes.map((n) => n.x + dims(n).w)),
      bottom = Math.max(...nodes.map((n) => n.y + dims(n).h));
    return { left, top, right, bottom };
  }
  function selectedPortIds(side) {
    const ids = [...active].filter((id) => byId(id)?.kind === 'group' || links.canPort(byId(id)?.kind, side));
    return ids.length === 1 && byId(ids[0]).kind === 'group' ? [] : ids;
  }
  function positionSelection() {
    selectionBox.hidden = active.size < 2;
    if (selectionBox.hidden) return;
    const box = extent(active);
    if (!box) {
      selectionBox.hidden = true;
      return;
    }
    const pad = 14;
    Object.assign(selectionBox.style, {
      left: box.left - pad + 'px',
      top: box.top - pad + 'px',
      width: box.right - box.left + 2 * pad + 'px',
      height: box.bottom - box.top + 2 * pad + 'px',
    });
    $('#selection-count').textContent = active.size + ' 个节点';
    for (const p of selectionBox.querySelectorAll('.port')) {
      const ids = selectedPortIds(p.dataset.side);
      p.hidden = !ids.length;
    }
  }
  function portIDs(port) {
    return port.ids || [port.id];
  }
  function paintSelection() {
    positionSelection();
    for (const el of cards.children) {
      el.classList.toggle('selected', active.has(el.dataset.id));
      el.classList.toggle('multi-member', active.size > 1 && active.has(el.dataset.id));
    }
    for (const port of board.querySelectorAll('.port')) {
      const id = port.dataset.id,
        side = port.dataset.side;
      const same = pendingPort && (id ? pendingPort.id === id : !!pendingPort.ids);
      port.classList.toggle('pending', !!same && pendingPort.side === side);
      port.classList.toggle(
        'compatible',
        !!pendingPort &&
          !same &&
          (pendingPort.migrate ? pendingPort.side === side : pendingPort.side !== side),
      );
    }
    hint.textContent = pendingPort?.migrate
      ? '将已有连线拖到替代节点 · Esc 取消'
      : pendingPort
        ? '拖到节点连接，拖到空白处建节点'
        : active.size > 1
          ? '拖动选区左右加号可批量连线'
          : '拖动加号连线 · Shift 拖动改接';
  }
  function selectNode(id, shift = false) {
    if (!shift) {
      if (!active.has(id) || active.size === 0) active = new Set([id]);
    } else if (active.has(id)) active.delete(id);
    else active.add(id);
    activeEdge = null;
    paintSelection();
    draw();
  }
  function nodeElement(n) {
    const el = element('article', 'node');
    el.dataset.id = n.id;
    el.dataset.kind = n.kind;
    if (n.data.originalType) {
      el.dataset.originalType = n.data.originalType;
      if (n.h) el.style.setProperty('--import-node-height', n.h + 'px');
    }
    el.setAttribute('aria-label', names[n.kind]);
    el.tabIndex = 0;
    el.style.left = n.x + 'px';
    el.style.top = n.y + 'px';
    el.style.width = (n.w || width[n.kind]) + 'px';
    if (n.h) el.style.minHeight = n.h + 'px';
    const head = element('header', 'node-head'),
      sym = element('span', 'node-symbol');
    sym.append(icon(n.kind));
    const title = n.kind === 'group' && n.data.label ? n.data.label :
      n.kind === 'legacyUnknown' ? n.data.originalType : names[n.kind];
    head.append(sym, element('h2', '', title));
    if (n.kind === 'skill') head.append(element('span', 'type-label', '电商详情'));
    const menu = element('button', 'node-menu');
    menu.title = '节点操作';
    menu.setAttribute('aria-label', names[n.kind] + '节点操作');
    menu.append(icon('more'));
    menu.onclick = (e) =>
      nodeMenu(
        n,
        e.clientX || menu.getBoundingClientRect().x,
        e.clientY || menu.getBoundingClientRect().bottom,
      );
    head.append(menu);
    el.append(head);
    const body = element('div', 'node-content');
    body.append(window.CanvasTypes.render(n, api));
    el.append(body);
    const sides = ['in', 'out'].filter((side) => links.canPort(n.kind, side));
    for (const side of sides) {
      const p = element('button', 'port ' + side);
      p.dataset.id = n.id;
      p.dataset.side = side;
      p.setAttribute('aria-label', names[n.kind] + (side === 'in' ? '输入端口' : '输出端口'));
      p.title = p.getAttribute('aria-label') + ' · 拖向空白建节点，Shift 拖动改接';
      p.classList.toggle(
        'connected',
        side === 'in' ? getInputs(n.id).length > 0 : getOutputs(n.id).length > 0,
      );
      p.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          tapPort({ id: n.id, side });
        }
      };
      el.append(p);
    }
    if (n.kind === 'skill') {
      const handle = element('div', 'resize-grip');
      handle.title = '拖动调整节点大小';
      el.append(handle);
    }
    return el;
  }
  const observer = new ResizeObserver(() => {
    measure();
    positionSelection();
    draw();
  });
  function measure() {
    portOffsets.clear();
    for (const el of cards.children)
      portOffsets.set(el.dataset.id, { w: el.offsetWidth, h: el.offsetHeight });
  }
  function render() {
    if (!currentProject || !skillConfig) return;
    observer.disconnect();
    cards.replaceChildren(...graph.nodes.map(nodeElement));
    for (const el of cards.children) observer.observe(el);
    measure();
    paintSelection();
    draw();
    historyState();
  }
  function dims(n) {
    return portOffsets.get(n.id) || { w: n.w || width[n.kind], h: n.h || 180 };
  }
  function anchor(id, side) {
    const n = byId(id),
      d = dims(n);
    return { x: n.x + (side === 'out' ? d.w : 0), y: n.y + d.h / 2 };
  }
  function curve(a, b) {
    const dx = Math.max(42, Math.abs(b.x - a.x) * 0.46);
    return (
      'M ' +
      a.x +
      ' ' +
      a.y +
      ' C ' +
      (a.x + dx) +
      ' ' +
      a.y +
      ', ' +
      (b.x - dx) +
      ' ' +
      b.y +
      ', ' +
      b.x +
      ' ' +
      b.y
    );
  }
  const svg = (tag) => document.createElementNS('http://www.w3.org/2000/svg', tag);
  function path(d, cls) {
    const e = svg('path');
    e.setAttribute('d', d);
    e.setAttribute('class', cls);
    return e;
  }
  function draw() {
    const lines = [];
    for (const e of graph.edges) {
      const d = curve(anchor(e.source, 'out'), anchor(e.target, 'in'));
      const hit = path(d, 'wire-hit');
      hit.dataset.id = e.id;
      lines.push(hit, path(d, 'wire' + (e.id === activeEdge ? ' selected' : '')));
    }
    if (pendingPort?.pointer) {
      const port = pendingPort,
        pointer = port.pointer;
      if (port.migrate) {
        for (const e of graph.edges.filter((edge) =>
          port.side === 'out' ? edge.source === port.id : edge.target === port.id,
        )) {
          const d =
            port.side === 'out'
              ? curve(pointer, anchor(e.target, 'in'))
              : curve(anchor(e.source, 'out'), pointer);
          lines.push(path(d, 'wire preview migration'));
        }
      } else {
        for (const id of portIDs(port).filter(byId)) {
          const a = anchor(id, port.side);
          lines.push(path(port.side === 'out' ? curve(a, pointer) : curve(pointer, a), 'wire preview'));
        }
      }
    }
    cutButton.hidden = !cutAt || !graph.edges.some((e) => e.id === activeEdge);
    if (!cutButton.hidden) {
      cutButton.style.left = cutAt.x + 'px';
      cutButton.style.top = cutAt.y + 'px';
    }
    wires.replaceChildren(...lines);
  }
  const bound = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  function applyView() {
    world.style.setProperty('--inverse-zoom', 1 / view.z);
    world.style.transform = 'translate(' + view.x + 'px,' + view.y + 'px) scale(' + view.z + ')';
    board.style.backgroundSize = 20 * view.z + 'px ' + 20 * view.z + 'px';
    board.style.backgroundPosition = view.x + 'px ' + view.y + 'px';
    $('#zoom-pct').textContent = Math.round(view.z * 100) + '%';
  }
  function local(x, y) {
    const r = board.getBoundingClientRect();
    return { x: (x - r.left - view.x) / view.z, y: (y - r.top - view.y) / view.z };
  }
  function zoom(z, x, y) {
    const r = board.getBoundingClientRect();
    x ??= r.left + r.width / 2;
    y ??= r.top + r.height / 2;
    const at = local(x, y);
    view.z = bound(z, 0.16, 2.5);
    view.x = x - r.left - at.x * view.z;
    view.y = y - r.top - at.y * view.z;
    applyView();
    save();
  }
  function fit(initial = false) {
    const r = board.getBoundingClientRect();
    if (!graph.nodes.length) {
      view = { x: r.width * 0.24, y: r.height * 0.24, z: 1 };
      applyView();
      return;
    }
    const left = Math.min(...graph.nodes.map((n) => n.x)),
      top = Math.min(...graph.nodes.map((n) => n.y));
    const right = Math.max(...graph.nodes.map((n) => n.x + dims(n).w)),
      bottom = Math.max(...graph.nodes.map((n) => n.y + dims(n).h));
    const padLeft = r.width < 650 ? 51 : 78,
      padRight = r.width < 650 ? 12 : 34,
      availableH = Math.max(120, r.height - 93);
    const z = bound(
      Math.min((r.width - padLeft - padRight) / (right - left), availableH / (bottom - top), 1.1),
      0.16,
      1.1,
    );
    view = {
      x: padLeft + (r.width - padLeft - padRight - (right - left) * z) / 2 - left * z,
      y: 18 + (availableH - (bottom - top) * z) / 2 - top * z,
      z,
    };
    if (initial && r.width < 640) {
      view.z = 0.86;
      view.x = 56 - left * 0.86;
      view.y = 26 - top * 0.86;
    }
    applyView();
  }
  function clearConnection() {
    pendingPort = null;
    paintSelection();
    draw();
  }
  function finishLink(from, to) {
    const change = from.migrate
      ? links.migrate(graph.nodes, graph.edges, from, to)
      : links.connect(graph.nodes, graph.edges, from, to);
    if (!change.changed) {
      clearConnection();
      if (change.error) notify(change.error);
      return;
    }
    history();
    graph.edges = change.edges;
    pendingPort = null;
    activeEdge = null;
    render();
    save();
    notify(from.migrate ? '已改接，可撤销' : '已连接');
  }
  function tapPort(port) {
    if (!pendingPort) {
      pendingPort = { ...port };
      paintSelection();
      notify('再点另一端口完成连接');
      return;
    }
    if (
      pendingPort.side === port.side &&
      JSON.stringify(portIDs(pendingPort)) === JSON.stringify(portIDs(port))
    ) {
      clearConnection();
      return;
    }
    finishLink(pendingPort, port);
  }
  function insert(kind, at, from = null, data = {}) {
    if (graph.nodes.length >= nodeLimit(graph.nodes)) {
      notify('当前画布最多容纳 ' + nodeLimit(graph.nodes) + ' 个节点');
      return;
    }
    const n = { id: uid(), kind, x: at.x, y: at.y, data };
    const nextNodes = [...graph.nodes, n];
    const change = from
      ? links.connect(nextNodes, graph.edges, from, { id: n.id, side: from.side === 'out' ? 'in' : 'out' })
      : null;
    if (change && !change.changed) {
      notify(change.error || '无法在此端口创建连接');
      return;
    }
    const enclosing = graph.nodes
      .filter(
        (g) =>
          g.kind === 'group' &&
          at.x >= g.x &&
          at.y >= g.y &&
          at.x <= g.x + dims(g).w &&
          at.y <= g.y + dims(g).h,
      )
      .at(-1);
    history();
    graph.nodes = nextNodes;
    if (enclosing) {
      enclosing.data.members = [...new Set([...(enclosing.data.members || []), n.id])];
    }
    if (change) graph.edges = change.edges;
    active = new Set([n.id]);
    activeEdge = null;
    pendingPort = null;
    render();
    save();
  }
  function openNodeMenu(mode, x, y, at, from = null, focusFirst = true) {
    pop.hidden = true;
    pop.replaceChildren();
    window.NodeMenus.open({
      mode,
      x,
      y,
      focusFirst,
      onChoose: (kind) => {
        if (kind === 'upload') {
          const origin = currentProject;
          const input = document.createElement('input');
          input.type = 'file';
          input.accept = 'image/png,image/jpeg,image/webp';
          input.onchange = async () => {
            if (!input.files.length) return;
            try {
              const data = await window.CanvasTypes.uploadImage(input.files[0]);
              if (currentProject === origin) insert('image', at, null, data);
            } catch (err) {
              notify(err.message);
            }
          };
          input.click();
          return;
        }
        if (kind in definitions) insert(kind, at, from);
      },
    });
  }
  function remove(nodes = active, edge = activeEdge) {
    if (!nodes.size && !edge) return;
    history();
    graph.nodes = graph.nodes.filter((n) => !nodes.has(n.id));
    graph.edges = graph.edges.filter((e) => e.id !== edge && !nodes.has(e.source) && !nodes.has(e.target));
    for (const n of graph.nodes)
      if (n.kind === 'group' && Array.isArray(n.data.members))
        n.data.members = n.data.members.filter((id) => !nodes.has(id));
    active.clear();
    activeEdge = null;
    pendingPort = null;
    render();
    save();
    notify(edge ? '已断开连线' : '已移除节点，可撤销');
  }
  function withMembers(ids) {
    const all = new Set(ids);
    for (const id of all) {
      const n = byId(id);
      if (n?.kind === 'group' && Array.isArray(n.data.members))
        for (const child of n.data.members) if (byId(child)) all.add(child);
    }
    return all;
  }
  function focusNodes(ids) {
    const b = extent(ids);
    if (!b) return;
    const r = board.getBoundingClientRect();
    const z = bound(
      Math.min(
        (r.width - 100) / Math.max(1, b.right - b.left),
        (r.height - 110) / Math.max(1, b.bottom - b.top),
        1.35,
      ),
      0.16,
      1.35,
    );
    view = {
      z,
      x: r.width / 2 - ((b.left + b.right) / 2) * z,
      y: r.height / 2 - ((b.top + b.bottom) / 2) * z,
    };
    active = new Set(ids);
    activeEdge = null;
    clearConnection();
    applyView();
    save();
  }
  function getDetailProof(skillId) {
    return graph.nodes.find(n => n.kind === 'proof' && n.data.detailSkillId === skillId);
  }
  function detailScreens(skillId) {
    return graph.nodes.filter(n => n.kind === 'generate' && n.data.detailSkillId === skillId);
  }
  function extendProof(proof) {
    const skill = byId(proof.data.detailSkillId);
    if (skill?.kind !== 'skill') return notify('关联的电商详情节点已移除');
    const dialog = $('#screen-count');
    const field = $('#screen-count-form').elements.total;
    const current = Math.max(2, ...detailScreens(skill.id).map(n => Number(n.data.pageIndex) || 0));
    field.value = Math.min(24, Math.max(8, current + 1));
    dialog.dataset.skill = skill.id;
    dialog.showModal();
    field.select();
  }
  $('#screen-count-form').onsubmit = e => {
    e.preventDefault();
    const dialog = $('#screen-count');
    const skill = byId(dialog.dataset.skill);
    const total = e.currentTarget.elements.total.valueAsNumber;
    dialog.close();
    if (skill?.kind === 'skill' && Number.isInteger(total) && total >= 2 && total <= 24)
      openStudio(skill, total, true);
  };
  function openStudio(chosen, count = 2, sync = false) {
    if (!skillConfig) return;
    let skill = chosen?.kind === 'skill' ? byId(chosen.id) : null;
    if (!skill) {
      const selected = [...active].map(byId).find(n => n?.kind === 'skill' || n?.data.detailSkillId);
      skill = selected?.kind === 'skill' ? selected : byId(selected?.data.detailSkillId);
    }
    skill ||= graph.nodes.find(n => n.kind === 'skill');
    const right = (extent(graph.nodes.map(n => n.id))?.right ?? -100) + 100;
    const make = (kind, x, y, data = {}) => ({ id: uid(), kind, x, y, data });
    const added = [], patches = [], paths = [];
    if (!skill) {
      skill = make('skill', right, 0);
      added.push(skill);
    }
    let startX = added.length ? right + width.skill + 92 : right;
    if (!getOutputs(skill.id).some(n => n.kind === 'result')) {
      const output = make('result', startX, skill.y);
      added.push(output);
      paths.push([skill.id, output.id]);
      startX += width.result + 90;
    }
    let proof = getDetailProof(skill.id);
    const screens = detailScreens(skill.id);
    if (!proof) {
      proof = make('proof', startX + 2 * (width.generate + 64), skill.y, {detailSkillId: skill.id});
      added.push(proof);
    }
    const x = proof.x - 2 * (width.generate + 64);
    const reply = skill.data.lastRun;
    const readyReply = reply?.type !== 'request' && typeof reply?.text === 'string' &&
      window.DetailFlow.currentReply(skill, api);
    const refs = getInputs(skill.id).filter(n => ['image', 'artboard', 'generate'].includes(n.kind));
    for (let page = 1; page <= count; page++) {
      let screen = screens.find(n => n.data.pageIndex === page);
      const isNew = !screen;
      if (isNew) {
        screen = make('generate', x + ((page - 1) % 2) * (width.generate + 64),
          proof.y + Math.floor((page - 1) / 2) * 535,
          {detailSkillId: skill.id, pageIndex: page, label: '第 ' + page + ' 屏', size: '1024x1536'});
        screens.push(screen);
        added.push(screen);
      }
      if (isNew || sync) {
        paths.push([skill.id, screen.id], [screen.id, proof.id], ...refs.map(n => [n.id, screen.id]));
      } else if (added.includes(proof)) paths.push([screen.id, proof.id]);
      if ((isNew || sync) && readyReply && (page > 2 ? reply.stage !== 1 : reply.stage !== 2)) {
        const prompt = '只生成电商详情第 ' + page + ' 屏的单张成图。遵守下方方案里的商品事实、该屏文案和版式，画面中仅包含这一屏。\n\n' + reply.text.trim();
        if ((!screen.data.prompt || screen.data.prompt === screen.data.suggestedPrompt) && screen.data.prompt !== prompt)
          patches.push([screen, { prompt, suggestedPrompt: prompt }]);
      }
    }
    const nodes = graph.nodes.concat(added);
    if (nodes.length > nodeLimit(nodes)) return notify('画布最多容纳 ' + nodeLimit(nodes) + ' 个节点，请减少本次补充的屏数');
    let edges = graph.edges;
    for (const [source, target] of paths) {
      if (edges.some(e => e.source === source && e.target === target)) continue;
      const change = links.connect(nodes, edges, {id: source, side: 'out'}, {id: target, side: 'in'});
      if (change.error) return notify(change.error);
      edges = change.edges;
    }
    if (added.length || patches.length || edges !== graph.edges) {
      history();
      graph.nodes = nodes;
      graph.edges = edges;
      patches.forEach(([node, patch]) => Object.assign(node.data, patch));
      render();
    }
    const focus = count > 2 || board.clientWidth < 680 ? [proof] : [...screens.filter(n => n.data.pageIndex <= 2), proof];
    focusNodes(focus.map(n => n.id));
    active = new Set([proof.id]);
    paintSelection();
    draw();
    if (sync) notify('分屏已就绪，已填写的自定义提示词会保留');
    return proof;
  }
  function groupSelected() {
    const members = [...active].filter((id) => byId(id) && byId(id).kind !== 'group');
    if (members.length < 2) {
      notify('选择至少两个普通节点后打组');
      return;
    }
    if (graph.nodes.length >= nodeLimit(graph.nodes)) {
      notify('当前画布最多容纳 ' + nodeLimit(graph.nodes) + ' 个节点');
      return;
    }
    const b = extent(members),
      g = {
        id: uid(),
        kind: 'group',
        x: b.left - 22,
        y: b.top - 66,
        w: b.right - b.left + 44,
        h: b.bottom - b.top + 88,
        data: { members },
      };
    history();
    for (const n of graph.nodes)
      if (n.kind === 'group' && Array.isArray(n.data.members))
        n.data.members = n.data.members.filter((id) => !members.includes(id));
    graph.nodes.unshift(g);
    active = new Set([g.id]);
    activeEdge = null;
    pendingPort = null;
    render();
    save();
  }
  $('#selection-group').onclick = groupSelected;
  $('#selection-focus').onclick = () => focusNodes(active);
  $('#selection-copy').onclick = () => duplicate(active);
  function duplicate(ids) {
    if (graph.nodes.length + withMembers(ids).size > nodeLimit(graph.nodes)) {
      notify('当前画布最多容纳 ' + nodeLimit(graph.nodes) + ' 个节点');
      return;
    }
    history();
    active = cloneNodes(ids);
    activeEdge = null;
    render();
    save();
  }
  function cloneNodes(ids) {
    const members = withMembers(ids);
    const coords = new Map();
    for (const n of graph.nodes.filter((n) => members.has(n.id))) {
      const c = cloneRecord(n);
      c.id = uid();
      c.x += 28;
      c.y += 28;
      coords.set(n.id, c.id);
      graph.nodes.push(c);
    }
    for (const newId of coords.values()) {
      const cloned = byId(newId);
      if (cloned.data.detailSkillId) {
        if (coords.has(cloned.data.detailSkillId)) cloned.data.detailSkillId = coords.get(cloned.data.detailSkillId);
        else delete cloned.data.detailSkillId;
      }
      if (cloned.kind === 'proof' && Array.isArray(cloned.data.order))
        cloned.data.order = cloned.data.order.map(id => coords.get(id)).filter(Boolean);
      if (cloned.kind === 'group' && Array.isArray(cloned.data.members))
        cloned.data.members = cloned.data.members.map((id) => coords.get(id)).filter(Boolean);
      const bindings = cloned.data?.directive?.bindings;
      if (bindings && typeof bindings === 'object') {
        for (const [label, oldId] of Object.entries(bindings))
          if (coords.has(oldId)) bindings[label] = coords.get(oldId);
      }
    }
    const extra = graph.edges
      .filter((e) => coords.has(e.source) && coords.has(e.target))
      .map((e) => ({ ...e, id: uid(), source: coords.get(e.source), target: coords.get(e.target) }));
    graph.edges.push(...extra);
    return new Set([...ids].map((id) => coords.get(id)).filter(Boolean));
  }
  const closeMenu = () => {
    window.NodeMenus.close();
    pop.hidden = true;
    pop.replaceChildren();
  };
  function menu(x, y, items, caption) {
    closeMenu();
    if (caption) pop.append(element('div', 'menu-caption', caption));
    for (const [label, glyph, fn, reason] of items) {
      const b = element('button');
      b.setAttribute('role', 'menuitem');
      b.disabled = !fn;
      if (reason) b.title = reason;
      const i = element('i', 'ico');
      i.append(icon(glyph));
      b.append(i, document.createTextNode(label));
      b.onclick = () => {
        closeMenu();
        fn();
      };
      pop.append(b);
    }
    pop.hidden = false;
    pop.style.left = bound(x, 6, innerWidth - pop.offsetWidth - 6) + 'px';
    pop.style.top = bound(y, 6, innerHeight - pop.offsetHeight - 6) + 'px';
    pop.querySelector('button')?.focus({ preventScroll: true });
  }
  function nodeMenu(n, x, y) {
    active = new Set([n.id]);
    activeEdge = null;
    paintSelection();
    draw();
    const items = [];
    if (n.kind === 'skill') items.push(['打开分屏工作台', 'image', () => openStudio(n)]);
    if (n.kind === 'proof' && n.data.detailSkillId) items.push(['补充分屏', 'plus', () => extendProof(n)]);
    if (n.kind === 'image') items.push(['从素材库选择', 'image', () => chooseAsset(n)]);
    if (n.kind === 'group') items.push(['解组', 'undo', () => remove(new Set([n.id]), null)]);
    if (n.kind === 'skill')
      items.push([
        '添加详情输出',
        'result',
        () => insert('result', { x: n.x + dims(n).w + 80, y: n.y }, { id: n.id, side: 'out' }),
      ]);
    if (n.kind === 'skill')
      items.push([
        '添加并连接参考图',
        'image',
        () => insert('image', { x: n.x - width.image - 70, y: n.y + 58 }, { id: n.id, side: 'in' }),
      ]);
    items.push(
      [
        '复制节点',
        'copy',
        () => {
          duplicate(active);
        },
      ],
      ['移除节点', 'trash', () => remove(new Set([n.id]), null)],
    );
    menu(x, y, items);
  }
  let imageClipboard;
  function checkedImage(n) {
    return (
      n &&
      typeof n.data?.image === 'string' &&
      /^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/]+=*$/i.test(n.data.image)
    );
  }
  function imageAsset(n) {
    return { image: n.data.image, name: n.data.name || '图片', width: n.data.width, height: n.data.height };
  }
  async function storeAsset(n) {
    if (!checkedImage(n) || !store) {
      notify('图片或本机素材库存储未就绪');
      return;
    }
    const asset = imageAsset(n);
    try {
      await trackTask(() => store.assets([asset]));
      notify('图片已保存到本机素材库');
    } catch {
      notify('素材保存失败，请检查本机存储空间');
    }
  }
  async function chooseAsset(n) {
    if (!store) {
      notify('本机素材库不可用');
      return;
    }
    try {
      const assets = await store.assets();
      if (byId(n.id) !== n) return;
      if (!assets.length) {
        notify('素材库为空，可右击已有图片保存');
        return;
      }
      const dlg = document.createElement('dialog'),
        head = element('div', 'dialog-head'),
        close = element('button', '', '关闭');
      close.onclick = () => dlg.close();
      head.append(element('h2', '', '从素材库选择'), close);
      dlg.append(head);
      const list = element('div', 'asset-choices');
      for (const data of assets) {
        if (!checkedImage({ data })) continue;
        const button = element('button'),
          img = element('img');
        img.src = data.image;
        img.alt = '';
        button.append(img, element('span', '', data.name));
        button.onclick = () => {
          if (byId(n.id) === n) {
            update(n.id, data);
            render();
          }
          dlg.close();
        };
        list.append(button);
      }
      dlg.append(list);
      document.body.append(dlg);
      dlg.onclose = () => dlg.remove();
      dlg.showModal();
    } catch {
      notify('素材库读取失败');
    }
  }
  function imageMenu(n, x, y) {
    if (!checkedImage(n)) return;
    active = new Set([n.id]);
    activeEdge = null;
    paintSelection();
    draw();
    menu(
      x,
      y,
      [
        [
          '下载图片',
          'download',
          () => {
            const a = document.createElement('a');
            a.href = n.data.image;
            a.download =
              (n.data.name || '画布图片').replace(/\.[^.]*$/, '') +
              '.' +
              n.data.image.split(';')[0].split('/')[1].replace('jpeg', 'jpg');
            a.click();
          },
        ],
        ['保存到素材库', 'folder', () => storeAsset(n)],
        [
          '复制',
          'copy',
          () => {
            imageClipboard = imageAsset(n);
            notify('已复制图片，可粘贴到图片节点');
          },
        ],
        [
          '粘贴',
          'upload',
          imageClipboard
            ? () => {
                update(n.id, imageClipboard);
                render();
              }
            : null,
          '先复制画布中的图片',
        ],
        ['副本', 'copy', () => duplicate(active)],
        ['上传到飞书', 'upload', null, '本试用版未连接飞书'],
        ['删除', 'trash', () => remove(new Set([n.id]), null)],
        [
          '问题反馈与诊断',
          'help',
          () => {
            const dlg = document.createElement('dialog'),
              head = element('div', 'dialog-head'),
              close = element('button', '', '关闭');
            close.onclick = () => dlg.close();
            head.append(element('h2', '', '图片节点诊断'), close);
            dlg.append(head);
            const rows = [
              ['文件', n.data.name || '未命名'],
              ['尺寸', (n.data.width || '?') + ' × ' + (n.data.height || '?')],
              ['输入连线', getInputs(n.id).length],
              ['输出连线', getOutputs(n.id).length],
              ['节点 ID', n.id],
            ];
            const list = element('dl', 'shortcuts');
            for (const [key, value] of rows) list.append(element('dt', '', key), element('dd', '', value));
            dlg.append(list);
            document.body.append(dlg);
            dlg.onclose = () => dlg.remove();
            dlg.showModal();
          },
        ],
      ],
      '图片操作',
    );
  }
  function confirmation(title, body, fn) {
    $('#confirm-title').textContent = title;
    $('#confirm-body').textContent = body;
    $('#confirm-ok').onclick = () => {
      $('#confirm').close();
      fn();
    };
    $('#confirm').showModal();
  }
  function exportFile() {
    const blob = new Blob([JSON.stringify({ format: 'peichuang.detail.trial.v1', graph }, null, 2)], {
      type: 'application/json',
    });
    const u = URL.createObjectURL(blob),
      a = document.createElement('a');
    a.href = u;
    const name = $('.project-title').textContent.replace(/[<>:"/\\|?*]/g, '_');
    a.download = (name || '画布') + '-工作流.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
  }
  function setTool(value) {
    tool = value;
    board.classList.toggle('hand', tool === 'hand');
    for (const id of ['select', 'hand']) {
      const b = $('#' + id + '-tool');
      b.classList.toggle('active', tool === id);
      b.setAttribute('aria-pressed', String(tool === id));
    }
    clearConnection();
  }
  function pointFrom(el) {
    const side = el.dataset.side;
    return el.dataset.id ? { id: el.dataset.id, side } : { ids: selectedPortIds(side), side };
  }
  function cancelDrag() {
    const g = gesture;
    gesture = null;
    if (g && board.hasPointerCapture(g.pid)) board.releasePointerCapture(g.pid);
    if (g?.type === 'marquee') active = g.previous;
    if (g?.moved && ['nodes', 'resize'].includes(g.type)) {
      graph = g.before;
      active = new Set(g.selectedBefore || active);
      render();
    }
    board.classList.remove('dragging');
    $('#marquee').hidden = true;
    clearConnection();
  }
  cutButton.onclick = (e) => {
    e.stopPropagation();
    if (activeEdge) remove(new Set(), activeEdge);
  };
  for (const port of selectionBox.querySelectorAll('.port')) {
    port.onkeydown = (e) => {
      if (['Enter', ' '].includes(e.key)) {
        e.preventDefault();
        e.stopPropagation();
        tapPort(pointFrom(port));
      }
    };
  }

  board.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.button !== 1) return;
    const target = e.target,
      p = target.closest('.port'),
      nodeEl = target.closest('.node');
    const x = e.clientX,
      y = e.clientY;
    if (target.closest('#wire-cut,.selection-tools')) return;
    if (gesture) return;
    closeMenu();
    const start = (type, extra = {}) => {
      gesture = { type, x, y, pid: e.pointerId, moved: false, ...extra };
      e.preventDefault();
      board.setPointerCapture(e.pointerId);
    };
    if (e.button === 1 || tool === 'hand' || space) {
      start('pan', { ox: view.x, oy: view.y });
      board.classList.add('dragging');
      return;
    }
    if (p) {
      const chosen = pointFrom(p);
      if (pendingPort) {
        tapPort(chosen);
        return;
      }
      if (e.shiftKey) {
        if (chosen.ids || active.size !== 1 || !active.has(chosen.id) || ['group', 'note', 'batch'].includes(byId(chosen.id)?.kind)) {
          notify('单选一个可改接节点，再从已连线的一侧按 Shift 拖动');
          return;
        }
        if (
          !graph.edges.some((edge) =>
            chosen.side === 'in' ? edge.target === chosen.id : edge.source === chosen.id,
          )
        ) {
          notify('这一侧还没有可改接的连线');
          return;
        }
        chosen.migrate = true;
        active = new Set([chosen.id]);
      }
      activeEdge = null;
      cutAt = null;
      start('wire', { from: chosen });
      pendingPort = { ...chosen };
      paintSelection();
      return;
    }
    if (target.classList.contains('wire-hit')) {
      clearConnection();
      active.clear();
      activeEdge = target.dataset.id;
      cutAt = local(x, y);
      paintSelection();
      draw();
      board.focus();
      return;
    }
    if (nodeEl) {
      const n = byId(nodeEl.dataset.id);
      if (target.closest('button,input,textarea,select,dialog,a,label')) return;
      clearConnection();
      if (target.closest('.resize-grip')) {
        start('resize', { n, before: snapshots(), ow: dims(n).w, oh: dims(n).h });
        return;
      }
      selectNode(n.id, e.shiftKey);
      if (!active.has(n.id)) return;
      if (target.closest('.node-head') || target === nodeEl) {
        nodeEl.focus({ preventScroll: true });
        start('nodes', {
          before: snapshots(),
          selectedBefore: [...active],
          copy: e.ctrlKey || e.metaKey,
          orig: [...withMembers(active)].map((id) => ({ id, x: byId(id).x, y: byId(id).y })),
        });
      }
      return;
    }
    clearConnection();
    if (e.shiftKey) {
      start('marquee', { origin: local(x, y), previous: new Set(active) });
      return;
    }
    active.clear();
    activeEdge = null;
    paintSelection();
    draw();
    board.focus({ preventScroll: true });
    start('pan', { ox: view.x, oy: view.y });
    board.classList.add('dragging');
  });
  board.addEventListener('pointermove', (e) => {
    const x = e.clientX,
      y = e.clientY;
    if (!gesture) {
      if (pendingPort) {
        pendingPort.pointer = local(x, y);
        draw();
      }
      return;
    }
    if (e.pointerId !== gesture.pid) return;
    const g = gesture,
      dx = x - g.x,
      dy = y - g.y;
    if (!g.moved && Math.hypot(dx, dy) < 3) return;
    if (!g.moved && g.type === 'nodes' && g.copy) {
      if (graph.nodes.length + withMembers(active).size > nodeLimit(graph.nodes)) {
        cancelDrag();
        notify('当前画布最多容纳 ' + nodeLimit(graph.nodes) + ' 个节点');
        return;
      }
      active = cloneNodes(active);
      render();
      g.orig = [...withMembers(active)].map((id) => ({ id, x: byId(id).x - 28, y: byId(id).y - 28 }));
      g.copy = false;
    }
    g.moved = true;
    if (g.type === 'marquee') {
      const at = local(x, y),
        left = Math.min(at.x, g.origin.x),
        top = Math.min(at.y, g.origin.y),
        right = Math.max(at.x, g.origin.x),
        bottom = Math.max(at.y, g.origin.y);
      Object.assign($('#marquee').style, {
        left: left + 'px',
        top: top + 'px',
        width: right - left + 'px',
        height: bottom - top + 'px',
      });
      $('#marquee').hidden = false;
      active = new Set(g.previous);
      for (const n of graph.nodes) {
        const size = dims(n);
        if (n.x <= right && n.x + size.w >= left && n.y <= bottom && n.y + size.h >= top) active.add(n.id);
      }
      activeEdge = null;
      paintSelection();
      draw();
    }
    if (g.type === 'pan') {
      view.x = g.ox + dx;
      view.y = g.oy + dy;
      applyView();
    }
    if (g.type === 'wire' && pendingPort) {
      pendingPort.pointer = local(x, y);
      draw();
    }
    if (g.type === 'nodes') {
      for (const o of g.orig) {
        const n = byId(o.id);
        n.x = o.x + dx / view.z;
        n.y = o.y + dy / view.z;
        const el = cardFor(n.id);
        el.style.left = n.x + 'px';
        el.style.top = n.y + 'px';
      }
      positionSelection();
      draw();
    }
    if (g.type === 'resize') {
      const n = g.n;
      n.w = bound(g.ow + dx / view.z, width[n.kind], 760);
      n.h = bound(g.oh + dy / view.z, 319, 860);
      const el = cardFor(n.id);
      el.style.width = n.w + 'px';
      el.style.minHeight = n.h + 'px';
      measure();
      draw();
    }
  });
  function finish(e, cancel) {
    if (!gesture || e.pointerId !== gesture.pid) return;
    if (cancel) {
      cancelDrag();
      return;
    }
    const g = gesture;
    gesture = null;
    board.classList.remove('dragging');
    if (board.hasPointerCapture(e.pointerId)) board.releasePointerCapture(e.pointerId);
    if (g.type === 'marquee') {
      $('#marquee').hidden = true;
      return;
    }
    if (g.type === 'wire') {
      if (!g.moved) {
        if (g.from.migrate) clearConnection();
        else notify('再点另一端口完成连接');
        return;
      }
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const port = el?.closest('.port'),
        node = el?.closest('.node');
      if (port) {
        const end = pointFrom(port);
        if (g.from.migrate) end.side = g.from.side;
        finishLink(g.from, end);
        return;
      }
      if (node) {
        const side = g.from.migrate ? g.from.side : g.from.side === 'out' ? 'in' : 'out';
        const end = { id: node.dataset.id, side },
          handle = el?.closest('[data-batch-handle]')?.dataset.batchHandle;
        if (side === 'in' && handle) end.handle = handle;
        finishLink(g.from, end);
        return;
      }
      clearConnection();
      if (!g.from.migrate && el?.closest('#board'))
        openNodeMenu(
          g.from.side === 'in' ? 'input' : 'output',
          e.clientX,
          e.clientY,
          local(e.clientX, e.clientY),
          g.from,
        );
      return;
    }
    if (g.moved) {
      if (g.before) history(g.before);
      save();
    }
  }
  board.addEventListener('pointerup', (e) => finish(e, false));
  board.addEventListener('pointercancel', (e) => finish(e, true));
  board.addEventListener(
    'wheel',
    (e) => {
      if (e.target.closest('textarea,select') && !e.ctrlKey && !e.metaKey) return;
      const pages = e.target.closest('.proof-pages');
      if (pages && pages.scrollHeight > pages.clientHeight && !e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const f = e.deltaY < 0 ? 1.1 : 1 / 1.1;
        zoom(view.z * f, e.clientX, e.clientY);
      } else {
        const m = e.deltaMode === 1 ? 16 : 1;
        view.x -= (e.shiftKey && e.deltaX === 0 ? e.deltaY : e.deltaX) * m;
        view.y -= (e.shiftKey && e.deltaX === 0 ? 0 : e.deltaY) * m;
        applyView();
        save();
      }
    },
    { passive: false },
  );
  board.addEventListener('dblclick', (e) => {
    // Pointer capture sends the click to the board even when it started on a node header.
    const hit = document.elementFromPoint(e.clientX, e.clientY);
    if (
      !board.contains(hit) ||
      hit.closest('button,input,select,textarea,video,audio,.port,.wire-hit,.selection-tools')
    )
      return;
    const n = hit.closest('.node');
    if (n) {
      focusNodes(new Set([n.dataset.id]));
      return;
    }
    openNodeMenu('blank', e.clientX, e.clientY, local(e.clientX, e.clientY));
  });
  board.addEventListener('contextmenu', (e) => {
    if (e.target.closest('input,textarea')) return;
    const el = e.target.closest('.node');
    if (el && byId(el.dataset.id).kind === 'image' && byId(el.dataset.id).data.image) {
      e.preventDefault();
      clearConnection();
      imageMenu(byId(el.dataset.id), e.clientX, e.clientY);
      return;
    }
    // Creation on the original canvas is a double-click action.
    e.preventDefault();
    closeMenu();
    clearConnection();
  });
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (!pop.hidden && !pop.contains(e.target)) closeMenu();
    },
    true,
  );
  function editable(target) {
    return !!target.closest('input,textarea,select,[contenteditable="true"]');
  }
  document.addEventListener('keydown', (e) => {
    if (!currentProject || editor.inert) return;
    if (document.querySelector('dialog[open]') || window.NodeMenus.isOpen()) return;
    if (e.key === 'Escape') {
      cancelDrag();
      closeMenu();
      return;
    }
    if (pop.contains(document.activeElement) && !pop.hidden) {
      if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
        e.preventDefault();
        const opts = [...pop.querySelectorAll('button')];
        opts[
          (opts.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1) + opts.length) %
            opts.length
        ].focus();
      }
      return;
    }
    if (editable(e.target)) return;
    if (e.key === ' ' && e.target.closest('button')) return;
    const key = e.key.toLowerCase(),
      ctrl = e.metaKey || e.ctrlKey;
    if (key === ' ') {
      e.preventDefault();
      space = true;
      board.classList.add('space');
      return;
    }
    if (ctrl && key === 'g') {
      e.preventDefault();
      groupSelected();
      return;
    }
    if (ctrl && key === 'z') {
      e.preventDefault();
      travel(e.shiftKey);
      return;
    }
    if (ctrl && key === 'y') {
      e.preventDefault();
      travel(true);
      return;
    }
    if (ctrl || e.altKey) return;
    if (['delete', 'backspace'].includes(key)) {
      e.preventDefault();
      remove();
      return;
    }
    if (key === 'v') setTool('select');
    if (key === 'h') setTool('hand');
    if (key === 'f') {
      fit();
      save();
    }
    if (key === 'a') $('#add').click();
  });
  document.addEventListener('keyup', (e) => {
    if (e.key === ' ') {
      space = false;
      board.classList.remove('space');
    }
  });
  window.addEventListener('blur', () => {
    space = false;
    board.classList.remove('space');
  });
  $('#select-tool').onclick = () => setTool('select');
  $('#hand-tool').onclick = () => setTool('hand');
  $('#undo').onclick = () => travel(false);
  $('#redo').onclick = () => travel(true);
  $('#zoom-out').onclick = () => zoom(view.z / 1.1);
  $('#zoom-in').onclick = () => zoom(view.z * 1.1);
  $('#zoom-pct').onclick = () => zoom(1);
  $('#fit').onclick = () => {
    fit();
    save();
  };
  $('#settings').onclick = openSettings;
  $('#open-detail-studio').onclick = () => openStudio();
  $('#help').onclick = () => $('#guide').showModal();
  function openRail(focusFirst) {
    if (gesture || pendingPort || document.querySelector('dialog[open]')) return;
    const r = $('#add').getBoundingClientRect();
    openNodeMenu('rail', r.right + 4, r.top, local(innerWidth * 0.47, innerHeight * 0.44), null, focusFirst);
  }
  $('#add').onclick = () => openRail(true);
  $('#add').addEventListener('pointerenter', (e) => {
    if (e.pointerType === 'mouse' && !e.buttons) openRail(false);
  });
  $('#add').addEventListener('keydown', (e) => {
    if (['ArrowDown', 'ArrowRight'].includes(e.key)) {
      e.preventDefault();
      openRail(true);
    }
  });

  $('#jump').onclick = () => {
    const bounds = $('#jump').getBoundingClientRect();
    if (!graph.nodes.length) {
      notify('画布里还没有节点');
      return;
    }
    menu(
      bounds.left,
      Math.max(8, bounds.top - graph.nodes.length * 34 - 36),
      graph.nodes.map((n, i) => [
        names[n.kind] +
          (graph.nodes.some((other, j) => j !== i && other.kind === n.kind)
            ? ' ' + (1 + graph.nodes.slice(0, i).filter((item) => item.kind === n.kind).length)
            : ''),
        n.kind,
        () => {
          const r = board.getBoundingClientRect(),
            d = dims(n),
            z = bound((r.width - 67) / d.w, 0.48, 1);
          view = {
            x: 50 + (r.width - 57 - d.w * z) / 2 - n.x * z,
            y: Math.max(15, (r.height - 60 - d.h * z) / 2) - n.y * z,
            z,
          };
          active = new Set([n.id]);
          activeEdge = null;
          applyView();
          paintSelection();
          draw();
          save();
        },
      ]),
      '定位节点',
    );
  };
  $('#file-menu').onclick = () => {
    const b = $('#file-menu').getBoundingClientRect();
    const original = currentProject?.id === originalProjectId;
    menu(b.left - 90, b.bottom + 6, [
      ['电商详情 · 分屏工作台', 'image', () => openStudio()],
      ['导出工作流', 'download', exportFile],
      ['导入工作流', 'upload', () => $('#import-file').click()],
      [
        '恢复初始布局',
        'undo',
        () =>
          confirmation('恢复初始工作流？', (original ? '将恢复四个电商详情起始节点' : '将恢复空白画布') + '，替换当前项目内容。此操作可以撤销。', () => {
            history();
            graph = original ? fresh() : {nodes: [], edges: []};
            active.clear();
            activeEdge = null;
            pendingPort = null;
            render();
            fit(true);
            save();
          }),
      ],
      [
        document.documentElement.dataset.theme === 'light' ? '切换深色' : '切换浅色',
        'sun',
        () => {
          const t = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
          document.documentElement.dataset.theme = t;
          try {
            localStorage.setItem('pc-detail-theme', t);
          } catch {}
        },
      ],
    ]);
  };
  $('#import-file').onchange = async (e) => {
    const origin = currentProject;
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      if (file.size > 256 * 1024 * 1024) throw Error('工作流文件超过 256 MB');
      const raw = JSON.parse(await file.text());
      if (origin !== currentProject) return;
      if (raw.format !== 'peichuang.detail.trial.v1') throw Error('请选择由本试用版导出的工作流 JSON');
      const next = validate(raw.graph);
      confirmation('打开导入的工作流？', '导入后将替换当前画布，可以撤销。', () => {
        history();
        graph = next;
        active.clear();
        activeEdge = null;
        pendingPort = null;
        render();
        fit();
        save();
        notify('工作流已导入');
      });
    } catch (err) {
      notify(err.message);
    }
  };
  document.querySelectorAll('[data-close]').forEach((b) => (b.onclick = () => b.closest('dialog').close()));
  $('#settings-form').onsubmit = (e) => {
    e.preventDefault();
    settingsDrafts[settingsKind] = readSettings();
    const changed = ['text', 'image'].filter(k => k === settingsKind ||
      JSON.stringify(settingsDrafts[k]) !== JSON.stringify(k === 'text' ? model : imageModel));
    for (const k of changed) {
      const d = settingsDrafts[k];
      if (!d.baseUrl || !d.model || !URL.canParse(d.baseUrl) || !/^https?:\/\//i.test(d.baseUrl)) {
        showModelKind(k);
        notify('请填写该模型的完整服务地址和模型名称');
        return;
      }
    }
    for (const k of changed) {
      const d = settingsDrafts[k];
      if (k === 'text') { model = d; modelEnabled = true; }
      else { imageModel = d; imageModelEnabled = true; }
      try { localStorage.setItem(modelStorage[k], JSON.stringify({ baseUrl: d.baseUrl, model: d.model })); } catch {}
    }
    $('#config').close();
    render();
    notify('模型设置已应用');
  };
  function restoreModelSettings() {
    try {
      document.documentElement.dataset.theme =
        localStorage.getItem('pc-detail-theme') === 'light' ? 'light' : 'dark';
      for (const [k, target] of Object.entries({ text: model, image: imageModel })) {
        const s = JSON.parse(localStorage.getItem(modelStorage[k]) || '{}');
        target.baseUrl = String(s.baseUrl || '');
        target.model = String(s.model || '');
      }
    } catch {}
  }
  async function loadSkill() {
    if (skillConfig) return;
    const resp = await fetch('/api/skill');
    if (!resp.ok) throw Error('电商详情技能未加载，请重新打开本地启动器');
    const config = await resp.json();
    if (!config?.promptTemplate || !window.DetailFlow) throw Error('电商详情技能加载失败');
    skillConfig = config;
  }

  function projectUrl(id) {
    return location.pathname + location.search + (id ? '#project/' + encodeURIComponent(id) : '');
  }
  function navigateAddress(id, replace = false) {
    const path = projectUrl(id);
    if (path === location.pathname + location.search + location.hash) return;
    window.history[replace ? 'replaceState' : 'pushState'](null, '', path);
  }
  let transitions = Promise.resolve();
  let switching = 0;
  function transition(work, propagate = false) {
    switching++;
    home.inert = editor.inert = true;
    const result = transitions.then(work);
    transitions = result
      .catch((error) => {
        navigateAddress(currentProject?.id, true);
        if (error.code === 'PROJECT_CONFLICT') reportSaveError(error);
        else notify(error.message || '项目切换失败，请重试');
        return false;
      })
      .finally(() => {
        if (!--switching) home.inert = editor.inert = false;
      });
    return propagate ? result : transitions;
  }
  const tutorialDigest = '744c8263787b23efd35c3e61ab6674a1770bb9deb0fdffdc9d59238016797d3a';
  async function importPackage(file, tutorial = false) {
    if (!file?.size || file.size > 256 * 1024 * 1024) throw Error('请选择 256 MiB 以内的 .xiaoyang 项目包');
    const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    const sha256 = [...new Uint8Array(digest)].map((x) => x.toString(16).padStart(2, '0')).join('');
    if (tutorial && sha256 !== tutorialDigest) throw Error('本地教程案例与原附件不符，请重新下载原文件');
    const response = await fetch('/api/import-project', {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: file,
    });
    const payload = await response.json().catch(() => {
      throw Error('本地服务没有返回可读的项目，请重启启动器再试');
    });
    if (!response.ok) throw Error(payload.error || '项目包导入失败');
    const source = window.ProjectMedia.resolveWorkflow(payload.workflow, payload.assets);
    const converted = window.ProjectConvert.convert(
      source,
      file.name.replace(/\.(xiaoyang|wuxianhuabu)$/i, ''),
    );
    const imported = validate(converted.graph);
    const warnings = [...(converted.report?.warnings || [])];
    if (converted.report?.missingAssets?.length)
      warnings.push('有 ' + converted.report.missingAssets.length + ' 处旧素材引用未能预览。');
    if (payload.report.assetFiles > payload.report.resolvedAssets)
      warnings.push(
        '包中另有 ' + (payload.report.assetFiles - payload.report.resolvedAssets) + ' 个未被画布引用的文件。',
      );
    const importInfo = {
      fileName: file.name,
      sha256,
      assetFiles: payload.report.assetFiles,
      resolvedAssets: payload.report.resolvedAssets,
      warnings,
      unknownTypes: converted.report?.unknownTypes || [],
    };
    const project = await store.importProject(converted.name, imported, converted.view, importInfo, tutorial);
    selectedId = project.id;
    await showLibrary();
    notify(
      '已导入「' + project.name + '」 · ' + project.nodeCount + ' 个节点，' + project.edgeCount + ' 条连线',
    );
    return project;
  }
  async function showTutorial() {
    const existing = (await store.list()).find((p) => p.importInfo?.sha256 === tutorialDigest);
    if (existing) {
      selectedId = existing.id;
      await showLibrary(true);
    } else {
      notify('正在导入教程里的「新案例.xiaoyang」…');
      const response = await fetch('/examples/tutorial.xiaoyang');
      if (!response.ok) throw Error('本机缺少教程里的新案例文件，可用「导入项目」选择原包');
      await importPackage(new File([await response.blob()], '新案例.xiaoyang'), true);
    }
    navigateAddress(null, true);
  }
  function paintLibrary(resetSearch = false) {
    window.ProjectHome.render(home, {
      projects,
      selectedId,
      resetSearch,
      onImport: (file) => transition(() => importPackage(file), true),
      onSelect(id) {
        selectedId = id;
        paintLibrary();
      },
      onEnter: (id) =>
        transition(async () => {
          await enterProject(id);
          navigateAddress(id);
        }),
      onCreate: (name) =>
        transition(async () => {
          const project = await store.create(name, { nodes: [], edges: [] });
          selectedId = project.id;
          await showLibrary();
        }),
      onRename: (id, name) =>
        transition(async () => {
          await store.rename(id, name);
          selectedId = id;
          await showLibrary();
        }),
    });
  }
  function detachEditor() {
    const old = currentProject;
    if (!old) return;
    closeMenu();
    for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
    if (gesture && board.hasPointerCapture(gesture.pid)) board.releasePointerCapture(gesture.pid);
    gesture = pendingPort = activeEdge = cutAt = editMark = null;
    active.clear();
    space = false;
    board.classList.remove('space', 'dragging');
    $('#marquee').hidden = true;
    back = [];
    forward = [];
    cancelAnimationFrame(derivedFrame);
    derivedFrame = null;
    changedInputs.clear();
    observer.disconnect();
    cards.replaceChildren();
    wires.replaceChildren();
    portOffsets.clear();
    currentProject = api = null;
    old.graph = graph;
    old.view = view;
    graph = { nodes: [], edges: [] };
    release(old);
  }
  async function showLibrary(resetSearch = false) {
    if (currentProject) await flush(currentProject);
    projects = await store.list();
    detachEditor();
    if (!projects.some((p) => p.id === selectedId)) selectedId = projects[0]?.id;
    editor.hidden = true;
    home.hidden = false;
    document.title = '项目库 · AU画布';
    paintLibrary(resetSearch);
  }
  async function enterProject(id) {
    if (currentProject?.id === id) return;
    if (currentProject) await flush(currentProject);
    await loadSkill();
    let project = liveProjects.get(id);
    if (!project) {
      const saved = await store.load(id);
      project = { id, graph: validate(saved.graph), view: saved.view, revision: 0, stored: 0, tasks: 0 };
    }
    const meta = await store.touch(id);
    detachEditor();
    selectedId = id;
    liveProjects.set(id, project);
    currentProject = project;
    api = apiFor(project);
    graph = project.graph;
    view = { x: 90, y: 60, z: 1 };
    home.hidden = true;
    editor.hidden = false;
    $('.project-title').textContent = meta.name;
    $('.project-title').title = meta.name;
    document.title = meta.name + ' · AU画布';
    board.setAttribute('aria-label', meta.name + ' · 节点画布');
    $('#open-detail-studio').disabled = false;
    setTool('select');
    render();
    const savedView = project.view;
    if (savedView && ['x', 'y', 'z'].every((k) => Number.isFinite(savedView[k])) && savedView.z > 0) {
      view = { ...savedView };
      applyView();
    } else fit(true);
    project.view = view;
    badge(project.revision === project.stored ? '已保存到本机' : '正在保存');
    if (project.revision !== project.stored) flush(project).catch(reportSaveError);
  }
  async function followAddress(hash = location.hash) {
    if (hash === '#tutorial') {
      await showTutorial();
    } else if (hash === '#screens') {
      await enterProject(originalProjectId);
      openStudio();
      navigateAddress(originalProjectId, true);
    } else if (hash.startsWith('#project/')) {
      const id = decodeURIComponent(hash.slice(9));
      await enterProject(id);
      navigateAddress(id, true);
    } else {
      await showLibrary();
      navigateAddress(null, true);
    }
  }
  $('#return-projects').onclick = () =>
    transition(async () => {
      await showLibrary();
      navigateAddress(null);
    });
  async function init() {
    restoreModelSettings();
    const desktopRequired = new URLSearchParams(location.search).get('desktop') === '1';
    const info = await fetch('/api/health').then((res) => res.json()).catch(() => null);
    if (desktopRequired && !info?.desktopStore) throw Error('本地项目文件服务未就绪，请重新打开 AU画布。');
    const legacy = window.ProjectStore.create(await openDB());
    store = info?.desktopStore ? window.ProjectStore.desktopStore(legacy) : legacy;
    originalProjectId = (await store.initialize(fresh())).id;
    await showLibrary();
    window.addEventListener('hashchange', event => {
      const requestedHash = new URL(event.newURL).hash;
      transition(() => followAddress(requestedHash));
    });
    if (location.hash) await transition(followAddress);
    return { ...store.migration, projectCount: projects.length };
  }
  window.AUDesktopReady = init();
  window.AUDesktopReady.catch((err) => {
    const notice = element('p', 'library-loading', err.message || '本机项目库读取失败');
    const retry = element('button', '', '重新打开');
    retry.onclick = () => location.reload();
    notice.append(document.createTextNode(' '), retry);
    home.replaceChildren(notice);
  });
})();
