(() => {
  'use strict';

  const both = ['in', 'out'];
  const types = {
    brief: ['文本', 280, 'M4 5h16M12 5v14m-4 0h8'],
    legacyText: ['文本生成', 280, 'M4 6h12M4 11h10M4 16h6m8-4 1.2 3.8L23 17l-3.8 1.2L18 22l-1.2-3.8L13 17l3.8-1.2z'],
    legacyUnknown: ['原版节点', 280, 'M4 4h16v16H4z M8 9h8 M8 13h6'],
    skill: ['文本生成', 326, 'm12 3 2 5 5 2-5 2-2 6-2-6-5-2 5-2z'],
    image: ['图片输入', 280, 'M3 4h18v16H3z m1 13 5-6 4 4 3-3 4 4 M15 8h.01'],
    result: ['详情输出', 290, 'M6 3h8l4 4v14H6z M14 3v5h4 M9 12h6m-6 4h6'],
    proof: ['分屏审稿', 320, 'M4 3h16v18H4z M4 11h16 M8 7h5 M8 15h8 M8 18h5'],
    note: ['便签', 240, 'M4 4h16v12l-4 4H4z M15 20v-5h5 M7 8h9m-9 4h6', []],
    generate: ['图片生成', 280, 'M3 6v14h17V9 M4 16l5-5 6 6 M17 2l1 3 3 1-3 1-1 3-1-3-3-1 3-1z'],
    runningHub: [
      'RunningHub',
      286,
      'M8 6h8M6 8v8m12-8v8M8 18h8 M3 3h5v5H3z M16 3h5v5h-5z M3 16h5v5H3z M16 16h5v5h-5z',
    ],
    batch: ['批量换衣', 284, 'M8 3l4 2 4-2 5 4-3 4-2-1v10H8V10l-2 1-3-4z'],
    compare: ['图像对比', 284, 'M3 5h18v14H3z M12 2v20 M6 12h3m6 0h3'],
    artboard: ['画板', 286, 'M5 2v17h17 M2 5h17v17 M8 8h8v8H8z'],
    videoAsset: ['视频', 278, 'M3 6h13v12H3z M16 10l5-3v10l-5-3z'],
    audioAsset: ['音频', 270, 'M3 10v4m4-7v10m5-14v18m5-14v10m4-7v4'],
    video: ['视频生成', 280, 'M3 7h18v13H3z M3 11h18M7 7l3 4m2-4 3 4m1-4 3 4'],
    audio: ['音频生成', 280, 'M5 9v6m4-10v14m4-12v10m4-8v6 M20 3v4m-2-2h4'],
    group: ['分组', 340, 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5', []],
  };
  const definitions = Object.fromEntries(
    Object.entries(types).map(([kind, [name, width, iconPath, sides]]) => [
      kind,
      { name, width, iconPath, sides: sides || both },
    ]),
  );
  const text = (value) => (typeof value === 'string' ? value : '');
  const imageURL = (value) =>
    typeof value === 'string' && /^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/]+={0,2}$/i.test(value);
  const uploadImage = (file) => window.DetailFlow.uploadImage(file);

  function element(tag, className, content) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (content !== undefined) el.textContent = content;
    return el;
  }
  function button(name, fn) {
    const el = element('button', 'df-btn', name);
    el.type = 'button';
    el.addEventListener('click', fn);
    return el;
  }
  function area(node, api, key, label, placeholder) {
    const el = element('textarea', 'ct-text');
    el.rows = 3;
    el.setAttribute('aria-label', label);
    el.placeholder = placeholder;
    el.value = text(node.data[key]);
    el.addEventListener('input', () => api.update(node.id, { [key]: el.value }));
    return el;
  }
  function setting(label, control) {
    const el = element('label', 'ct-setting');
    el.append(element('span', '', label), control);
    return el;
  }
  function input(node, api, key, label, placeholder) {
    const el = element('input', 'ct-input');
    el.type = 'text';
    el.setAttribute('aria-label', label);
    el.value = text(node.data[key]);
    el.placeholder = placeholder;
    el.addEventListener('input', () => api.update(node.id, { [key]: el.value }));
    return el;
  }
  function select(label, values, current, change) {
    const el = element('select', 'ct-select');
    el.setAttribute('aria-label', label);
    for (const [key, name] of values) el.add(new Option(name, key));
    if (values.some(([key]) => key === current)) el.value = current;
    el.addEventListener('change', () => change(el.value));
    return el;
  }
  function thumb(src, alt) {
    const el = element('img');
    el.src = src;
    el.alt = alt;
    el.draggable = false;
    return el;
  }
  function pictures(node, api) {
    return api.getInputs(node.id).filter((n) => imageURL(n.data?.image));
  }
  function inputTexts(node, api) {
    return api
      .getInputs(node.id)
      .map((n) => window.DetailFlow.outputText(n, api))
      .filter(Boolean);
  }
  const caption = (value) => element('p', 'ct-caption', value);
  const stack = () => element('div', 'df-node ct-stack');
  const nameOf = (n) => text(n.data?.name) || text(n.data?.label) || definitions[n.kind]?.name || '素材';

  function noteCard(node, api) {
    const root = stack();
    const content = area(node, api, 'text', '便签内容', '写下想法、修改意见或待办…');
    if (node.data.originalType && Number.isFinite(node.data.fontSize))
      content.style.fontSize = Math.min(80, Math.max(10, node.data.fontSize)) + 'px';
    const colors = [
      ['gold', '琥珀'],
      ['mint', '薄荷'],
      ['blue', '雾蓝'],
      ['pink', '浅粉'],
    ];
    const initial = colors.some(([v]) => v === node.data.color) ? node.data.color : 'gold';
    root.dataset.tone = initial;
    root.append(
      content,
      setting(
        '便签颜色',
        select('便签颜色', colors, initial, (value) => {
          root.dataset.tone = value;
          api.update(node.id, { color: value });
        }),
      ),
    );
    return root;
  }

  const genOptions = {
    video: {
      label: '时长',
      key: 'duration',
      values: [
        ['5', '5 秒'],
        ['8', '8 秒'],
        ['10', '10 秒'],
      ],
      hint: '描述镜头运动、动作与场景变化…',
    },
    audio: {
      label: '类别',
      key: 'category',
      values: [
        ['voice', '语音'],
        ['music', '音乐'],
        ['sound', '音效'],
      ],
      hint: '输入台词，或描述音色、节奏和氛围…',
    },
  };
  function generationCard(node, api) {
    const root = stack();
    const config = genOptions[node.kind];
    const prompt = area(node, api, 'prompt', '生成提示词', config.hint);
    const texts = inputTexts(node, api);
    const pics = pictures(node, api);
    const row = element('div', 'ct-row');
    row.append(
      button('使用上游文本', () => {
        const content = inputTexts(node, api);
        if (!content.length) {
          api.notify('请连接有内容的文本，或带真实回复的文本生成节点。');
          return;
        }
        prompt.value = content.join('\n\n');
        api.update(node.id, { prompt: prompt.value });
      }),
      setting(
        config.label,
        select(config.label, config.values, text(node.data[config.key]), (value) =>
          api.update(node.id, { [config.key]: value }),
        ),
      ),
    );
    root.append(
      prompt,
      row,
      caption('编排预览 · ' + texts.length + ' 段上游文本 · ' + pics.length + ' 张参考图'),
    );
    return root;
  }

  function hubCard(node, api) {
    const root = stack();
    const reference = input(node, api, 'workflow', '工作流 ID 或链接', '工作流 ID 或链接');
    const params = area(node, api, 'params', '工作流参数 JSON', '输入参数 JSON，例如 {"count": 1}');
    const status = caption('');
    function validate() {
      const raw = params.value.trim();
      if (!raw) {
        status.textContent = '编排预览 · 可填写工作流输入参数';
        return;
      }
      try {
        const data = JSON.parse(raw);
        if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error();
        status.textContent = '编排预览 · ' + Object.keys(data).length + ' 个参数';
      } catch {
        status.textContent = '参数需要使用有效的 JSON 对象';
      }
    }
    validate();
    params.addEventListener('input', validate);
    root.append(reference, params, status);
    return root;
  }

  function batchCard(node, api) {
    const root = stack();
    const nodes = new Map(api.nodes.map((n) => [n.id, n]));
    const edges = api.edges.filter((edge) => edge.target === node.id);
    const sections = element('div', 'ct-batch-inputs');
    for (const [handle, title] of [
      ['person', '人物组'],
      ['garment', '服装参考'],
    ]) {
      const section = element('div', 'ct-batch-zone');
      section.dataset.batchHandle = handle;
      const items = edges
        .filter((edge) => (edge.targetHandle || 'person') === handle)
        .map((edge) => nodes.get(edge.source))
        .filter(Boolean);
      const images = items.filter((item) => imageURL(item.data?.image));
      section.append(element('strong', '', title), caption(images.length + ' 张图片'));
      if (images.length) {
        const row = element('div', 'ct-thumbs');
        images.forEach((item) => row.append(thumb(item.data.image, title + ' · ' + nameOf(item))));
        section.append(row);
      }
      if (items.length > images.length)
        section.append(caption(items.length - images.length + ' 个输入待图片'));
      sections.append(section);
    }
    root.append(
      sections,
      area(node, api, 'prompt', '换衣要求', '补充版型、搭配或细节要求…'),
      caption('编排预览 · 将上游连线拖入对应区域'),
    );
    return root;
  }

  function compareCard(node, api) {
    const root = stack(),
      images = pictures(node, api);
    const frame = element('div', 'ct-compare');
    if (images[0]) frame.append(thumb(images[0].data.image, '左图 · ' + nameOf(images[0])));
    if (images[1]) {
      const right = thumb(images[1].data.image, '右图 · ' + nameOf(images[1]));
      right.className = 'ct-compare-right';
      frame.append(right, element('span', 'ct-divider'));
      const slider = element('input', 'ct-slider');
      slider.type = 'range';
      slider.min = '0';
      slider.max = '100';
      slider.setAttribute('aria-label', '图像对比分界');
      slider.value = Number.isFinite(node.data.split) ? String(node.data.split) : '50';
      const move = () => frame.style.setProperty('--split', slider.value + '%');
      move();
      slider.addEventListener('input', () => {
        move();
        api.update(node.id, { split: Number(slider.value) });
      });
      root.append(frame, slider, caption('左 · ' + nameOf(images[0]) + '　右 · ' + nameOf(images[1])));
    } else {
      if (!images.length) frame.append(element('span', '', '连接两张图片'));
      root.append(frame, caption(images.length ? '已接入左图，等待第二张图片' : '按接线顺序分配左图与右图'));
    }
    return root;
  }

  function artboardCard(node, api) {
    const root = stack(),
      imgs = pictures(node, api),
      content = inputTexts(node, api).join(' · ');
    const presets = [
      ['960x960', '方形 1:1'],
      ['720x960', '竖版 3:4'],
      ['960x540', '横版 16:9'],
    ];
    const frame = element('canvas', 'ct-artboard');
    const status = caption('');
    const ratio = select('画板尺寸', presets, text(node.data.size), (v) => {
      api.update(node.id, { size: v });
      draw();
    });
    const color = element('input', 'ct-color');
    color.type = 'color';
    color.setAttribute('aria-label', '画板底色');
    color.value = /^#[0-9a-f]{6}$/i.test(text(node.data.color)) ? node.data.color : '#f3f3f0';
    color.addEventListener('input', () => {
      api.update(node.id, { color: color.value });
      draw();
    });
    let ready = false,
      drawNumber = 0;
    const bitmapList = Promise.all(
      imgs.map((n) => {
        const img = new Image();
        img.src = n.data.image;
        return img
          .decode()
          .then(() => img)
          .catch(() => null);
      }),
    );
    async function draw() {
      const seq = ++drawNumber;
      ready = false;
      const result = await bitmapList;
      if (seq !== drawNumber) return;
      const [w, h] = ratio.value.split('x').map(Number);
      frame.width = w;
      frame.height = h;
      frame.style.aspectRatio = w + '/' + h;
      const ctx = frame.getContext('2d');
      ctx.fillStyle = color.value;
      ctx.fillRect(0, 0, w, h);
      const bottom = content ? h * 0.13 : 0,
        cols = Math.max(1, Math.ceil(Math.sqrt(result.length))),
        rows = Math.max(1, Math.ceil(result.length / cols));
      const cellW = w / cols,
        cellH = (h - bottom) / rows;
      result.forEach((img, i) => {
        if (!img) return;
        const scale = Math.min(cellW / img.width, cellH / img.height);
        const sw = img.width * scale,
          sh = img.height * scale;
        ctx.drawImage(
          img,
          (i % cols) * cellW + (cellW - sw) / 2,
          Math.floor(i / cols) * cellH + (cellH - sh) / 2,
          sw,
          sh,
        );
      });
      if (content) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, h - bottom, w, bottom);
        ctx.fillStyle = '#202427';
        ctx.font = '500 ' + Math.round(h * 0.04) + 'px sans-serif';
        ctx.textBaseline = 'middle';
        ctx.fillText(content, w * 0.035, h - bottom / 2, w * 0.93);
      }
      ready = result.every(Boolean);
      status.textContent = ready ? w + ' × ' + h + ' · ' + imgs.length + ' 张图片' : '部分上游图片无法读取';
    }
    const row = element('div', 'ct-row');
    row.append(ratio, setting('底色', color));
    root.append(
      frame,
      row,
      status,
      button('保存画板图像', () => {
        if (!ready) {
          api.notify('请等待画板图片载入');
          return;
        }
        api.update(node.id, {
          image: frame.toDataURL('image/png'),
          width: frame.width,
          height: frame.height,
          name: '画板.png',
        });
        api.refresh();
      }),
    );
    draw();
    return root;
  }

  const formats = {
    videoAsset: {
      tag: 'video',
      mime: ['video/mp4', 'video/webm', 'video/quicktime', 'video/ogg'],
      name: '视频',
    },
    audioAsset: {
      tag: 'audio',
      mime: [
        'audio/mpeg',
        'audio/mp4',
        'audio/x-m4a',
        'audio/wav',
        'audio/x-wav',
        'audio/ogg',
        'audio/webm',
        'audio/aac',
        'audio/flac',
      ],
      name: '音频',
    },
  };
  const uploads = new WeakMap();
  function mediaCard(node, api) {
    const root = stack(),
      cfg = formats[node.kind],
      data = node.data;
    const src = text(data.media);
    const mime = cfg.mime.find((v) => src.startsWith('data:' + v + ';base64,'));
    if (mime) {
      const player = element(cfg.tag, 'ct-player');
      player.controls = true;
      player.preload = 'metadata';
      player.src = src;
      player.setAttribute('aria-label', cfg.name + '预览');
      root.append(player, caption(text(data.name) || cfg.name));
    }
    const picker = element('input');
    picker.type = 'file';
    picker.accept = cfg.mime.join(',');
    picker.hidden = true;
    picker.addEventListener('change', () =>
      api.track(async () => {
        const f = picker.files[0];
        if (!f) return;
        if (!cfg.mime.includes(f.type)) {
          api.notify('请选择支持的' + cfg.name + '文件');
          return;
        }
        if (f.size > 12 * 1024 * 1024) {
          api.notify('请选择 12 MB 以内的练习素材');
          return;
        }
        const task = Symbol();
        uploads.set(node, task);
        try {
          const url = await new Promise((resolve, reject) => {
            const r = new FileReader();
            r.onload = () => resolve(r.result);
            r.onerror = () => reject(Error('读取素材失败'));
            r.readAsDataURL(f);
          });
          if (uploads.get(node) !== task || !api.nodes.includes(node)) return;
          api.update(node.id, { media: url, name: f.name });
          api.refresh();
        } catch (e) {
          api.notify(e.message);
        }
      }),
    );
    root.append(
      picker,
      button((mime ? '替换' : '选择') + '本地' + cfg.name, () => picker.click()),
    );
    return root;
  }

  function standardRender(node, api) {
    if (node.kind === 'group') return document.createDocumentFragment();
    if (['brief', 'skill', 'image', 'result'].includes(node.kind)) {
      const root = window.DetailFlow.render(node, api);
      if (node.kind === 'brief' || node.kind === 'image') {
        const candidates = node.kind === 'brief' ? inputTexts(node, api) : pictures(node, api);
        if (candidates.length) {
          root.append(
            button(node.kind === 'brief' ? '采用上游文本' : '采用第一张上游图片', () => {
              const fresh = node.kind === 'brief' ? inputTexts(node, api) : pictures(node, api);
              if (!fresh.length) {
                api.notify('上游输入已变化');
                return;
              }
              if (node.kind === 'brief') api.update(node.id, { text: fresh.join('\n\n') });
              else {
                const d = fresh[0].data;
                api.update(node.id, {
                  image: d.image,
                  name: nameOf(fresh[0]),
                  width: d.width,
                  height: d.height,
                });
              }
              api.refresh();
            }),
          );
        }
      }
      return root;
    }
    const view = {
      note: noteCard,
      generate: window.ImageNode.render,
      proof: window.ProofNode.render,
      runningHub: hubCard,
      batch: batchCard,
      compare: compareCard,
      artboard: artboardCard,
      videoAsset: mediaCard,
      audioAsset: mediaCard,
      video: generationCard,
      audio: generationCard,
    }[node.kind];
    return view ? view(node, api) : stack();
  }
  function render(node, api) {
    if (node.data.originalType) return window.ImportView.render(node, api, standardRender);
    return standardRender(node, api);
  }
  window.CanvasTypes = { definitions, render, uploadImage };
})();
