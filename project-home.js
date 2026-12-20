(() => {
  'use strict';

  const local = new WeakMap();
  const svgNS = 'http://www.w3.org/2000/svg';
  const symbols = {
    brand: 'M12 2 22 7.5 12 13 2 7.5 12 2ZM3 11l9 5 9-5M3 15l9 5 9-5',
    library: 'M3 7h6l2-3h9v15H3V7Zm0 2h17',
    plus: 'M12 5v14M5 12h14',
    importFile: 'M12 3v11m-4-4 4 4 4-4M4 14v5h16v-5',
    search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6',
    api: 'M12 3v18M3 12h18M5.5 5.5h13v13h-13z',
    enter: 'M4 12h14m-5-5 5 5-5 5',
    edit: 'm4 16 11-11 4 4L8 20H4v-4Zm9-9 4 4',
    project: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
    graph: 'M3 9h5v5H3zM16 3h5v5h-5zM16 16h5v5h-5zM8 11.5h4V5.5h4m-4 6v7h4',
    clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18Zm0 4v5l4 2',
    check: 'm5 12 4 4L19 6',
  };
  const nodeStyles = {
    brief: ['文本', '#6e91af'],
    skill: ['文本生成', '#8a81bc'],
    legacyText: ['文本生成', '#8a81bc'],
    legacyUnknown: ['原版节点', '#7996b1'],
    image: ['图片输入', '#4798a3'],
    generate: ['图片生成', '#5eaf9d'],
    result: ['详情输出', '#7996b1'],
    note: ['便签', '#bb9e60'],
    proof: ['分屏审稿', '#639a83'],
    artboard: ['画板', '#709cad'],
    compare: ['图像对比', '#7c8ab4'],
    batch: ['批量换衣', '#9a83b8'],
    videoAsset: ['视频', '#848daf'],
    video: ['视频生成', '#8c83ba'],
    audioAsset: ['音频', '#8e85a9'],
    audio: ['音频生成', '#947ca5'],
    runningHub: ['RunningHub', '#769c9f'],
    group: ['分组', '#9daebd'],
  };

  function el(tag, className, text) {
    const item = document.createElement(tag);
    if (className) item.className = className;
    if (text != null) item.textContent = text;
    return item;
  }

  function svg(tag, attributes) {
    const item = document.createElementNS(svgNS, tag);
    for (const [name, val] of Object.entries(attributes)) item.setAttribute(name, val);
    return item;
  }

  function icon(name) {
    const picture = svg('svg', { viewBox: '0 0 24 24', class: 'ph-icon', 'aria-hidden': 'true' });
    picture.append(svg('path', { d: symbols[name] }));
    return picture;
  }

  function action(label, glyph, className, fn, iconOnly = false) {
    const item = el('button', 'ph-action ' + className);
    item.type = 'button';
    if (glyph) item.append(icon(glyph));
    if (iconOnly) {
      item.setAttribute('aria-label', label);
      item.title = label;
    } else item.append(document.createTextNode(label));
    item.addEventListener('click', fn);
    return item;
  }

  function formatDate(value, withTime = false) {
    if (value == null || value === '') return '—';
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return '—';
    const parts = new Intl.DateTimeFormat('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      ...(withTime ? { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } : {}),
    });
    return parts.format(date);
  }

  function count(value) {
    return Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
  }

  function lastOpenText(project) {
    const opened = new Date(project.lastOpenedAt).getTime();
    const created = new Date(project.createdAt).getTime();
    if (!(opened > 0) || opened === created) return '暂无打开记录';
    return formatDate(project.lastOpenedAt, true);
  }

  function nameOf(project) {
    return String(project.name || '未命名项目');
  }

  function preview(project) {
    const frame = el('div', 'ph-preview');
    const nodes = new Map();
    for (const node of project.preview?.nodes || []) {
      if (!node || node.id == null || !Number.isFinite(node.x) || !Number.isFinite(node.y)) continue;
      nodes.set(node.id, {
        ...node,
        w: node.w > 0 && Number.isFinite(node.w) ? node.w : 280,
        h: node.h > 0 && Number.isFinite(node.h) ? node.h : 180,
      });
    }
    if (!nodes.size) {
      frame.append(el('span', 'ph-empty-cover', count(project.nodeCount) ? '暂无预览' : '空画布'));
      return frame;
    }
    const all = [...nodes.values()];
    const left = Math.min(...all.map((n) => n.x)),
      top = Math.min(...all.map((n) => n.y));
    const right = Math.max(...all.map((n) => n.x + n.w)),
      bottom = Math.max(...all.map((n) => n.y + n.h));
    const pad = Math.max(16, Math.max(right - left, bottom - top) * 0.055);
    const chart = svg('svg', {
      viewBox: [left - pad, top - pad, right - left + 2 * pad, bottom - top + 2 * pad].join(' '),
      preserveAspectRatio: 'xMidYMid meet',
      role: 'img',
      'aria-label': nameOf(project) + '的节点连线预览',
    });
    for (const n of all.filter((item) => item.kind === 'group')) {
      chart.append(
        svg('rect', {
          x: n.x,
          y: n.y,
          width: n.w,
          height: n.h,
          rx: 8,
          fill: '#cee1e7',
          'fill-opacity': '.45',
          stroke: '#adcad4',
          'stroke-width': 2,
        }),
      );
    }
    for (const edge of project.preview?.edges || []) {
      const a = nodes.get(edge?.source),
        b = nodes.get(edge?.target);
      if (!a || !b) continue;
      const x = a.x + a.w,
        y = a.y + a.h / 2,
        endX = b.x,
        endY = b.y + b.h / 2;
      const bend = Math.max(16, Math.abs(endX - x) * 0.46);
      chart.append(
        svg('path', {
          d:
            'M ' +
            x +
            ' ' +
            y +
            ' C ' +
            (x + bend) +
            ' ' +
            y +
            ', ' +
            (endX - bend) +
            ' ' +
            endY +
            ', ' +
            endX +
            ' ' +
            endY,
          fill: 'none',
          stroke: '#93b8c9',
          'stroke-width': '1.25',
          'vector-effect': 'non-scaling-stroke',
        }),
      );
    }
    for (const n of all.filter((item) => item.kind !== 'group')) {
      const [label, color] = nodeStyles[n.kind] || ['节点', '#879cad'];
      const size = Math.min(n.w * 0.1, n.h * 0.19, 28);
      const group = svg('g', { transform: 'translate(' + n.x + ' ' + n.y + ')' });
      group.append(
        svg('rect', {
          width: n.w,
          height: n.h,
          rx: Math.min(9, n.h * 0.1),
          fill: '#f5fafc',
          stroke: '#a7c2d0',
          'stroke-width': '1',
          'vector-effect': 'non-scaling-stroke',
        }),
      );
      group.append(
        svg('rect', {
          x: size * 0.55,
          y: size * 0.65,
          width: size * 0.75,
          height: size * 0.75,
          rx: size * 0.18,
          fill: color,
        }),
      );
      const caption = svg('text', {
        x: size * 1.6,
        y: size * 1.3,
        fill: '#4b6c7b',
        'font-size': size * 0.81,
      });
      caption.textContent = label;
      group.append(caption);
      chart.append(group);
    }
    frame.append(chart);
    return frame;
  }

  function metric(label, value, glyph) {
    const box = el('div', 'ph-metric');
    const name = el('span', 'ph-metric-name');
    if (glyph) name.append(icon(glyph));
    name.append(document.createTextNode(label));
    box.append(name, el('strong', '', value));
    return box;
  }

  function showForm(root, options, project) {
    if (root.querySelector('dialog[open]')) return;
    const edit = !!project;
    const dialog = el('dialog', 'ph-dialog');
    dialog.setAttribute('aria-label', edit ? '编辑项目' : '新建项目');
    const form = el('form');
    const heading = el('h2', '', edit ? '编辑项目' : '新建项目');
    const label = el('label', '', '项目名称');
    const input = el('input');
    input.name = 'projectName';
    input.required = true;
    input.maxLength = 80;
    input.autocomplete = 'off';
    input.placeholder = '输入项目名称';
    input.value = edit ? nameOf(project) : '';
    label.append(input);
    const error = el('p', 'ph-form-error');
    error.setAttribute('role', 'alert');
    const controls = el('div', 'ph-form-actions');
    const cancel = action('取消', null, 'ph-neutral', () => dialog.close());
    const submit = el('button', 'ph-action ph-blue', edit ? '保存修改' : '新建项目');
    submit.type = 'submit';
    controls.append(cancel, submit);
    form.append(heading, label, error, controls);
    dialog.append(form);
    root.append(dialog);
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (submit.disabled) return;
      const name = input.value.trim();
      if (!name) {
        error.textContent = '请输入项目名称。';
        input.focus();
        return;
      }
      submit.disabled = true;
      try {
        if (!edit) local.get(root).query = '';
        const saved = await (edit ? options.onRename(project.id, name) : options.onCreate(name));
        if (saved !== false && dialog.isConnected) dialog.close();
      } catch (failure) {
        error.textContent = failure?.message || '保存失败，请重试。';
      } finally {
        submit.disabled = false;
      }
    });
    dialog.showModal();
    input.focus();
    input.select();
  }

  function paintImport(root, state) {
    const busy = state?.phase === 'loading';
    for (const button of root.querySelectorAll('[data-import-project]')) {
      button.disabled = busy;
    }
    const feedback = root.querySelector('.ph-import-feedback');
    if (!feedback) return;
    feedback.hidden = !state;
    feedback.dataset.phase = state?.phase || '';
    feedback.querySelector('progress').hidden = !busy;
    feedback.querySelector('.ph-import-message').textContent = state?.message || '';
    feedback.querySelector('button').hidden = busy;
  }

  function importControls(root, options, session) {
    const picker = el('input', 'ph-import-picker');
    picker.type = 'file';
    picker.accept = '.xiaoyang';
    picker.hidden = true;
    picker.setAttribute('aria-label', '选择本地 .xiaoyang 项目文件');
    const feedback = el('div', 'ph-import-feedback');
    feedback.hidden = true;
    const progress = el('progress');
    progress.setAttribute('aria-label', '项目导入中');
    const message = el('span', 'ph-import-message');
    message.setAttribute('role', 'status');
    message.setAttribute('aria-live', 'polite');
    const dismiss = action('关闭导入提示', null, 'ph-import-dismiss', () => {
      session.fileImport = null;
      paintImport(root, null);
    });
    dismiss.setAttribute('aria-label', '关闭导入提示');
    dismiss.textContent = '关闭';
    feedback.append(progress, message, dismiss);
    function setStatus(phase, value) {
      session.fileImport = { phase, message: value };
      paintImport(root, session.fileImport);
    }
    picker.addEventListener('change', async () => {
      const file = picker.files[0];
      picker.value = '';
      if (!file || session.fileImport?.phase === 'loading') return;
      setStatus('loading', '正在导入「' + file.name + '」…');
      try {
        if (typeof options.onImport !== 'function') throw Error('项目导入服务尚未就绪，请刷新后重试。');
        const saved = await options.onImport(file);
        if (saved === false) throw Error('项目没有保存成功，请重试。');
        const search = root.querySelector('.ph-search input');
        if (search && session.query) {
          search.value = '';
          search.dispatchEvent(new Event('input', { bubbles: true }));
        }
        setStatus('done', '已导入「' + file.name + '」');
      } catch (error) {
        const reason = typeof error === 'string' ? error : error?.message;
        setStatus('error', '导入「' + file.name + '」失败。' + (reason || '请检查文件后重试。'));
      }
    });
    function openPicker() {
      if (session.fileImport?.phase !== 'loading') picker.click();
    }
    function trigger(className, iconOnly = false) {
      const item = action('导入项目', 'importFile', className, openPicker, iconOnly);
      item.dataset.importProject = '';
      item.title = '导入项目（.xiaoyang）';
      return item;
    }
    return { picker, feedback, trigger };
  }

  function render(root, options) {
    const projects = Array.isArray(options.projects) ? options.projects : [];
    if (!local.has(root)) local.set(root, { query: '' });
    const session = local.get(root);
    if (options.resetSearch) session.query = '';
    const importer = importControls(root, options, session);
    const oldScroll = root.querySelector('.ph-projects')?.scrollTop || 0;
    const previous = root.contains(document.activeElement) ? document.activeElement : null;
    const create = () => showForm(root, options, null);
    const shell = el('div', 'ph-shell');
    const rail = el('nav', 'ph-rail');
    rail.setAttribute('aria-label', '项目工具');
    const mark = el('div', 'ph-brand');
    mark.title = 'AU画布';
    mark.append(icon('brand'));
    const brand = el('div', 'ph-brand-name');
    brand.append(mark, el('span', '', mark.title));
    const home = action(
      '项目库',
      'library',
      'ph-rail-button ph-current',
      () => {
        query.value = session.query = '';
        display();
        center.scrollTo({ top: 0 });
      },
      true,
    );
    home.setAttribute('aria-current', 'page');
    rail.append(
      brand,
      home,
      action('新建项目', 'plus', 'ph-rail-button', create, true),
      importer.trigger('ph-rail-button', true),
      action(
        '搜索项目',
        'search',
        'ph-rail-button',
        () => {
          query.focus();
          query.select();
        },
        true,
      ),
      el('span', 'ph-rail-spacer'),
      action(
        'API 配置',
        'api',
        'ph-rail-button',
        () => {
          if (typeof window.AUOpenAPISettings === 'function') {
            window.AUOpenAPISettings('text');
            return;
          }
          window.dispatchEvent(new CustomEvent('au-open-api-settings', { detail: { kind: 'text' } }));
        },
        true,
      ),
    );

    const center = el('main', 'ph-center');
    const head = el('header', 'ph-head');
    const intro = el('div', 'ph-intro');
    intro.append(el('h1', '', '项目库'), el('p', '', '选择一个画布继续创作，或从这里开始新的工作。'));
    const controls = el('div', 'ph-head-actions');
    const search = el('label', 'ph-search');
    const query = el('input');
    query.type = 'search';
    query.placeholder = '搜索项目…';
    query.setAttribute('aria-label', '搜索项目');
    query.value = session.query;
    search.append(icon('search'), query);
    controls.append(
      search,
      importer.trigger('ph-neutral ph-import-action'),
      action('新建项目', 'plus', 'ph-blue', create),
    );
    head.append(intro, controls);
    const stats = el('div', 'ph-stats');
    const latest = projects.reduce((date, project) => {
      const value = new Date(project.updatedAt).getTime();
      return Number.isFinite(value) && value > date ? value : date;
    }, 0);
    stats.append(
      metric('本地项目', projects.length, 'project'),
      metric(
        '节点合计',
        projects.reduce((sum, item) => sum + count(item.nodeCount), 0),
        'graph',
      ),
      metric('最近更新', latest ? formatDate(latest) : '—', 'clock'),
    );
    const grid = el('section', 'ph-projects');
    grid.setAttribute('aria-label', '项目列表');
    const aside = el('aside', 'ph-detail');
    aside.setAttribute('aria-label', '项目详情');
    center.append(head, importer.picker, importer.feedback, stats, grid);
    shell.append(rail, center, aside);
    root.replaceChildren(shell);
    paintImport(root, session.fileImport);

    function display() {
      const term = session.query.trim().toLocaleLowerCase();
      const matching = projects.filter((p) => nameOf(p).toLocaleLowerCase().includes(term));
      const active =
        matching.find((p) => p.id === options.selectedId) ||
        (!options.selectedId && !term ? matching[0] : null);
      grid.replaceChildren();
      for (const project of matching) {
        const isActive = active?.id === project.id;
        const card = el('article', 'ph-card' + (isActive ? ' ph-selected' : ''));
        const select = el('button', 'ph-select');
        select.type = 'button';
        select.dataset.projectId = project.id;
        select.setAttribute('aria-label', '选择项目 ' + nameOf(project));
        select.setAttribute('aria-pressed', String(isActive));
        select.addEventListener('click', () => options.onSelect(project.id));
        const details = el('div', 'ph-card-content');
        const title = el('div', 'ph-card-title');
        title.append(el('strong', '', nameOf(project)));
        if (isActive) title.append(el('span', 'ph-selected-label', '已选'));
        const facts = el('div', 'ph-facts');
        for (const [label, value] of [
          ['节点', project.nodeCount],
          ['连接', project.edgeCount],
          ['素材', project.assetCount],
        ]) {
          facts.append(el('span', '', count(value) + ' ' + label));
        }
        details.append(
          title,
          el('span', 'ph-updated', '更新于 ' + formatDate(project.updatedAt, true)),
          facts,
        );
        select.append(preview(project), details);
        const cardActions = el('div', 'ph-card-actions');
        cardActions.append(
          action('进入', 'enter', 'ph-enter-small', () => options.onEnter(project.id)),
          action(
            '编辑项目 ' + nameOf(project),
            'edit',
            'ph-edit',
            () => showForm(root, options, project),
            true,
          ),
        );
        card.append(select, cardActions);
        grid.append(card);
      }
      if (!matching.length) {
        const empty = el('div', 'ph-empty');
        empty.append(
          icon(term ? 'search' : 'library'),
          el('strong', '', term ? '没有匹配的项目' : '还没有本地项目'),
        );
        empty.append(
          term
            ? action('清除搜索', null, 'ph-neutral', () => {
                query.value = session.query = '';
                display();
                query.focus();
              })
            : action('新建项目', 'plus', 'ph-blue', create),
        );
        grid.append(empty);
      }
      aside.replaceChildren(el('p', 'ph-detail-kicker', '项目详情'));
      if (!active) {
        aside.append(
          el('p', 'ph-detail-empty', matching.length ? '选择一个项目查看详情。' : '暂无选中项目。'),
        );
        return;
      }
      const detailTitle = el('h2', '', nameOf(active));
      const enter = action('进入工作台', 'enter', 'ph-enter', () => options.onEnter(active.id));
      const numbers = el('div', 'ph-detail-metrics');
      numbers.append(
        metric('节点', count(active.nodeCount)),
        metric('连接', count(active.edgeCount)),
        metric(active.importInfo ? '素材节点' : '素材', count(active.assetCount)),
      );
      const dates = el('dl', 'ph-dates');
      for (const [key, val] of [
        ['最近打开', active.lastOpenedAt],
        ['最近更新', active.updatedAt],
        ['创建时间', active.createdAt],
      ]) {
        if (key !== '最近打开' && !val) continue;
        dates.append(
          el('dt', '', key),
          el('dd', '', key === '最近打开' ? lastOpenText(active) : formatDate(val, true)),
        );
      }
      if (active.importInfo) {
        dates.append(
          el('dt', '', '导入文件'),
          el('dd', '', active.importInfo.fileName),
          el('dt', '', '包内素材文件'),
          el('dd', '', active.importInfo.resolvedAssets + ' / ' + active.importInfo.assetFiles),
        );
        for (const warning of active.importInfo.warnings || []) dates.append(el('dd', '', warning));
      }
      aside.append(
        detailTitle,
        preview(active),
        enter,
        numbers,
        dates,
        action('编辑项目', 'edit', 'ph-detail-edit', () => showForm(root, options, active)),
      );
    }
    query.addEventListener('input', () => {
      session.query = query.value;
      display();
    });
    display();
    grid.scrollTop = oldScroll;
    if (previous?.classList.contains('ph-select')) {
      [...grid.querySelectorAll('.ph-select')]
        .find((b) => b.dataset.projectId === previous.dataset.projectId)
        ?.focus({ preventScroll: true });
    }
  }

  window.ProjectHome = { render };
})();
