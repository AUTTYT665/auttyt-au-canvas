(() => {
  'use strict';

  const stages = [
    {
      name: '详情页蓝图',
      short: '蓝图',
      instructions:
        '当前任务：分析产品与风格参考，列明已确认事实和待核实点，输出完整逐屏蓝图及审查摘要。默认 8 屏，若需求指定屏数则按需求执行。完成蓝图后停下，等待用户明确审阅。',
    },
    {
      name: '主视觉与首两屏',
      short: '样张',
      instructions:
        '用户已经审阅并批准下方蓝图。根据蓝图给出文字母版、需要时的 1:3 视觉母版提示词、首两屏的完整逐屏提示词、拼接预览和视觉审查要点。仅交付文字，明确列出尚待生成和检查的图片。停在样张审阅处。',
    },
    {
      name: '余下分屏与交付',
      short: '交付',
      instructions:
        '用户已审阅蓝图，并明确确认已检查样张包。延续已批准的设计方向，输出其余分屏的完整提示词，以及拼接顺序、全页审查要点和交付清单。明确列出尚待生成或检查的文件。',
    },
  ];
  const roles = { product: '商品图', style: '风格参考', sample: '已审样张' };
  const pending = new WeakSet();
  const imageData = /^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/]+={0,2}$/i;
  const referenceName = /^@(图片|文本)([1-9]\d{0,5})$/;
  const asText = (value) => (typeof value === 'string' ? value : '');
  const localImage = (value) =>
    typeof value === 'string' && value.length <= 16 * 1024 * 1024 && imageData.test(value);

  function validRecord(record) {
    if (
      !record ||
      !Number.isInteger(record.stage) ||
      !stages[record.stage] ||
      typeof record.signature !== 'string'
    )
      return false;
    if (record.type === 'model' || record.type === 'manual')
      return typeof record.text === 'string' && !!record.text.trim();
    const request = record.request;
    return (
      record.type === 'request' &&
      typeof request?.system === 'string' &&
      typeof request.prompt === 'string' &&
      Array.isArray(request.images) &&
      request.images.length <= 100 &&
      request.images.every(localImage)
    );
  }

  function el(tag, className, content) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (content !== undefined) element.textContent = content;
    return element;
  }

  function action(label, handler, primary = false) {
    const button = el('button', primary ? 'df-btn df-primary' : 'df-btn', label);
    button.type = 'button';
    button.addEventListener('click', handler);
    return button;
  }

  function icon(name) {
    const paths = {
      image: 'M4 4h16v16H4z M4 16l5-5 4 4 2-2 5 5 M15.5 8.5h.01',
      file: 'M6 3h8l4 4v14H6z M14 3v5h4 M9 12h6 M9 16h6',
      upload: 'M12 16V4m-5 5 5-5 5 5 M4 16v4h16v-4',
    };
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    for (const [key, value] of Object.entries({
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': '1.6',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'aria-hidden': 'true',
    })) {
      svg.setAttribute(key, value);
    }
    const path = document.createElementNS(svg.namespaceURI, 'path');
    path.setAttribute('d', paths[name]);
    svg.append(path);
    return svg;
  }

  function liveNode(node, api) {
    return api.nodes.find((item) => item.id === node.id);
  }

  function mentionedLabels(text) {
    return [...text.matchAll(/[@＠](图片|文本)([0-9０-９]+)/g)].map(
      (match) =>
        '@' +
        match[1] +
        match[2].replace(/[０-９]/g, (digit) => String.fromCharCode(digit.charCodeAt(0) - 65248)),
    );
  }

  function outputText(node, api) {
    if (node.kind === 'brief' || node.kind === 'legacyText') return asText(node.data?.text).trim();
    const sources = node.kind === 'result' ? api.getInputs(node.id) : [node];
    return sources
      .map((source) => {
        if (source.kind === 'brief' || source.kind === 'legacyText') return asText(source.data?.text).trim();
        const record = source.kind === 'skill' && source.data?.lastRun;
        return validRecord(record) && record.type !== 'request' ? record.text.trim() : '';
      })
      .filter(Boolean)
      .join('\n\n');
  }

  function inputSnapshot(node, api) {
    const directive = node.data?.directive;
    const text = asText(directive?.text);
    const inputs = api.getInputs(node.id);
    const bindings = new Map();
    const saved = directive?.bindings;
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
      for (const [label, id] of Object.entries(saved)) {
        if (referenceName.test(label) && (typeof id === 'string' || id === null)) bindings.set(label, id);
      }
    }
    for (const label of mentionedLabels(text)) {
      if (referenceName.test(label) && !bindings.has(label)) bindings.set(label, null);
    }
    const references = [];
    for (const item of inputs) {
      const isText = ['brief', 'skill', 'result', 'legacyText'].includes(item.kind);
      if (!isText && !['image', 'generate', 'artboard'].includes(item.kind)) continue;
      const prefix = isText ? '@文本' : '@图片';
      let label = [...bindings].find(([key, id]) => key.startsWith(prefix) && id === item.id)?.[0];
      if (!label) {
        let number = 1;
        while (bindings.has(prefix + number)) number++;
        label = prefix + number;
        bindings.set(label, item.id);
      }
      const data = item.data || {};
      const role = typeof data.role === 'string' && Object.hasOwn(roles, data.role) ? data.role : 'product';
      references.push({
        id: item.id,
        kind: isText ? 'brief' : 'image',
        label,
        text: isText ? outputText(item, api) : '',
        url: localImage(data.image) ? data.image : '',
        role,
        name: asText(data.name) || '参考图',
      });
    }
    references.sort((a, b) => Number(a.label.slice(3)) - Number(b.label.slice(3)));
    const briefs = references.filter((ref) => ref.kind === 'brief' && ref.text);
    const images = references.filter((ref) => ref.kind === 'image' && ref.url);
    return { text, bindings, references, briefs, images };
  }

  function missingReferences(text, snapshot) {
    const ready = new Set([...snapshot.briefs, ...snapshot.images].map((ref) => ref.label));
    return [...new Set(mentionedLabels(text).filter((label) => !ready.has(label)))];
  }

  function baseSignature(snapshot) {
    let hash = 2166136261;
    const parts = snapshot.briefs.map((ref) => ref.text);
    const mentioned = new Set(mentionedLabels(snapshot.text));
    if (snapshot.text) {
      parts.push(snapshot.text);
      for (const label of mentioned) parts.push(label, snapshot.bindings.get(label) || '');
    }
    for (const image of snapshot.images.filter(
      (image) => image.role !== 'sample' || mentioned.has(image.label),
    )) {
      parts.push(image.role, image.name, image.url);
    }
    for (const part of parts) {
      for (let i = 0; i < part.length; i++) hash = Math.imul(hash ^ part.charCodeAt(i), 16777619);
      hash = Math.imul(hash ^ 0xffff, 16777619);
    }
    return (hash >>> 0).toString(16);
  }

  function approvedSteps(node, signature, api) {
    const review = node.data?.review;
    if (review?.signature !== signature || !Array.isArray(review.steps)) return [];
    const steps = review.steps.slice(0, 2);
    if (!steps.every(step => typeof step === 'string' && step.trim())) return [];
    if (steps.length === 2) {
      const proof = api.getDetailProof(node.id);
      const sample = proof && window.ProofNode.sampleState(proof, api);
      if (!sample?.ready || review.proofId !== proof.id || sample.signature !== review.sampleSignature)
        return steps.slice(0, 1);
    }
    return steps;
  }

  function compose(node, api) {
    const { skill } = api;
    if (typeof skill?.promptTemplate !== 'string' || !skill.promptTemplate.trim())
      throw new Error('电商详情技能尚未载入。');
    const snapshot = inputSnapshot(node, api);
    const missing = missingReferences(snapshot.text, snapshot);
    if (missing.length)
      throw new Error('引用不可用：' + missing.join('、') + '。请检查连线和输入内容，或替换编号。');
    if (
      !snapshot.text.trim() &&
      !snapshot.briefs.length &&
      !snapshot.images.some((image) => image.role !== 'sample')
    ) {
      throw new Error('请填写节点指令、连接商品需求，或提供商品图和风格参考图。');
    }
    const signature = baseSignature(snapshot);
    const reviewed = approvedSteps(node, signature, api);
    const index = reviewed.length;
    const sections = [
      stages[index].instructions,
      '请用中文输出。当前工具返回文字，请把实际交付与待生成的图片分开说明。',
    ];
    if (snapshot.text.trim()) sections.push('当前节点指令\n' + snapshot.text.trim());
    if (snapshot.briefs.length)
      sections.push(
        '上游文本与已知事实\n' + snapshot.briefs.map((ref) => ref.label + '\n' + ref.text).join('\n\n'),
      );
    if (snapshot.images.length)
      sections.push(
        '随附图片（顺序如下）\n' +
          snapshot.images
            .map(
              (image, i) =>
                '随附第 ' + (i + 1) + ' 张 = ' + image.label + ' · ' + roles[image.role] + ' · ' + image.name,
            )
            .join('\n'),
      );
    reviewed.forEach((text, i) => sections.push('已审阅的' + stages[i].name + '\n' + text));
    return {
      system: skill.promptTemplate,
      prompt: sections.join('\n\n'),
      images: snapshot.images.map((image) => image.url),
      stage: index,
      signature,
      ...(index === 2 ? {sampleSignature: node.data.review.sampleSignature} : {}),
    };
  }

  function messagesFor(request) {
    const userContent = request.images.length
      ? [
          { type: 'text', text: request.prompt },
          ...request.images.map((url) => ({ type: 'image_url', image_url: { url } })),
        ]
      : request.prompt;
    return [
      { role: 'system', content: request.system },
      { role: 'user', content: userContent },
    ];
  }

  function download(filename, content, mime) {
    const url = URL.createObjectURL(new Blob([content], { type: mime }));
    const link = el('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function showDialog(title, content, controls) {
    const dialog = el('dialog', 'df-dialog');
    const header = el('header');
    header.append(
      el('h2', '', title),
      action('关闭', () => dialog.close()),
    );
    dialog.append(header, content);
    if (controls) dialog.append(controls);
    document.body.append(dialog);
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    dialog.showModal();
    return dialog;
  }

  function viewRecord(record) {
    const body = el('div', 'df-reader');
    if (record.type === 'request') {
      body.append(el('h3', '', '本次输入'), el('pre', '', record.request.prompt));
      if (record.request.images.length) {
        const list = el('div', 'df-thumbs');
        record.request.images.forEach((src, i) => {
          const image = el('img');
          image.src = src;
          image.alt = '本次输入图片 ' + (i + 1);
          list.append(image);
        });
        body.append(list);
      }
      body.append(el('h3', '', '技能原提示词'), el('pre', '', record.request.system));
    } else {
      body.append(el('pre', '', record.text));
    }
    showDialog(stages[record.stage].name + (record.type === 'request' ? ' · 请求快照' : ' · 回复快照'), body);
  }

  function saveRecordFile(record) {
    const name = '电商详情-' + stages[record.stage].short;
    if (record.type === 'request') {
      download(
        name + '-请求.json',
        JSON.stringify({ messages: messagesFor(record.request) }, null, 2),
        'application/json',
      );
    } else {
      download(name + '-回复.txt', record.text, 'text/plain;charset=utf-8');
    }
  }

  function run(node, api, mode = api.modelReady ? 'model' : 'request') {
    return api.track(() => runStage(node, api, mode));
  }
  async function runStage(node, api, mode) {
    node = liveNode(node, api);
    if (!node || node.kind !== 'skill' || pending.has(node)) return;
    if (mode === 'model' && !api.modelReady) {
      api.openSettings();
      return;
    }
    try {
      const request = compose(node, api);
      pending.add(node);
      try {
        api.refresh();
        const record = {
          type: mode === 'model' ? 'model' : 'request',
          stage: request.stage,
          signature: request.signature,
          ...(request.sampleSignature ? {sampleSignature: request.sampleSignature} : {}),
          time: Date.now(),
        };
        if (mode === 'model') {
          const reply = await api.generate({
            system: request.system,
            prompt: request.prompt,
            images: request.images,
          });
          if (typeof reply !== 'string' || !reply.trim())
            throw new Error('模型没有返回文字，请检查模型配置后重试。');
          record.text = reply;
        } else {
          record.request = { system: request.system, prompt: request.prompt, images: request.images };
        }
        if (liveNode(node, api) !== node) return;
        api.update(node.id, { lastRun: record });
        api.notify(mode === 'model' ? '已收到模型回复' : '已准备好本地请求');
      } finally {
        pending.delete(node);
        api.refresh();
      }
    } catch (error) {
      api.notify(error.message || '请求未完成，请重试。');
    }
  }

  function briefCard(node, api) {
    const area = el('textarea', 'df-brief');
    area.rows = 4;
    area.setAttribute('aria-label', '商品需求与已知卖点');
    area.placeholder = '输入商品名称、已确认卖点、目标人群或详情页风格…';
    area.value = asText(node.data?.text);
    area.addEventListener('input', () => api.update(node.id, { text: area.value }));
    return area;
  }

  async function readImage(file) {
    if (!file || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type))
      throw new Error('请选择 PNG、JPG 或 WebP 图片。');
    if (file.size > 24 * 1024 * 1024) throw new Error('请上传小于 24 MB 的图片。');
    const src = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = src;
      await image.decode();
      let scale = Math.min(1, 1280 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      while (true) {
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        const context = canvas.getContext('2d');
        context.fillStyle = '#fff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const data = canvas.toDataURL('image/jpeg', 0.85);
        if (data.length < 245000 || Math.max(canvas.width, canvas.height) <= 400) {
          return { image: data, name: file.name, width: canvas.width, height: canvas.height };
        }
        scale *= 0.78;
      }
    } finally {
      URL.revokeObjectURL(src);
    }
  }

  function imageCard(node, api) {
    const data = node.data || {};
    const root = el('div', 'df-stack');
    const input = el('input');
    input.type = 'file';
    input.accept = 'image/png,image/jpeg,image/webp';
    input.hidden = true;
    const trigger = el('button', 'df-upload');
    trigger.type = 'button';
    if (localImage(data.image)) {
      const image = el('img');
      image.src = data.image;
      image.alt = asText(data.name) || '商品参考图';
      trigger.append(image);
      trigger.setAttribute('aria-label', '替换参考图');
      trigger.title = '点击替换参考图';
    } else {
      trigger.append(icon('upload'), el('strong', '', '选择参考图片'), el('small', '', 'JPG / PNG / WebP'));
    }
    const choose = (file) =>
      api.track(async () => {
        if (!file) return;
        try {
          const update = await readImage(file);
          if (liveNode(node, api) !== node) return;
          api.update(node.id, update);
          api.refresh();
        } catch (error) {
          api.notify(error.message || '图片读取失败');
        }
      });
    trigger.addEventListener('click', () => input.click());
    trigger.addEventListener('dragover', (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
    trigger.addEventListener('drop', (event) => {
      event.preventDefault();
      event.stopPropagation();
      choose(event.dataTransfer.files[0]);
    });
    input.addEventListener('change', () => choose(input.files[0]));
    root.append(input, trigger);
    if (data.image) {
      const row = el('div', 'df-row');
      const select = el('select', 'df-select');
      select.setAttribute('aria-label', '图片用途');
      Object.entries(roles).forEach(([value, label]) => select.add(new Option(label, value)));
      select.value = typeof data.role === 'string' && Object.hasOwn(roles, data.role) ? data.role : 'product';
      select.addEventListener('change', () => {
        api.update(node.id, { role: select.value });
        api.refresh();
      });
      const remove = action('移除图片', () => {
        api.update(node.id, { image: '', name: '', width: 0, height: 0 });
        api.refresh();
      });
      row.append(select, remove);
      root.append(row);
    }
    return root;
  }

  function instructionEditor(node, api, updateStage) {
    const pane = el('div', 'df-instruction');
    const area = el('textarea', 'df-directive');
    area.rows = 2;
    area.setAttribute('aria-label', '当前节点指令');
    area.placeholder = '写下本节点要求，输入 @ 引用上游内容…';
    const snapshot = inputSnapshot(node, api);
    area.value = snapshot.text;
    const chips = el('div', 'df-references');
    chips.setAttribute('aria-label', '上游引用');
    const warning = el('small', 'df-reference-warning');
    warning.setAttribute('aria-live', 'polite');
    const warn = (state) => {
      const missing = missingReferences(area.value, state);
      warning.hidden = !missing.length;
      warning.textContent = missing.length
        ? '引用不可用：' + missing.join('、') + '。请检查连线或输入内容。'
        : '';
    };
    function apply() {
      const current = inputSnapshot(node, api);
      for (const label of mentionedLabels(area.value)) {
        if (referenceName.test(label) && !current.bindings.has(label)) current.bindings.set(label, null);
      }
      api.update(node.id, {
        directive: { text: area.value, bindings: Object.fromEntries(current.bindings) },
      });
      current.text = area.value;
      warn(current);
      updateStage(current);
    }
    area.addEventListener('input', apply);
    for (const ref of snapshot.references) {
      const chip = action(ref.label, () => {
        const start = area.selectionStart;
        const fragment = area.value
          .slice(0, start)
          .match(/[@＠](?:图(?:片[0-9０-９]*)?|文(?:本[0-9０-９]*)?)?$/);
        area.setRangeText(ref.label + ' ', start - (fragment?.[0].length || 0), area.selectionEnd, 'end');
        area.focus();
        apply();
      });
      chip.className = 'df-reference';
      const description =
        ref.kind === 'brief' ? ref.text.slice(0, 70) || '待填写文本' : ref.url ? ref.name : '待选择图片';
      chip.title = ref.label + ' · ' + description;
      chip.setAttribute('aria-label', '插入 ' + chip.title);
      chips.append(chip);
    }
    pane.append(area);
    if (chips.children.length) pane.append(chips);
    pane.append(warning);
    warn(snapshot);
    return pane;
  }

  function skillCard(node, api) {
    const root = el('div', 'df-stack');
    const line = el('div', 'df-stage-line');
    const summary = [
      '默认规划 8 屏，输出卖点、版式与逐屏蓝图。',
      '按已审蓝图输出主视觉与首两屏提示词。',
      '延续已审样张，输出余下分屏提示词及交付清单。',
    ];
    const description = el('p', 'df-description');
    function updateStage(snapshot) {
      const index = approvedSteps(node, baseSignature(snapshot), api).length;
      line.replaceChildren(
        ...stages.map((stage, i) => {
          const label = el('span', i === index ? 'df-current' : i < index ? 'df-done' : '', stage.short);
          if (i === index) label.setAttribute('aria-current', 'step');
          return label;
        }),
      );
      description.textContent = summary[index];
    }
    updateStage(inputSnapshot(node, api));
    root.append(line, description, instructionEditor(node, api, updateStage));
    const row = el('div', 'df-row');
    const working = pending.has(node);
    const prepare = action('准备请求', () => run(node, api, 'request'), !api.modelReady);
    const generate = action(
      working ? '处理中…' : api.modelReady ? '调用模型' : '配置模型',
      () => (api.modelReady ? run(node, api, 'model') : api.openSettings()),
      api.modelReady,
    );
    prepare.disabled = generate.disabled = working;
    row.append(prepare, generate);
    root.append(row);
    if (validRecord(node.data?.lastRun) && !api.getOutputs(node.id).some((item) => item.kind === 'result')) {
      root.append(action('查看上次快照', () => viewRecord(node.data.lastRun)));
    }
    return root;
  }

  function enterReply(source, record, api) {
    const field = el('textarea', 'df-reply-entry');
    field.placeholder = '粘贴与这份请求对应的真实模型回复…';
    field.setAttribute('aria-label', '平台返回的回复');
    const controls = el('div', 'df-dialog-actions');
    const save = action(
      '保存回复',
      () => {
        if (!field.value.trim()) {
          field.focus();
          return;
        }
        if (liveNode(source, api)?.data?.lastRun !== record) {
          dialog.close();
          api.notify('请求已更新，请重新打开结果。');
          return;
        }
        api.update(source.id, {
          lastRun: {
            type: 'manual',
            signature: record.signature,
            ...(record.sampleSignature ? {sampleSignature: record.sampleSignature} : {}),
            stage: record.stage,
            time: Date.now(),
            text: field.value.trim(),
          },
        });
        dialog.close();
        api.refresh();
      },
      true,
    );
    controls.append(save);
    const dialog = showDialog('保存外部模型回复', field, controls);
    field.focus();
  }

  function currentReply(source, api) {
    const record = source.data.lastRun;
    if (!validRecord(record) || record.type === 'request') return false;
    const signature = baseSignature(inputSnapshot(source, api));
    return record.signature === signature && record.stage <= approvedSteps(source, signature, api).length &&
      (record.stage !== 2 || record.sampleSignature === source.data.review?.sampleSignature);
  }

  function sampleText(skill, signature) {
    const record = skill.data.lastRun;
    if (validRecord(record) && record.stage === 1 && record.type !== 'request' && record.signature === signature)
      return record.text;
    const review = skill.data.review;
    return review?.signature === signature ? asText(review.steps?.[1]) : '';
  }

  function reviewProof(proof, api) {
    const skill = api.nodes.find(n => n.kind === 'skill' && n.id === proof.data.detailSkillId);
    const signature = skill && baseSignature(inputSnapshot(skill, api));
    const text = skill && sampleText(skill, signature);
    const formalReview = text && approvedSteps(skill, signature, api).length === 1;
    const approval = state => {
      const sample = window.ProofNode.sampleState(proof, api);
      if (liveNode(proof, api) !== proof || !sample.ready || sample.signature !== state.signature) {
        api.notify('样张已更新，请重新审阅。');
        return;
      }
      if (!formalReview) {
        api.update(proof.id, {approvedSampleSignature: state.signature});
        api.refresh();
        api.notify('首两屏已通过审稿');
        return;
      }
      const current = liveNode(skill, api);
      if (!current || api.getDetailProof(skill.id) !== proof ||
          baseSignature(inputSnapshot(current, api)) !== signature || sampleText(current, signature) !== text ||
          approvedSteps(current, signature, api).length !== 1) {
        api.notify('商品输入或样张方案已变化，请重新打开审稿。');
        return;
      }
      api.approveDetailSample(skill, proof, {signature, steps: [current.data.review.steps[0], text],
        proofId: proof.id, sampleSignature: state.signature});
      api.refresh();
      api.notify('首两屏已通过，可以准备余下分屏的交付请求');
    };
    window.ProofNode.openSample(proof, api, approval);
  }

  function approve(source, record, api) {
    if (record.stage === 1) {
      let proof = api.getDetailProof(source.id);
      if (!proof) proof = api.openStudio(source, 2, true);
      if (proof) reviewProof(proof, api);
      return;
    }
    const body = el('div', 'df-reader');
    body.append(el('p', '', '确认蓝图中的商品事实、卖点与逐屏安排后，进入主视觉与首两屏阶段。'), el('pre', '', record.text));
    const controls = el('div', 'df-dialog-actions');
    controls.append(action('已审阅，批准蓝图', () => {
      dialog.close();
      const current = liveNode(source, api);
      if (!current || current.data.lastRun !== record || !currentReply(current, api) ||
          approvedSteps(current, record.signature, api).length) {
        api.notify('输入或回复已变化，请重新打开蓝图。');
        return;
      }
      api.update(source.id, {review: {signature: record.signature, steps: [record.text]}});
      api.refresh();
      api.notify('已进入主视觉与首两屏阶段');
    }, true));
    const dialog = showDialog('审阅蓝图', body, controls);
  }

  function resultCard(node, api) {
    const root = el('div', 'df-stack');
    const sources = api.getInputs(node.id);
    if (
      !sources.length ||
      (sources.length === 1 && sources[0].kind === 'skill' && !sources[0].data?.lastRun)
    ) {
      const empty = el('div', 'df-empty');
      empty.append(icon('file'), el('span', '', sources.length ? '等待技能输出' : '连接上游节点以查看结果'));
      root.append(empty);
      return root;
    }
    sources.forEach((source) => {
      const record = source.data?.lastRun;
      if (source.kind !== 'skill' || !record) {
        const name = window.CanvasTypes?.definitions[source.kind]?.name || '上游节点';
        const section = el('div', 'ct-result-source');
        section.append(el('strong', '', name));
        if (['brief','legacyText'].includes(source.kind) && asText(source.data?.text).trim()) {
          section.append(el('p', 'ct-result-text', source.data.text));
        } else if (
          ['image', 'artboard', 'generate'].includes(source.kind) &&
          localImage(source.data?.image)
        ) {
          const image = el('img', 'ct-result-image');
          image.alt = asText(source.data.name) || name;
          image.src = source.data.image;
          section.append(image);
        } else {
          section.append(el('p', 'df-description', '暂无输出'));
        }
        root.append(section);
        return;
      }
      if (!validRecord(record)) {
        root.append(el('p', 'df-description', '上次快照格式无效，请重新准备请求。'));
        return;
      }
      const isRequest = record.type === 'request';
      const signature = baseSignature(inputSnapshot(source, api));
      const approved = approvedSteps(source, signature, api).length;
      const oldSample = record.stage === 2 && (approved !== 2 || record.sampleSignature !== source.data.review?.sampleSignature);
      const status = record.signature !== signature ? '输入已变更' : oldSample ? '样张已更新，请重新准备交付请求' : '上次快照';
      const types = { request: '本地请求', model: '模型回复', manual: '外部回复' };
      const meta = el('div', 'df-meta');
      meta.append(
        el('strong', '', stages[record.stage].short + ' · ' + types[record.type]),
        el('span', '', status),
      );
      const preview = isRequest ? record.request.prompt : record.text;
      root.append(meta, el('p', 'df-preview', preview));
      const buttons = el('div', 'df-row');
      buttons.append(
        action('查看内容', () => viewRecord(record)),
        action(isRequest ? '导出 JSON' : '导出文本', () => saveRecordFile(record)),
      );
      root.append(buttons);
      if (!isRequest && currentReply(source, api) && record.stage === 1) {
        root.append(action('将方案送至首两屏', () => api.openStudio(source, 2, true)));
      }
      if (!isRequest && currentReply(source, api) && record.stage === 2) {
        root.append(action('制作余下分屏', () => {
          const proof = api.getDetailProof(source.id);
          if (proof) api.extendProof(proof);
        }));
      }
      if (record.stage === 2 && record.signature === signature && approvedSteps(source, signature, api).length === 1) {
        root.append(el('p', 'df-description', '首两屏需要重新审稿。'), action('重新审阅样张', () => {
          const proof = api.getDetailProof(source.id) || api.openStudio(source);
          if (proof) reviewProof(proof, api);
        }));
      }
      if (isRequest) {
        root.append(action('录入外部回复', () => enterReply(source, record, api)));
      } else if (
        record.stage < 2 &&
        record.signature === signature &&
        approvedSteps(source, signature, api).length === record.stage
      ) {
        root.append(
          action(record.stage === 0 ? '审阅蓝图' : '审阅样张包', () => approve(source, record, api), true),
        );
      }
    });
    return root;
  }

  function render(node, api) {
    const root = el('div', 'df-node');
    const views = { brief: briefCard, image: imageCard, skill: skillCard, result: resultCard };
    if (views[node.kind]) root.append(views[node.kind](node, api));
    return root;
  }

  window.DetailFlow = { render, run, uploadImage: readImage, outputText, currentReply, reviewProof };
})();
