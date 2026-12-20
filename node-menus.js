(() => {
  'use strict';

  const groups = {
    rail: [
      ['内容', ['brief', 'skill', 'note']],
      ['图像', ['image', 'generate', 'upload', 'batch', 'compare', 'artboard']],
      ['视频与音频', ['videoAsset', 'audioAsset', 'video', 'audio']],
      ['工作流', ['runningHub']],
    ],
    blank: [
      ['添加节点', ['skill', 'generate', 'video', 'audio', 'image', 'runningHub', 'batch', 'compare']],
      ['内容节点', ['videoAsset', 'audioAsset', 'brief', 'artboard', 'note']],
    ],
    input: [
      ['创建输入节点', ['skill', 'brief', 'generate', 'runningHub', 'video', 'audio', 'compare', 'artboard']],
    ],
    output: [
      [
        '引用该节点生成',
        ['skill', 'brief', 'generate', 'runningHub', 'video', 'audio', 'compare', 'artboard'],
      ],
    ],
  };

  const labels = {
    brief: '文本',
    skill: '文本生成',
    note: '便签',
    image: '图片输入',
    generate: '图片生成',
    upload: '上传图片',
    batch: '批量换衣',
    compare: '图像对比',
    artboard: '画板',
    videoAsset: '视频',
    audioAsset: '音频',
    video: '视频生成',
    audio: '音频生成',
    runningHub: 'RunningHub',
  };

  const connectionHints = {
    skill: '脚本、广告词、品牌文案',
    brief: '手动输入，不调用模型',
    runningHub: '调用 AI 应用工作流',
    compare: '对比多张生成结果',
    artboard: '在画布里编辑并输出 PNG',
  };

  // Small single-stroke glyphs for menu choices. Each path uses a 24 × 24 viewBox.
  const glyphs = {
    brief: 'M4 7V5h16v2M12 5v14m-3 0h6',
    skill: 'M3 5h11M3 10h7M3 15h5m8-10 1.5 4.5L22 11l-4.5 1.5L16 17l-1.5-4.5L10 11l4.5-1.5z',
    note: 'M5 3h14v12l-5 5H5z M14 20v-5h5M8 8h8m-8 3h5',
    image: 'M3 4h18v16H3z M4 17l5-6 4 4 3-4 5 6M14 8h.01',
    generate: 'M11 4H3v16h18v-8M4 17l5-6 5 5 3-3 4 4M17 2l1.2 3.8L22 7l-3.8 1.2L17 12l-1.2-3.8L12 7l3.8-1.2z',
    upload: 'M12 16V3M7 8l5-5 5 5M4 15v5h16v-5',
    batch: 'M7 4l-5 4 3 4 2-2v10h10V10l2 2 3-4-5-4-2 1a3.5 3.5 0 0 1-6 0z',
    compare: 'M3 5h18v14H3z M12 2v20M5 15l3-4 3 4m3-2 2-3 3 5',
    artboard: 'M5 2v17h17M2 5h17v17M8 8h8v8H8z',
    videoAsset: 'M3 5h18v14H3z M10 9l5 3-5 3z',
    audioAsset: 'M8 17V6l11-2v11m-11 2a2.5 2.5 0 1 1-2.5-2.5H8m11 .5a2.5 2.5 0 1 1-2.5-2.5H19',
    video: 'M12 7H3v12h13v-5l5 3v-7l-5 3V9M17 2v6m-3-3h6',
    audio: 'M3 11v3m4-7v11m4-15v18m4-11v6m4-7v4m0-11v4m-2-2h4',
    runningHub: 'M3 9h6v6H3z M15 2h6v6h-6z M15 16h6v6h-6z M9 12h3V5h3m-3 7v7h3',
  };

  const svgNS = 'http://www.w3.org/2000/svg';
  let current = null;

  function menuIcon(kind) {
    const icon = document.createElement('span');
    icon.className = 'nm-icon';
    icon.setAttribute('aria-hidden', 'true');
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    const path = document.createElementNS(svgNS, 'path');
    path.setAttribute('d', glyphs[kind]);
    svg.append(path);
    icon.append(svg);
    return icon;
  }

  function makeItem(kind, mode) {
    const button = document.createElement('button');
    button.className = 'nm-item';
    button.type = 'button';
    button.tabIndex = -1;
    button.dataset.kind = kind;
    button.setAttribute('role', 'menuitem');
    const name = mode === 'rail' && kind === 'compare' ? '图片对比' : labels[kind];
    button.setAttribute('aria-label', name);
    const text = document.createElement('span');
    text.className = 'nm-label';
    text.textContent = name;
    if ((mode === 'input' || mode === 'output') && connectionHints[kind]) {
      const hint = document.createElement('small');
      hint.textContent = connectionHints[kind];
      text.append(hint);
    }
    button.append(menuIcon(kind), text);
    return button;
  }

  function positionMenu() {
    if (!current) return;
    const { panel, x, y } = current;
    const inset = 7;
    const view = window.visualViewport;
    const left = view?.offsetLeft || 0;
    const top = view?.offsetTop || 0;
    const width = view?.width || document.documentElement.clientWidth;
    const height = view?.height || document.documentElement.clientHeight;
    panel.style.maxWidth = Math.max(1, width - 2 * inset) + 'px';
    panel.style.maxHeight = Math.max(1, height - 2 * inset) + 'px';
    panel.style.left = Math.max(left + inset, Math.min(x, left + width - panel.offsetWidth - inset)) + 'px';
    panel.style.top = Math.max(top + inset, Math.min(y, top + height - panel.offsetHeight - inset)) + 'px';
  }

  function dismiss(restoreFocus) {
    if (!current) return;
    const { panel, anchor, events } = current;
    const hadFocus = panel.contains(document.activeElement);
    current = null;
    events.abort();
    panel.remove();
    if (restoreFocus && hadFocus) {
      const target =
        anchor?.isConnected && anchor !== document.body ? anchor : document.querySelector('#board');
      target?.focus({ preventScroll: true });
    }
  }

  function open({ mode, x, y, onChoose, focusFirst = true }) {
    if (!Object.hasOwn(groups, mode) || typeof onChoose !== 'function') return;
    const anchor = current?.anchor || document.activeElement;
    dismiss(false);
    const panel = document.createElement('div');
    panel.className = 'node-picker nm-' + mode;
    panel.dataset.mode = mode;
    panel.setAttribute('role', 'menu');
    panel.setAttribute('aria-label', mode === 'rail' ? '创建节点' : groups[mode][0][0]);
    const events = new AbortController();
    const { signal } = events;
    current = { panel, anchor, events, x: Number.isFinite(x) ? x : 0, y: Number.isFinite(y) ? y : 0 };
    for (const [heading, kinds] of groups[mode]) {
      const section = document.createElement('div');
      section.className = 'nm-group';
      section.setAttribute('role', 'group');
      section.setAttribute('aria-label', heading);
      const title = document.createElement('div');
      title.className = 'nm-heading';
      title.textContent = heading;
      section.append(title, ...kinds.map((kind) => makeItem(kind, mode)));
      panel.append(section);
    }
    document.body.append(panel);
    positionMenu();
    const items = [...panel.querySelectorAll('.nm-item')];
    function focusItem(item) {
      items.forEach((other) => {
        other.tabIndex = other === item ? 0 : -1;
      });
      item.focus({ preventScroll: true });
      item.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    function choose(item) {
      const kind = item.dataset.kind;
      dismiss(true);
      onChoose(kind);
      if (document.activeElement === document.body)
        document.querySelector('#board')?.focus({ preventScroll: true });
    }
    panel.addEventListener('click', (event) => {
      const item = event.target.closest('.nm-item');
      if (item) choose(item);
    });
    panel.addEventListener('keydown', (event) => {
      const index = items.indexOf(document.activeElement);
      switch (event.key) {
        case 'ArrowDown':
          focusItem(items[(index + 1) % items.length]);
          break;
        case 'ArrowUp':
          focusItem(items[(index - 1 + items.length) % items.length]);
          break;
        case 'Home':
          focusItem(items[0]);
          break;
        case 'End':
          focusItem(items[items.length - 1]);
          break;
        case 'Enter':
        case ' ':
          if (index >= 0) choose(items[index]);
          break;
        case 'Escape':
          dismiss(true);
          break;
        case 'Tab':
          dismiss(true);
          event.stopPropagation();
          return;
        default:
          event.stopPropagation();
          return;
      }
      event.preventDefault();
      event.stopPropagation();
    });
    document.addEventListener(
      'keydown',
      (event) => {
        if (event.key === 'Escape' && !panel.contains(event.target)) {
          dismiss(false);
          event.preventDefault();
        }
      },
      { signal },
    );
    if (mode === 'rail' && !focusFirst) {
      let timer;
      const leave = () => {
        timer = setTimeout(() => {
          if (
            current?.panel === panel &&
            !panel.matches(':hover') &&
            !document.querySelector('#add')?.matches(':hover') &&
            !panel.contains(document.activeElement)
          )
            dismiss(false);
        }, 180);
      };
      const stay = () => clearTimeout(timer);
      document.querySelector('#add')?.addEventListener('pointerleave', leave, { signal });
      panel.addEventListener('pointerenter', stay, { signal });
      panel.addEventListener('pointerleave', leave, { signal });
      signal.addEventListener('abort', stay, { once: true });
    }
    document.addEventListener(
      'pointerdown',
      (event) => {
        if (!panel.contains(event.target)) dismiss(false);
      },
      { capture: true, signal },
    );
    window.addEventListener('resize', positionMenu, { signal });
    window.visualViewport?.addEventListener('resize', positionMenu, { signal });
    window.visualViewport?.addEventListener('scroll', positionMenu, { signal });
    if (focusFirst) focusItem(items[0]);
    else items[0].tabIndex = 0;
  }

  window.NodeMenus = { open, close: () => dismiss(true), isOpen: () => current !== null };
})();
