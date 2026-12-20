(() => {
  'use strict';

  const imageKinds = new Set(['generate', 'image', 'artboard']);
  const raster = /^data:image\/(png|jpeg|webp);base64,[a-z0-9+/]+={0,2}$/i;
  const inspected = new WeakMap();
  const pendingRefresh = new WeakMap();
  const maxEdge = 32767;
  const maxPixels = 16777216;
  let nextDialog = 0;

  function el(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function button(label, click, className = '') {
    const element = el('button', 'proof-button ' + className, label);
    element.type = 'button';
    element.addEventListener('click', click);
    return element;
  }

  function currentNode(node, api) {
    return api.nodes.find((item) => item.id === node.id && item.kind === 'proof');
  }

  function pageIndex(node) {
    const value = node.data?.pageIndex;
    return value !== '' && value != null && Number.isInteger(Number(value)) ? Number(value) : Infinity;
  }

  function pages(node, api) {
    const live = currentNode(node, api);
    if (!live) return [];
    const ordered = Array.isArray(live.data?.order) ? live.data.order : [];
    const ranks = new Map(ordered.map((id, i) => [id, i]));
    const sources = new Map();
    for (const source of api.getInputs(live.id)) {
      if (imageKinds.has(source.kind)) sources.set(source.id, source);
    }
    return [...sources.values()].sort((a, b) => {
      if (ranks.has(a.id) || ranks.has(b.id))
        return (ranks.get(a.id) ?? Infinity) - (ranks.get(b.id) ?? Infinity);
      const aPage = pageIndex(a),
        bPage = pageIndex(b);
      return aPage === bPage ? 0 : aPage - bPage;
    });
  }

  function fingerprint(value) {
    let first = 2166136261,
      second = 5381;
    for (let i = 0; i < value.length; i++) {
      const ch = value.charCodeAt(i);
      first = Math.imul(first ^ ch, 16777619);
      second = Math.imul(second, 33) ^ ch;
    }
    return value.length + ':' + (first >>> 0).toString(36) + ':' + (second >>> 0).toString(36);
  }

  function sourceTitle(source) {
    return String(
      source.data?.label ||
        source.data?.pageTitle ||
        source.data?.name ||
        source.data?.title ||
        { image: '图片输入', generate: '图片生成', artboard: '画板' }[source.kind],
    );
  }

  function isLocalRaster(url) {
    if (!raster.test(url)) return false;
    const comma = url.indexOf(',');
    try {
      const header = atob(url.slice(comma + 1, comma + 25));
      if (/^data:image\/png;/i.test(url)) return header.startsWith('\x89PNG\r\n\x1a\n');
      if (/^data:image\/jpeg;/i.test(url)) return header.startsWith('\xff\xd8\xff');
      return header.startsWith('RIFF') && header.slice(8, 12) === 'WEBP';
    } catch {
      return false;
    }
  }

  function inspect(source) {
    const url = typeof source.data?.image === 'string' ? source.data.image : '';
    const revision = source.data?.imageRevision ?? '';
    const old = inspected.get(source);
    if (old && old.url === url && old.revision === revision) return old;
    const record = { url, revision, state: 'missing', token: '', width: 0, height: 0 };
    inspected.set(source, record);
    if (!url) return record;
    if (!isLocalRaster(url)) {
      record.state = 'invalid';
      return record;
    }
    record.state = 'loading';
    const img = new Image();
    img.src = url;
    record.done = img
      .decode()
      .then(() => {
        record.width = img.naturalWidth;
        record.height = img.naturalHeight;
        record.state = record.width && record.height ? 'ready' : 'invalid';
      })
      .catch(() => {
        record.state = 'invalid';
      });
    return record;
  }

  function signature(sources) {
    return JSON.stringify(
      sources.map((source) => {
        const record = inspect(source);
        if (!record.token && record.state !== 'missing' && record.state !== 'invalid') {
          record.token =
            (record.revision === '' ? '' : 'r:' + record.revision + ':') + 'h:' + fingerprint(record.url);
        }
        return [source.id, record.token];
      }),
    );
  }

  function sampleState(node, api) {
    const sources = pages(node, api).slice(0, 2);
    const records = sources.map(inspect);
    const key = signature(sources);
    const waiting = records.filter((r) => r.state === 'loading');
    if (waiting.length && pendingRefresh.get(node) !== key) {
      pendingRefresh.set(node, key);
      Promise.all(waiting.map((r) => r.done)).then(() => {
        if (pendingRefresh.get(node) !== key) return;
        pendingRefresh.delete(node);
        if (currentNode(node, api)) api.refresh();
      });
    }
    return {
      ready: records.length === 2 && records.every((r) => r.state === 'ready'),
      signature: key,
      ids: sources.map((s) => s.id),
    };
  }

  function status(record) {
    if (record.state === 'ready') return record.width + ' × ' + record.height + ' px';
    if (record.state === 'missing') return '未出图';
    return record.state === 'loading' ? '正在读取图片…' : '图片无法读取';
  }

  function outputWidth(node, records) {
    const setting = node.data?.outputWidth;
    const width = setting == null || setting === '' ? records[0].width : Number(setting);
    if (!Number.isSafeInteger(width) || width < 1 || width > maxEdge) {
      throw Error('导出宽度须为 1 至 ' + maxEdge + ' 之间的整数像素。');
    }
    return width;
  }

  function changed(node, api, before, limit) {
    const live = currentNode(node, api);
    return !live || signature(pages(live, api).slice(0, limit)) !== before;
  }

  function requireImages(records, sample) {
    if (sample && records.length < 2) throw Error('需要连接两屏实际图片才能审阅或导出首两屏。');
    if (!records.length) throw Error('请先连接各屏的图片生成、图片输入或画板节点。');
    const i = records.findIndex((r) => r.state !== 'ready');
    if (i >= 0) throw Error('第 ' + (i + 1) + ' 屏' + status(records[i]) + '，请先补齐实际图片。');
  }

  function download(url, filename) {
    const link = el('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
  }

  function saveFile(blob, filename) {
    const url = URL.createObjectURL(blob);
    download(url, filename);
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  async function exportPng(node, api, sample) {
    const live = currentNode(node, api);
    if (!live) throw Error('分屏节点已经移除。');
    const limit = sample ? 2 : undefined;
    const sources = pages(live, api).slice(0, limit);
    const records = sources.map(inspect);
    const start = signature(sources);
    await Promise.all(records.map((r) => r.done));
    requireImages(records, sample);
    const width = outputWidth(live, records);
    const heights = records.map((r) => Math.max(1, Math.round((width * r.height) / r.width)));
    const height = heights.reduce((a, b) => a + b, 0);
    if (height > maxEdge || width * height > maxPixels) {
      const ratio = Math.min(maxEdge / height, Math.sqrt(maxPixels / (width * height)));
      const suggested = Math.floor(width * ratio * 0.98);
      throw Error(
        '当前长图为 ' +
          width +
          ' × ' +
          height +
          ' px，超出浏览器的安全导出范围。' +
          (suggested ? '请将导出宽度降至 ' + suggested + ' px 或更低。' : '请拆分为多段导出。'),
      );
    }
    const canvas = el('canvas');
    canvas.width = width;
    canvas.height = height;
    try {
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw Error('浏览器未能分配长图画布，请降低导出宽度。');
      ctx.fillStyle = '#000';
      ctx.fillRect(width - 1, height - 1, 1, 1);
      if (ctx.getImageData(width - 1, height - 1, 1, 1).data[3] !== 255) {
        throw Error('浏览器未能完整创建长图，请降低导出宽度。');
      }
      ctx.clearRect(width - 1, height - 1, 1, 1);
      ctx.imageSmoothingQuality = 'high';
      let top = 0;
      for (let i = 0; i < records.length; i++) {
        const img = new Image();
        img.src = records[i].url;
        await img.decode();
        ctx.drawImage(img, 0, top, width, heights[i]);
        top += heights[i];
      }
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob?.size) throw Error('浏览器未能编码长图，请降低宽度再导出。');
      if (changed(node, api, start, limit)) throw Error('分屏内容或顺序已变化，请重新导出。');
      saveFile(blob, (sample ? '详情页-首两屏-' : '详情页-全页-') + width + 'px.png');
    } finally {
      canvas.width = canvas.height = 1;
    }
  }

  function preview(node, api, sample, onApprove) {
    const sources = pages(node, api).slice(0, sample ? 2 : undefined);
    if (!sources.length) {
      api.notify('请先连接各屏图片。');
      return;
    }
    const records = sources.map(inspect);
    const start = signature(sources);
    const dialog = el('dialog', 'proof-dialog');
    const header = el('header', 'proof-dialog-head');
    const title = el('h2', '', sample ? '首两屏审稿' : '整页拼接预览');
    title.id = 'proof-dialog-' + ++nextDialog;
    dialog.setAttribute('aria-labelledby', title.id);
    const close = button('关闭', () => dialog.close());
    header.append(title, close);
    const scroll = el('div', 'proof-scroll');
    const strip = el('div', 'proof-strip');
    scroll.append(strip);
    const footer = el('footer', 'proof-dialog-foot');
    const info = el('span', 'proof-preview-info');
    info.setAttribute('role', 'status');
    const zoom = button('查看输出像素', () => {
      const expanded = strip.classList.toggle('proof-pixel-view');
      zoom.textContent = expanded ? '适应窗口' : '查看输出像素';
      zoom.setAttribute('aria-pressed', String(expanded));
    });
    zoom.setAttribute('aria-pressed', 'false');
    zoom.disabled = true;
    footer.append(info, zoom);
    let approve = null;
    if (sample && typeof onApprove === 'function') {
      approve = button(
        '通过首两屏',
        () => {
          const now = sampleState(node, api);
          if (!now.ready || now.signature !== start) {
            approve.disabled = true;
            info.textContent = '图片或顺序已变化，请关闭并重新审阅。';
            return;
          }
          dialog.close();
          onApprove(now);
        },
        'proof-primary',
      );
      approve.disabled = true;
      footer.append(approve);
    }
    dialog.append(header, scroll, footer);
    document.body.append(dialog);
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    dialog.showModal();
    info.textContent = '正在读取分屏…';
    const paint = async () => {
      await Promise.all(records.map((r) => r.done));
      if (!dialog.open) return;
      let readyCount = 0;
      const rendered = [];
      for (let i = 0; i < sources.length; i++) {
        const record = records[i];
        if (record.state === 'ready') {
          const image = el('img');
          image.alt = '第 ' + (i + 1) + ' 屏 · ' + sourceTitle(sources[i]);
          image.src = record.url;
          rendered.push(image.decode());
          strip.append(image);
          readyCount++;
        } else {
          strip.append(el('div', 'proof-missing', '第 ' + (i + 1) + ' 屏 · ' + status(record)));
        }
      }
      if (sample && records.length === 1) strip.append(el('div', 'proof-missing', '第 2 屏 · 尚未连接'));
      await Promise.all(rendered);
      if (!dialog.open) return;
      const firstReady = records.find((r) => r.state === 'ready');
      if (firstReady) {
        const w = outputWidth(node, records[0].state === 'ready' ? records : [firstReady]);
        strip.style.setProperty('--proof-pixels', w + 'px');
        zoom.disabled = false;
      }
      info.textContent = readyCount + ' / ' + (sample ? 2 : records.length) + ' 屏已出图';
      if (approve && readyCount === 2 && !changed(node, api, start, 2)) approve.disabled = false;
    };
    paint().catch((error) => {
      info.textContent = error.message || '图片加载失败，请关闭后重试。';
    });
    return dialog;
  }

  function render(node, api) {
    const root = el('div', 'proof-card');
    const sources = pages(node, api);
    const approved = node.data?.approvedSampleSignature;
    if (typeof approved === 'string' && approved) {
      const result = sampleState(node, api);
      const current = result.ready && result.signature === approved;
      const pending =
        result.signature === approved && sources.slice(0, 2).some((s) => inspect(s).state === 'loading');
      const review = el(
        'p',
        'proof-review',
        current ? '首两屏已通过' : pending ? '正在核对首两屏…' : '首两屏已变化，需重审',
      );
      review.dataset.status = current ? 'approved' : pending ? 'loading' : 'changed';
      review.setAttribute('role', 'status');
      root.append(review);
    }
    const extend =
      node.data?.detailSkillId && typeof api.extendProof === 'function'
        ? button('补充分屏', () => api.extendProof(node))
        : null;
    if (!sources.length) {
      root.append(el('p', 'proof-empty', '连接图片生成、图片输入或画板节点，按详情页顺序审稿。'));
      if (extend) root.append(extend);
      return root;
    }
    const list = el('ol', 'proof-pages');
    sources.forEach((source, i) => {
      const record = inspect(source);
      const row = el('li', 'proof-row');
      const thumbnail = el('span', 'proof-thumbnail');
      const body = el('div', 'proof-row-text');
      const label = String(i + 1).padStart(2, '0') + ' · ' + sourceTitle(source);
      const title = button(label, () => api.locateNode(source.id), 'proof-page-link');
      title.title = '定位到' + sourceTitle(source);
      title.ariaLabel = title.title;
      const meta = el('span');
      const original = button(
        '原图',
        async () => {
          const liveSource = pages(node, api).find((s) => s.id === source.id);
          if (!liveSource) {
            api.notify('该屏的连线已变化。');
            return;
          }
          const file = inspect(liveSource);
          await file.done;
          if (file.state !== 'ready') {
            api.notify('这屏尚无可下载的实际图片。');
            return;
          }
          const extension = file.url.slice(11, file.url.indexOf(';')).toLowerCase().replace('jpeg', 'jpg');
          download(file.url, '详情页-' + String(i + 1).padStart(2, '0') + '-原图.' + extension);
        },
        'proof-original',
      );
      original.title = original.ariaLabel = '下载第 ' + (i + 1) + ' 屏原图';
      function drawRow() {
        meta.textContent = status(record);
        row.dataset.state = record.state;
        original.disabled = record.state !== 'ready';
        if (record.state === 'ready') {
          const image = el('img');
          image.alt = '';
          image.src = record.url;
          thumbnail.replaceChildren(image);
        } else thumbnail.textContent = '—';
      }
      drawRow();
      record.done?.then(() => {
        if (row.isConnected) drawRow();
      });
      body.append(title, meta);
      const controls = el('div', 'proof-reorder');
      for (const direction of [-1, 1]) {
        const name = direction === -1 ? '上移' : '下移';
        const move = button(direction === -1 ? '↑' : '↓', () => {
          const ordered = pages(node, api).map((s) => s.id);
          const from = ordered.indexOf(source.id);
          const to = from + direction;
          if (from < 0 || to < 0 || to >= ordered.length) return;
          [ordered[from], ordered[to]] = [ordered[to], ordered[from]];
          api.update(node.id, { order: ordered });
          api.refresh();
        });
        move.title = move.ariaLabel = name + '第 ' + (i + 1) + ' 屏';
        move.disabled = i + direction < 0 || i + direction >= sources.length;
        controls.append(move);
      }
      row.append(thumbnail, body, original, controls);
      list.append(row);
    });
    const browse = el('div', 'proof-actions');
    browse.append(
      button('看首两屏', () =>
        typeof api.reviewProof === 'function' ? api.reviewProof(node) : preview(node, api, true),
      ),
      button('看整页', () => preview(node, api, false)),
    );
    if (extend) browse.append(extend);
    const setting = el('label', 'proof-width', '导出宽度');
    const input = el('input');
    input.type = 'number';
    input.min = '1';
    input.max = String(maxEdge);
    input.step = '1';
    input.value = node.data?.outputWidth ?? '';
    input.placeholder = '首图原宽';
    input.addEventListener('change', () => {
      if (!input.validity.valid) {
        input.reportValidity();
        return;
      }
      api.update(node.id, { outputWidth: input.value === '' ? null : Number(input.value) });
    });
    setting.append(input, el('span', '', 'px'));
    const exports = el('div', 'proof-actions');
    for (const sample of [true, false]) {
      const save = button(
        sample ? '首两屏 PNG' : '全页长图 PNG',
        async () => {
          if (!input.reportValidity()) return;
          save.disabled = true;
          try {
            await exportPng(node, api, sample);
          } catch (error) {
            api.notify(error.message || '图片导出失败，请降低宽度并重试。');
          } finally {
            save.disabled = false;
          }
        },
        !sample ? 'proof-primary' : '',
      );
      exports.append(save);
    }
    root.append(list, browse, setting, exports);
    return root;
  }

  window.ProofNode = {
    render,
    sampleState,
    openSample: (node, api, onApprove) => preview(node, api, true, onApprove),
  };
})();
