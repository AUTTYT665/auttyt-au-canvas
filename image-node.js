(() => {
  'use strict';

  const busy = new WeakMap();
  const fingerprints = new WeakMap();
  const maxFileBytes = 16 * 1024 * 1024;
  const sizes = [
    ['auto', '自动尺寸'],
    ['1024x1536', '竖版 · 1024 × 1536'],
    ['1024x1024', '方形 · 1024 × 1024'],
    ['1536x1024', '横版 · 1536 × 1024'],
  ];
  const extensions = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
  const text = (value) => (typeof value === 'string' ? value : '');

  function element(tag, className, value) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (value !== undefined) el.textContent = value;
    return el;
  }

  function button(label, fn, primary = false) {
    const el = element('button', primary ? 'df-btn df-primary' : 'df-btn', label);
    el.type = 'button';
    el.addEventListener('click', fn);
    return el;
  }

  function sniff(bytes) {
    if (bytes.startsWith('\x89PNG\r\n\x1a\n')) return 'image/png';
    if (bytes.startsWith('\xff\xd8\xff')) return 'image/jpeg';
    if (bytes.startsWith('RIFF') && bytes.slice(8, 12) === 'WEBP') return 'image/webp';
    return '';
  }

  function mimeOf(url) {
    if (typeof url !== 'string') return '';
    const header = /^data:(image\/(?:png|jpeg|webp));base64,/i.exec(url.slice(0, 40));
    if (!header) return '';
    try {
      const mime = sniff(atob(url.slice(header[0].length, header[0].length + 20)));
      return mime === header[1].toLowerCase() ? mime : '';
    } catch {
      return '';
    }
  }

  function sizeOf(data) {
    if (sizes.some(([value]) => value === data.size)) return data.size;
    const legacyRatios = { '1:1': '1024x1024', '3:4': '1024x1536', '9:16': '1024x1536', '16:9': '1536x1024' };
    return Object.hasOwn(legacyRatios, text(data.ratio)) ? legacyRatios[data.ratio] : 'auto';
  }

  function titleOf(node) {
    if (text(node.data.label).trim()) return node.data.label.trim();
    return Number.isInteger(node.data.pageIndex) && node.data.pageIndex > 0
      ? '第 ' + node.data.pageIndex + ' 屏'
      : '分屏图';
  }

  function attached(node, api) {
    return api
      .getInputs(node.id)
      .filter((n) => ['image', 'artboard', 'generate'].includes(n.kind) && mimeOf(n.data?.image));
  }

  function upstreamTexts(node, api) {
    return api
      .getInputs(node.id)
      .filter((n) => ['brief', 'skill', 'result', 'legacyText'].includes(n.kind))
      .map((n) => ({ node: n, value: window.DetailFlow.outputText(n, api) }))
      .filter((item) => item.value);
  }

  function fingerprint(node) {
    const revision = text(node.data.imageRevision);
    if (revision) return revision;
    const url = node.data.image;
    const previous = fingerprints.get(node);
    if (previous?.url === url) return previous.hash;
    let hash = 2166136261;
    for (let i = 0; i < url.length; i++) hash = Math.imul(hash ^ url.charCodeAt(i), 16777619);
    const value = url.length + '-' + (hash >>> 0).toString(16);
    fingerprints.set(node, { url, hash: value });
    return value;
  }

  function capture(node, api) {
    const refs = attached(node, api);
    return {
      prompt: text(node.data.prompt).trim(),
      size: sizeOf(node.data),
      refs: refs.map((n) => ({ id: n.id, revision: fingerprint(n) })),
    };
  }

  function matches(node, api) {
    const last = node.data.imageRun;
    if (!last || !Array.isArray(last.refs)) return false;
    const now = capture(node, api);
    return (
      now.prompt === last.prompt &&
      now.size === last.size &&
      last.refs.length === now.refs.length &&
      last.refs.every((ref, i) => ref?.id === now.refs[i].id && ref.revision === now.refs[i].revision)
    );
  }

  function pngName(label, mime) {
    return (label.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 100) || '分屏图') + '.' + extensions[mime];
  }

  async function inspect(url) {
    const mime = mimeOf(url);
    if (!mime) throw new Error('未收到有效的 PNG、JPEG 或 WebP 图片。');
    const img = new Image();
    img.src = url;
    try {
      await img.decode();
    } catch {
      throw new Error('图片数据无法解码，请检查文件或模型响应。');
    }
    if (!img.naturalWidth || !img.naturalHeight) throw new Error('无法读取图片尺寸。');
    return { mime, width: img.naturalWidth, height: img.naturalHeight };
  }

  async function readOriginal(file) {
    if (!file.size || file.size > maxFileBytes)
      throw new Error('请选择 16 MiB 以内的 PNG、JPEG 或 WebP 原图。');
    const first = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    const mime = sniff(String.fromCharCode(...first));
    if (!mime) throw new Error('仅支持 PNG、JPEG 和 WebP 原图。');
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('原图读取失败。'));
      reader.readAsDataURL(file.slice(0, file.size, mime));
    });
  }

  function downloadImage(node, api) {
    const url = node.data.image;
    const mime = mimeOf(url);
    if (!mime) {
      api.notify('图片数据无法读取。');
      return;
    }
    try {
      const raw = atob(url.slice(url.indexOf(',') + 1));
      const bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
      const blobURL = URL.createObjectURL(new Blob([bytes], { type: mime }));
      const link = element('a');
      link.href = blobURL;
      link.download = (text(node.data.name) || pngName(titleOf(node), mime)).replace(
        /[<>:"/\\|?*\x00-\x1f]/g,
        '_',
      );
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(blobURL), 2000);
    } catch {
      api.notify('图片数据不完整，无法下载。');
    }
  }

  function createOutput(node, api, file) {
    return api.track(() => produceImage(node, api, file));
  }
  async function produceImage(node, api, file) {
    if (busy.has(node) || !api.nodes.includes(node)) return;
    if (!file && !api.imageModelReady) {
      api.openSettings('image');
      return;
    }
    const snapshot = file ? null : capture(node, api);
    if (snapshot && !snapshot.prompt) {
      api.notify('请先填写本屏提示词，或采用上游文本。');
      return;
    }
    const refs = file ? [] : attached(node, api).map((n) => n.data.image);
    const label = titleOf(node);
    busy.set(node, file ? 'imported' : 'generated');
    try {
      api.refresh();
      const url = file
        ? await readOriginal(file)
        : await api.generateImage({ prompt: snapshot.prompt, images: refs, size: snapshot.size });
      const { mime, width, height } = await inspect(url);
      if (!api.nodes.includes(node)) return;
      api.update(node.id, {
        image: url,
        width,
        height,
        name: file ? file.name : pngName(label, mime),
        source: file ? 'imported' : 'generated',
        imageRevision: crypto.randomUUID(),
        imageRun: snapshot,
      });
      api.notify(file ? '已导入分屏原图' : '已收到生成图片');
    } catch (error) {
      if (api.nodes.includes(node)) api.notify(error.message || '图片操作失败，请重试。');
    } finally {
      busy.delete(node);
      if (api.nodes.includes(node)) api.refresh();
    }
  }

  function render(node, api) {
    const root = element('div', 'df-node im-node');
    const title = element('input', 'im-name');
    title.type = 'text';
    title.setAttribute('aria-label', '分屏名称');
    title.placeholder = titleOf(node);
    title.value = text(node.data.label);
    title.addEventListener('input', () => api.update(node.id, { label: title.value }));
    const size = element('select', 'im-size');
    size.setAttribute('aria-label', '图片生成尺寸');
    for (const [value, name] of sizes) size.add(new Option(name, value));
    size.value = sizeOf(node.data);

    const prompt = element('textarea', 'im-prompt');
    prompt.rows = 3;
    prompt.setAttribute('aria-label', '本屏图片提示词');
    prompt.placeholder = '填写这一屏的构图、商品细节和画面文案…';
    prompt.value = text(node.data.prompt);

    const status = element('span');
    function showStatus() {
      if (node.data.source === 'generated')
        status.textContent = matches(node, api) ? '模型生成' : '上次生成 · 参数已变更';
      else status.textContent = node.data.source === 'imported' ? '本地原图' : '已保存图片';
    }
    prompt.addEventListener('input', () => {
      api.update(node.id, { prompt: prompt.value });
      showStatus();
    });
    size.addEventListener('change', () => {
      api.update(node.id, { size: size.value });
      showStatus();
    });
    const top = element('div', 'im-row');
    top.append(title, size);
    root.append(top, prompt);

    const inputInfo = element('div', 'im-inputs');
    const images = attached(node, api);
    const use = button('使用上游文本', () => {
      const texts = upstreamTexts(node, api);
      if (!texts.length) {
        api.notify('请连接有内容的文本或已返回真实回复的文本生成节点。');
        return;
      }
      prompt.value = texts.map((item) => item.value).join('\n\n');
      api.update(node.id, { prompt: prompt.value });
      showStatus();
      prompt.focus();
    });
    const refs = element('span', '', images.length ? images.length + ' 张参考图' : '无参考图 · 文生图');
    refs.title = images.map((n) => text(n.data.name) || titleOf(n)).join('\n');
    inputInfo.append(use, refs);
    root.append(inputInfo);

    if (mimeOf(node.data.image)) {
      const picture = element('img', 'im-preview');
      picture.alt = titleOf(node);
      picture.draggable = false;
      picture.src = node.data.image;
      const meta = element('div', 'im-image-info');
      const { width, height } = node.data;
      const dimensions = Number.isFinite(width) && Number.isFinite(height) ? width + ' × ' + height : '';
      meta.append(
        status,
        element('span', '', dimensions),
        button('下载原图', () => downloadImage(node, api)),
      );
      showStatus();
      root.append(picture, meta);
    }
    const picker = element('input');
    picker.type = 'file';
    picker.hidden = true;
    picker.accept = 'image/png,image/jpeg,image/webp';
    picker.addEventListener('change', () => {
      if (picker.files[0]) void createOutput(node, api, picker.files[0]);
    });

    const actions = element('div', 'im-actions');
    const phase = busy.get(node);
    const generate = button(
      phase === 'generated' ? '生成中…' : '生成图片',
      () => createOutput(node, api),
      true,
    );
    const upload = button(phase === 'imported' ? '导入中…' : '导入分屏原图', () => picker.click());
    upload.title = '保留文件原始像素和数据，最大 16 MiB';
    generate.title = api.imageModelReady ? '提交当前提示词与直接相连的参考图片' : '打开图片模型设置';
    generate.disabled = upload.disabled = Boolean(phase);
    actions.append(generate, upload);
    root.append(picker, actions);
    return root;
  }

  window.ImageNode = { render };
})();
