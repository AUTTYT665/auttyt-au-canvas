(() => {
  'use strict';

  const ui = new WeakMap();
  const text = (value) => (typeof value === 'string' ? value : '');
  const mimeExt = { png: 'png', jpeg: 'jpg', webp: 'webp' };
  const supported = /^data:image\/(png|jpeg|webp);base64,/i;

  function el(tag, cls, value) {
    const item = document.createElement(tag);
    if (cls) item.className = cls;
    if (value !== undefined) item.textContent = value;
    return item;
  }
  function button(label, handler, cls = '') {
    const item = el('button', cls, label);
    item.type = 'button';
    item.addEventListener('click', handler);
    return item;
  }
  function mime(url) {
    if (typeof url !== 'string') return '';
    return supported.exec(url.slice(0, 40))?.[1].toLowerCase() || '';
  }
  function resolve(node, ref) {
    if (!ref) return '';
    return window.ProjectConvert?.media(node, ref) || '';
  }
  function dimensions(width, height) {
    return Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0
      ? Math.round(width) + ' × ' + Math.round(height)
      : '';
  }

  function save(url, name) {
    const type = mime(url);
    if (!type) throw Error('未找到可下载的本地图片。');
    const start = url.indexOf(',') + 1;
    const parts = [];
    // Decode in chunks to keep temporary binary strings small for large PNGs.
    for (let i = start; i < url.length; i += 131072) {
      const raw = atob(url.slice(i, i + 131072));
      const bytes = new Uint8Array(raw.length);
      for (let j = 0; j < raw.length; j++) bytes[j] = raw.charCodeAt(j);
      parts.push(bytes);
    }
    const blob = URL.createObjectURL(new Blob(parts, { type: 'image/' + type }));
    const link = el('a');
    link.href = blob;
    const base = (name || '原图').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/\.(png|webp|jpe?g)$/i, '');
    link.download = (base.slice(0, 160) || '原图') + '.' + mimeExt[type];
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(blob), 2000);
  }

  function download(url, name, api) {
    try {
      save(url, name);
    } catch (error) {
      api.notify(error.message || '原图下载失败。');
    }
  }

  function filesFor(node) {
    const data = node.data;
    const gallery = Array.isArray(data.gallery)
      ? data.gallery.filter((item) => item && typeof item === 'object')
      : [];
    const idx = Number.isInteger(data.galleryIndex) && gallery[data.galleryIndex] ? data.galleryIndex : 0;
    const original = data.legacy?.data || data.legacy || {};
    const modified = Boolean(data.legacyAssets?.image && data.legacyAssets.image !== data.image);
    const title = text(data.name) || text(data.label) || '原图';
    const oldTitle = text(original.imageName) || title;
    const list = gallery.map((item, i) => ({
      name: gallery.length === 1 ? oldTitle : oldTitle.replace(/\.[^.]+$/, '') + ' · 结果 ' + (i + 1),
      url: resolve(node, item.ref) || (!modified && i === idx ? data.image : ''),
      thumb: resolve(node, item.thumbnailRef) || (i === idx ? resolve(node, data.thumbnailRef) : ''),
      width: item.width || (i === idx ? (modified ? original.imageWidth : data.width) : 0),
      height: item.height || (i === idx ? (modified ? original.imageHeight : data.height) : 0),
    }));
    if (!list.length) {
      const url = modified ? resolve(node, 'image') : data.image;
      if (mime(url) || data.thumbnailRef)
        list.push({
          name: oldTitle,
          url,
          thumb: resolve(node, data.thumbnailRef),
          width: modified ? original.imageWidth : data.width,
          height: modified ? original.imageHeight : data.height,
        });
    }
    if (modified && mime(data.image)) {
      list.unshift({ name: title, url: data.image, thumb: '', width: data.width, height: data.height });
    }
    return { list, initial: modified ? 0 : idx };
  }

  function openOriginal(files, start, api) {
    const dialog = el('dialog', 'iv-dialog');
    const heading = el('h2');
    const meta = el('span', 'iv-meta');
    const head = el('header', 'iv-dialog-head');
    const close = button('关闭', () => dialog.close(), 'df-btn');
    head.append(heading, close);
    const viewport = el('div', 'iv-viewport');
    const image = el('img', 'iv-full-image');
    image.draggable = false;
    const foot = el('footer', 'iv-dialog-foot');
    const nativeSize = button(
      '原始像素',
      () => {
        const active = viewport.classList.toggle('iv-pixels');
        nativeSize.textContent = active ? '适应窗口' : '原始像素';
        nativeSize.setAttribute('aria-pressed', String(active));
      },
      'df-btn',
    );
    nativeSize.setAttribute('aria-pressed', 'false');
    let at = start;
    const entry = () => files[at];
    const get = button('下载原图', () => download(entry().url, entry().name, api), 'df-btn');
    const previous = button(
      '上一张',
      () => {
        at--;
        paint();
      },
      'df-btn',
    );
    const next = button(
      '下一张',
      () => {
        at++;
        paint();
      },
      'df-btn',
    );
    if (files.length > 1) foot.append(previous, next);
    foot.append(meta, nativeSize, get);
    function paint() {
      const file = entry();
      heading.textContent = file.name;
      dialog.setAttribute('aria-label', '查看原图 · ' + file.name);
      previous.disabled = at < 1;
      next.disabled = at >= files.length - 1;
      get.disabled = nativeSize.disabled = !mime(file.url);
      meta.textContent =
        (files.length > 1 ? at + 1 + ' / ' + files.length + '　' : '') +
        (dimensions(file.width, file.height) || '');
      if (mime(file.url)) {
        image.alt = file.name;
        image.onload = () => {
          meta.textContent =
            (files.length > 1 ? at + 1 + ' / ' + files.length + '　' : '') +
            dimensions(image.naturalWidth, image.naturalHeight);
        };
        image.onerror = () => {
          meta.textContent = '原图无法解码';
        };
        image.src = file.url;
        viewport.replaceChildren(image);
      } else {
        image.removeAttribute('src');
        viewport.replaceChildren(el('p', 'iv-empty', '原包中没有可显示的原图。'));
      }
    }
    dialog.append(head, viewport, foot);
    document.body.append(dialog);
    dialog.addEventListener(
      'close',
      () => {
        image.removeAttribute('src');
        dialog.remove();
      },
      { once: true },
    );
    paint();
    dialog.showModal();
  }

  function mediaView(node, api, standardRender) {
    const root = el('div', 'iv-media');
    if (Number.isFinite(node.h))
      root.style.setProperty('--iv-cover', Math.max(115, Math.min(720, node.h - 130)) + 'px');
    if (!ui.has(node)) ui.set(node, { advanced: false, lastImage: node.data.image });
    const state = ui.get(node);
    if (state.lastImage !== node.data.image) {
      state.index = 0;
      state.lastImage = node.data.image;
    }
    const { list, initial } = filesFor(node);
    let index = Number.isInteger(state.index) && list[state.index] ? state.index : initial;
    if (!list[index]) index = 0;
    const preview = button('', () => openOriginal(list, index, api), 'iv-thumb');
    const picture = el('img');
    picture.draggable = false;
    picture.decoding = 'async';
    const controls = el('div', 'iv-inline');
    const meta = el('span', 'iv-meta');
    if (list.length > 1) {
      const choose = el('select', 'iv-gallery-select');
      choose.setAttribute('aria-label', '查看节点图片');
      list.forEach((file, i) => choose.add(new Option('图片 ' + (i + 1) + ' / ' + list.length, String(i))));
      choose.value = String(index);
      choose.addEventListener('change', () => {
        index = Number(choose.value);
        state.index = index;
        paint();
      });
      controls.append(choose);
    }
    controls.append(meta);
    function paint() {
      const selected = list[index];
      const image = mime(selected?.thumb) ? selected.thumb : mime(selected?.url) ? selected.url : '';
      preview.disabled = !mime(selected?.url);
      preview.title = preview.disabled ? '缺少本地原图' : '查看原图';
      preview.setAttribute('aria-label', '查看原图 · ' + (selected?.name || '图片'));
      if (image) {
        picture.src = image;
        picture.alt = selected.name;
        preview.replaceChildren(picture);
      } else {
        picture.removeAttribute('src');
        preview.replaceChildren(
          el('span', 'iv-empty', text(node.data.mediaMissing) || '原包没有可预览的本地图片'),
        );
      }
      meta.textContent = (selected && dimensions(selected.width, selected.height)) || '';
      meta.title = selected?.name || '';
    }
    paint();
    const fold = el('details', 'iv-edit');
    const label = el('summary', '', node.kind === 'generate' ? '编辑提示词与生成设置' : '编辑节点');
    const body = el('div', 'iv-standard');
    fold.append(label, body);
    const mount = () => {
      if (!body.childNodes.length) body.append(standardRender(node, api));
    };
    if (state.advanced) {
      fold.open = true;
      mount();
    }
    fold.addEventListener('toggle', () => {
      state.advanced = fold.open;
      if (fold.open) mount();
      else body.replaceChildren();
    });
    root.append(preview, controls, fold);
    return root;
  }

  function legacyText(node, api) {
    const root = el('div', 'iv-text');
    const fields = [
      ['prompt', '原提示词', 3],
      ['text', '文本内容', 6],
    ];
    for (const [key, title, rows] of fields) {
      const label = el('label');
      label.append(el('span', 'iv-field-label', title));
      const input = el('textarea', 'iv-input');
      input.rows = rows;
      input.value = text(node.data[key]);
      input.setAttribute('aria-label', title);
      input.addEventListener('input', () => api.update(node.id, { [key]: input.value }));
      label.append(input);
      root.append(label);
    }
    return root;
  }

  function fieldListing(value) {
    return (
      JSON.stringify(
        value,
        (key, item) => {
          if (
            /^(?:api[_-]?key|authorization|password|access[_-]?token|refresh[_-]?token|client[_-]?secret)$/i.test(
              key,
            )
          )
            return '[已隐藏]';
          if (item && typeof item === 'object' && typeof item.$importMedia === 'string')
            return '包内素材 · ' + item.$importMedia;
          if (typeof item !== 'string') return item;
          if (/^data:/i.test(item) || (item.length > 160 && /^[A-Za-z0-9+/=_-]+$/.test(item)))
            return '[二进制数据]';
          return item.replace(/data:[^,\s"<>]{1,120};base64,[A-Za-z0-9+/=_-]+/gi, '[内嵌素材]');
        },
        2,
      ) || ''
    );
  }

  function extraImages(node) {
    const refs = new Set();
    function walk(v) {
      if (v && typeof v === 'object') {
        if (typeof v.$importMedia === 'string') refs.add(v.$importMedia);
        else Object.values(v).forEach(walk);
      }
    }
    walk(node.data.legacy);
    const list = [];
    for (const ref of refs) {
      const url = resolve(node, ref);
      if (mime(url)) list.push({ name: '附带图片 ' + (list.length + 1), url, thumb: '' });
    }
    return list;
  }

  function unknownView(node, api) {
    const root = el('div', 'iv-unknown');
    root.append(el('p', 'iv-type', text(node.data.originalType) || '原项目节点'));
    const fields = el('details', 'iv-edit');
    const summary = el('summary', '', '查看原字段');
    const pre = el('pre', 'iv-fields');
    fields.addEventListener('toggle', () => {
      if (fields.open) pre.textContent = fieldListing(node.data.legacy ?? {});
      else pre.textContent = '';
    });
    fields.append(summary, pre);
    root.append(fields);
    const files = extraImages(node);
    if (files.length)
      root.append(
        button('查看附带图片（' + files.length + '）', () => openOriginal(files, 0, api), 'df-btn'),
      );
    return root;
  }

  function render(node, api, standardRender) {
    if (node.kind === 'legacyText') return legacyText(node, api);
    if (node.kind === 'legacyUnknown') return unknownView(node, api);
    if (
      node.data?.originalType &&
      (node.kind === 'image' ||
        node.kind === 'generate' ||
        (node.kind === 'artboard' && mime(node.data.image)))
    ) {
      return mediaView(node, api, standardRender);
    }
    return standardRender(node, api);
  }

  window.ImportView = { render };
})();
