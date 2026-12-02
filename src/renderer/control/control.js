'use strict';

(() => {
  const api = window.api;
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const ICONS = {
    locate:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="7"></circle><circle cx="12" cy="12" r="2.5"></circle><path d="M12 2v3M12 19v3M2 12h3M19 12h3"></path></svg>',
    lock:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4.5" y="11" width="15" height="9.5" rx="2.5"></rect><path d="M8 11V8a4 4 0 0 1 8 0v3"></path></svg>',
    unlock:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4.5" y="11" width="15" height="9.5" rx="2.5"></rect><path d="M8 11V8a4 4 0 0 1 7.7-1.5"></path></svg>',
    trash:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16"></path><path d="M10 11v6M14 11v6"></path><path d="M6 7l1 12.2A2 2 0 0 0 9 21h6a2 2 0 0 0 2-1.8L18 7"></path><path d="M9 7V4.8A1.8 1.8 0 0 1 10.8 3h2.4A1.8 1.8 0 0 1 15 4.8V7"></path></svg>',
  };

  let S = null;
  let APP = null;
  let selectedId = '';
  let pendingSelect = '';
  let fonts = [];
  let commonFonts = [];
  let fontsReady = false;
  let listSig = '';
  let textTimer = null;
  let toastTimer = null;

  /* ------------------------------ 小工具 ------------------------------ */

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (ch) => {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function cssFont(name) {
    return `'${String(name || '').replace(/['"\\\n\r]/g, '')}', sans-serif`;
  }

  function fmt(value) {
    return String(Number(value));
  }

  function currentBox() {
    return S ? S.boxes.find((box) => box.id === selectedId) || null : null;
  }

  function boxLabel(box) {
    const line = (box.text || '')
      .split('\n')
      .map((item) => item.trim())
      .find(Boolean);
    return line ? line.slice(0, 40) : '';
  }

  function displayLabel(box) {
    return boxLabel(box) || '空白文本框';
  }

  function setValue(selector, value, mode) {
    const el = $(selector);
    if (!el) return;
    if (document.activeElement === el) {
      const type = el.type || el.tagName.toLowerCase();
      if (!['checkbox', 'range'].includes(type)) return;
    }
    if (mode === 'checked') el.checked = !!value;
    else if (el.value !== String(value)) el.value = value;
  }

  function setRange(selector, outputSelector, value, unit = '') {
    const el = $(selector);
    const out = $(outputSelector);
    if (out) out.textContent = `${value}${unit}`;
    if (!el) return;
    if (document.activeElement === el) return;
    if (Number(el.value) !== Number(value)) el.value = value;
  }

  function toast(message) {
    const el = $('#toast');
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 1900);
  }

  /* ------------------------------ 状态同步 ------------------------------ */

  function ensureSelection() {
    if (!S) return;
    if (pendingSelect && S.boxes.some((box) => box.id === pendingSelect)) {
      selectedId = pendingSelect;
      pendingSelect = '';
    }
    if (!S.boxes.some((box) => box.id === selectedId)) {
      selectedId = S.boxes.length ? S.boxes[0].id : '';
    }
  }

  function blurActiveEditor() {
    const el = document.activeElement;
    if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) el.blur();
  }

  function applyState(next) {
    const previous = selectedId;
    S = next;
    ensureSelection();
    if (selectedId !== previous) blurActiveEditor();
    renderAll();
  }

  function selectBox(id) {
    if (!id) return;
    selectedId = id;
    if (S && !S.boxes.some((box) => box.id === id)) pendingSelect = id;
    renderList();
    renderEditor();
  }

  function renderAll() {
    if (!S) return;
    renderVersion();
    renderList();
    renderEditor();
    syncAutoLaunch();
    syncAutoHideChrome();
    syncHotkeyHint();
  }

  function renderVersion() {
    APP = S.appInfo || APP;
    if (APP) $('#versionBadge').textContent = 'v' + APP.version;
  }

  function syncHotkeyHint() {
    if (!APP || !APP.hotkeys) return;
    const lines = [];
    if (APP.hotkeys.toggleLock) lines.push('Ctrl+Alt+L 锁定 / 解锁全部');
    if (APP.hotkeys.newBox) lines.push('Ctrl+Alt+N 新建文本框');
    lines.push('解锁也可以从托盘菜单操作');
    $('#hotkeyHint').innerHTML = lines.map(escapeHtml).join('<br>');
  }

  function syncAutoLaunch() {
    const el = $('#autoLaunch');
    if (!el || document.activeElement === el) return;
    el.checked = !!(S.settings && S.settings.autoLaunch);
  }

  function syncAutoHideChrome() {
    const el = $('#autoHideChrome');
    if (!el || document.activeElement === el) return;
    el.checked = !(S.settings && S.settings.autoHideChrome === false);
  }

  /* ------------------------------ 文本框列表 ------------------------------ */

  function listSignature() {
    const base = S.boxes
      .map((box) => [box.id, box.locked ? 1 : 0, box.alwaysOnTop ? 1 : 0, box.text].join(':'))
      .join('\u0001');
    return `${selectedId}\u0002${base}`;
  }

  function itemHtml(box) {
    const locked = !!box.locked;
    const meta = `${box.style.fontSize}px · ${Math.round(box.w)}×${Math.round(box.h)}${
      locked ? ' · 已锁定' : ''
    }`;
    const title = escapeHtml((box.text || '').trim().slice(0, 300) || '空白文本框');
    return `
      <li class="box-item${box.id === selectedId ? ' selected' : ''}${locked ? ' is-locked' : ''}" data-id="${box.id}" title="${title}">
        <div class="box-item-main">
          <div class="box-item-text">${escapeHtml(displayLabel(box))}</div>
          <div class="box-item-meta"><span class="dot"></span>${escapeHtml(meta)}</div>
        </div>
        <div class="box-item-actions">
          <button class="mini-btn" data-act="locate" title="在屏幕上定位">${ICONS.locate}</button>
          <button class="mini-btn" data-act="lock" title="${locked ? '解锁' : '锁定'}">${locked ? ICONS.unlock : ICONS.lock}</button>
          <button class="mini-btn danger" data-act="delete" title="删除">${ICONS.trash}</button>
        </div>
      </li>`;
  }

  function renderList() {
    if (!S) return;
    $('#boxCount').textContent = String(S.boxes.length);
    const sig = listSignature();
    if (sig === listSig) return;
    listSig = sig;
    $('#boxList').innerHTML = S.boxes.map(itemHtml).join('');
  }

  /* ------------------------------ 编辑器 ------------------------------ */

  function renderEditor() {
    if (!S) return;
    const box = currentBox();
    $('#editor').classList.toggle('hidden', !box);
    $('#emptyState').classList.toggle('hidden', !!box);
    if (!box) return;

    const st = box.style;
    $('#editorTitle').textContent = displayLabel(box);

    const pill = $('#lockPill');
    pill.textContent = box.locked ? '已锁定 · 鼠标穿透' : '可编辑';
    pill.classList.toggle('locked', !!box.locked);

    setValue('#fText', box.text);
    setRange('#rSize', '#sizeVal', st.fontSize, ' px');
    setValue('#fSize', st.fontSize);
    setRange('#rLineHeight', '#lineHeightVal', fmt(st.lineHeight));
    setRange('#rLetterSpacing', '#letterSpacingVal', st.letterSpacing, ' px');
    setValue('#fColor', st.color);
    setRange('#rTextAlpha', '#textAlphaVal', st.textOpacity, '%');

    $$('#styleSeg button').forEach((btn) => {
      btn.classList.toggle('active', !!st[btn.dataset.toggle]);
    });
    $$('#alignSeg button').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.align === st.align);
    });
    $$('#valignSeg button').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.valign === st.valign);
    });

    setValue('#fShadow', st.shadow, 'checked');
    setRange('#rShadow', '#shadowVal', st.shadowStrength, '%');
    $('#rShadow').disabled = !st.shadow;

    setValue('#fBgColor', st.bgColor);
    setRange('#rBgAlpha', '#bgAlphaVal', st.bgOpacity, '%');
    setRange('#rRadius', '#radiusVal', st.radius, ' px');
    setRange('#rPadding', '#paddingVal', st.padding, ' px');
    $('#rRadius').disabled = st.shape !== 'rect';
    $$('#shapeSeg button').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.shape === st.shape);
    });

    renderBgImage(box);

    setValue('#fX', box.x);
    setValue('#fY', box.y);
    setValue('#fW', box.w);
    setValue('#fH', box.h);

    setValue('#fLock', box.locked, 'checked');
    setValue('#fTop', box.alwaysOnTop, 'checked');

    renderFontButton(st.fontFamily);
  }

  function renderBgImage(box) {
    const st = box.style;
    const hasImage = !!st.bgImage;
    $('#cardBgImage').classList.toggle('no-image', !hasImage);

    const img = $('#bgThumbImg');
    if (hasImage) {
      if (img.getAttribute('src') !== st.bgImage) img.src = st.bgImage;
      img.classList.remove('hidden');
      $('.bg-thumb-empty').classList.add('hidden');
    } else {
      img.classList.add('hidden');
      img.removeAttribute('src');
      $('.bg-thumb-empty').classList.remove('hidden');
    }

    $('#btnClearBg').classList.toggle('hidden', !hasImage);
    $$('#fitSeg button').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.fit === st.bgImageFit);
    });

    const maxPan = hasImage ? Math.max(0, Math.floor((st.bgImageZoom - 100) / 2)) : 0;
    $('#rImgX').min = String(-maxPan);
    $('#rImgX').max = String(maxPan);
    $('#rImgY').min = String(-maxPan);
    $('#rImgY').max = String(maxPan);
    $('#rImgZoom').disabled = !hasImage;
    $('#rImgX').disabled = !hasImage || maxPan === 0;
    $('#rImgY').disabled = !hasImage || maxPan === 0;
    setRange('#rImgZoom', '#imgZoomVal', st.bgImageZoom, '%');
    setRange('#rImgX', '#imgXVal', st.bgImageOffsetX, '%');
    setRange('#rImgY', '#imgYVal', st.bgImageOffsetY, '%');

    setRange('#rImgAlpha', '#imgAlphaVal', st.bgImageOpacity, '%');
    $('#rImgAlpha').disabled = !hasImage;
  }

  function renderFontButton(family) {
    const span = $('#fontBtnText');
    const found = fonts.find((font) => font.name === family);
    span.textContent = found && found.zh ? `${found.zh} · ${found.name}` : family;
    span.style.fontFamily = cssFont(family);
    $('#fontBtn').dataset.family = family;
  }

  function renderFontOptions() {
    const list = $('#fontList');
    if (!fontsReady) {
      list.innerHTML = '<li class="font-empty">正在读取系统字体…</li>';
      return;
    }
    if (!fonts.length) {
      list.innerHTML = '<li class="font-empty">没有读取到系统字体</li>';
      return;
    }

    const query = $('#fontSearch').value.trim().toLowerCase();
    const current = currentBox() ? currentBox().style.fontFamily : '';
    const parts = [];

    const item = (font) => {
      const selected = font.name === current ? ' selected' : '';
      const zhPart = font.zh
        ? `<span class="font-item-en">${escapeHtml(font.name)}</span>`
        : '';
      return `<li class="font-item${selected}" data-font="${escapeHtml(font.name)}">
        <span class="font-item-name">${escapeHtml(font.zh || font.name)}${zhPart}</span>
        <span class="font-item-prev" style="font-family:${escapeHtml(cssFont(font.name))}">Aa 永</span>
      </li>`;
    };

    if (query) {
      const matched = fonts
        .filter((font) => {
          return (
            font.name.toLowerCase().includes(query) ||
            (font.zh && font.zh.toLowerCase().includes(query))
          );
        })
        .slice(0, 300);
      if (!matched.length) {
        parts.push('<li class="font-empty">没有找到这个字体</li>');
      } else {
        matched.forEach((font) => parts.push(item(font)));
      }
    } else {
      const commonSet = new Set(commonFonts.map((name) => name.toLowerCase()));
      const commonList = fonts.filter((font) => commonSet.has(font.name.toLowerCase()));
      const rest = fonts.filter((font) => !commonSet.has(font.name.toLowerCase()));

      parts.push('<li class="font-group">常用字体</li>');
      commonList.forEach((font) => parts.push(item(font)));
      if (rest.length) {
        parts.push(`<li class="font-group">全部字体（共 ${fonts.length} 个）</li>`);
        rest.slice(0, 500).forEach((font) => parts.push(item(font)));
      }
    }

    list.innerHTML = parts.join('');
    const selectedEl = list.querySelector('.font-item.selected');
    if (selectedEl) selectedEl.scrollIntoView({ block: 'nearest' });
  }

  /* ------------------------------ 字体面板定位 ------------------------------ */

  function openFontPop() {
    const btn = $('#fontBtn');
    const pop = $('#fontPop');
    const rect = btn.getBoundingClientRect();

    pop.classList.remove('hidden');
    pop.style.position = 'fixed';
    pop.style.left = rect.left + 'px';
    pop.style.width = rect.width + 'px';

    const below = window.innerHeight - rect.bottom - 18;
    if (below >= 220) {
      pop.style.top = rect.bottom + 6 + 'px';
      pop.style.bottom = 'auto';
      pop.style.maxHeight = Math.min(340, below) + 'px';
    } else {
      const above = rect.top - 18;
      pop.style.top = 'auto';
      pop.style.bottom = window.innerHeight - rect.top + 6 + 'px';
      pop.style.maxHeight = Math.max(180, Math.min(340, above)) + 'px';
    }

    $('#fontSearch').value = '';
    renderFontOptions();
    setTimeout(() => $('#fontSearch').focus(), 0);
  }

  function closeFontPop() {
    const pop = $('#fontPop');
    pop.classList.add('hidden');
    pop.style.position = '';
    pop.style.left = '';
    pop.style.top = '';
    pop.style.bottom = '';
    pop.style.width = '';
    pop.style.maxHeight = '';
  }

  /* ------------------------------ 更新辅助 ------------------------------ */

  function patch(fields) {
    const box = currentBox();
    if (!box) return Promise.resolve(false);
    return api.updateBox(box.id, fields);
  }

  function patchStyle(style) {
    return patch({ style });
  }

  /* ------------------------------ 事件绑定 ------------------------------ */

  async function createBoxFlow() {
    const id = await api.createBox();
    if (!id) return;
    pendingSelect = id;
    selectedId = id;
    ensureSelection();
    renderAll();
    toast('已创建文本框');
  }

  function bindTitlebar() {
    $('#btnMin').addEventListener('click', () => api.minimizeControl());
    $('#btnClose').addEventListener('click', () => api.hideControl());
  }

  function bindSidebar() {
    $('#btnNew').addEventListener('click', createBoxFlow);
    $('#btnEmptyNew').addEventListener('click', createBoxFlow);

    $('#boxList').addEventListener('click', async (event) => {
      const item = event.target.closest('.box-item');
      if (!item || !S) return;
      const id = item.dataset.id;
      const box = S.boxes.find((entry) => entry.id === id);
      if (!box) return;

      const actionBtn = event.target.closest('button[data-act]');
      if (!actionBtn) {
        selectBox(id);
        return;
      }

      event.stopPropagation();
      const action = actionBtn.dataset.act;

      if (action === 'locate') {
        api.flashBox(id);
        toast('闪烁的文本框就是它');
      } else if (action === 'lock') {
        const next = !box.locked;
        await api.updateBox(id, { locked: next });
        toast(next ? '已锁定，鼠标将穿透文本框' : '已解锁，可以继续编辑');
      } else if (action === 'delete') {
        if (confirm(`删除「${displayLabel(box)}」？`)) {
          await api.deleteBox(id);
          toast('已删除');
        }
      }
    });

    $('#autoLaunch').addEventListener('change', async (event) => {
      const enabled = event.target.checked;
      await api.setAutoLaunch(enabled);
      toast(enabled ? '已开启开机自启' : '已关闭开机自启');
    });

    $('#autoHideChrome').addEventListener('change', async (event) => {
      const enabled = event.target.checked;
      await api.setAutoHideChrome(enabled);
      toast(
        enabled
          ? '空闲 3 秒后自动隐藏边框和按钮'
          : '文本框边框和按钮将一直显示'
      );
    });

    $('#btnConfigDir').addEventListener('click', () => api.openConfigDir());
    $('#btnQuit').addEventListener('click', () => api.quit());
  }

  function bindText() {
    $('#fText').addEventListener('input', () => {
      const box = currentBox();
      if (!box) return;
      clearTimeout(textTimer);
      const value = $('#fText').value;
      textTimer = setTimeout(() => api.updateBox(box.id, { text: value }), 180);
    });
  }

  function bindFontPicker() {
    $('#fontBtn').addEventListener('click', () => {
      if ($('#fontPop').classList.contains('hidden')) openFontPop();
      else closeFontPop();
    });

    $('#fontSearch').addEventListener('input', renderFontOptions);

    $('#fontList').addEventListener('click', (event) => {
      const item = event.target.closest('.font-item');
      if (!item) return;
      patchStyle({ fontFamily: item.dataset.font });
      closeFontPop();
    });

    document.addEventListener('mousedown', (event) => {
      if (
        !$('#fontPop').classList.contains('hidden') &&
        !event.target.closest('.font-picker')
      ) {
        closeFontPop();
      }
    });

    $('.editor-scroll').addEventListener('scroll', () => {
      if (!$('#fontPop').classList.contains('hidden')) closeFontPop();
    });
  }

  function bindTypography() {
    $('#rSize').addEventListener('input', () => {
      const value = Number($('#rSize').value);
      $('#sizeVal').textContent = `${value} px`;
      setValue('#fSize', value);
      patchStyle({ fontSize: value });
    });

    $('#fSize').addEventListener('change', () => {
      if ($('#fSize').value.trim() === '') return;
      const raw = Number($('#fSize').value);
      if (!Number.isFinite(raw)) return;
      const value = Math.max(8, Math.min(400, Math.round(raw)));
      $('#fSize').value = value;
      patchStyle({ fontSize: value });
    });

    $('#rLineHeight').addEventListener('input', () => {
      const value = Number($('#rLineHeight').value);
      $('#lineHeightVal').textContent = fmt(value);
      patchStyle({ lineHeight: value });
    });

    $('#rLetterSpacing').addEventListener('input', () => {
      const value = Number($('#rLetterSpacing').value);
      $('#letterSpacingVal').textContent = `${value} px`;
      patchStyle({ letterSpacing: value });
    });

    $('#fColor').addEventListener('input', () => {
      patchStyle({ color: $('#fColor').value });
    });

    $('#rTextAlpha').addEventListener('input', () => {
      const value = Number($('#rTextAlpha').value);
      $('#textAlphaVal').textContent = `${value}%`;
      patchStyle({ textOpacity: value });
    });

    $('#styleSeg').addEventListener('click', (event) => {
      const btn = event.target.closest('button[data-toggle]');
      const box = currentBox();
      if (!btn || !box) return;
      const key = btn.dataset.toggle;
      patchStyle({ [key]: !box.style[key] });
    });

    $('#alignSeg').addEventListener('click', (event) => {
      const btn = event.target.closest('button[data-align]');
      if (btn) patchStyle({ align: btn.dataset.align });
    });

    $('#valignSeg').addEventListener('click', (event) => {
      const btn = event.target.closest('button[data-valign]');
      if (btn) patchStyle({ valign: btn.dataset.valign });
    });

    $('#fShadow').addEventListener('change', () => {
      patchStyle({ shadow: $('#fShadow').checked });
    });

    $('#rShadow').addEventListener('input', () => {
      const value = Number($('#rShadow').value);
      $('#shadowVal').textContent = `${value}%`;
      patchStyle({ shadowStrength: value });
    });
  }

  function bindBackground() {
    $('#fBgColor').addEventListener('input', () => {
      patchStyle({ bgColor: $('#fBgColor').value });
    });

    $('#rBgAlpha').addEventListener('input', () => {
      const value = Number($('#rBgAlpha').value);
      $('#bgAlphaVal').textContent = `${value}%`;
      patchStyle({ bgOpacity: value });
    });

    $('#rRadius').addEventListener('input', () => {
      const value = Number($('#rRadius').value);
      $('#radiusVal').textContent = `${value} px`;
      patchStyle({ radius: value });
    });

    $('#rPadding').addEventListener('input', () => {
      const value = Number($('#rPadding').value);
      $('#paddingVal').textContent = `${value} px`;
      patchStyle({ padding: value });
    });

    $('#shapeSeg').addEventListener('click', (event) => {
      const btn = event.target.closest('button[data-shape]');
      if (btn) patchStyle({ shape: btn.dataset.shape });
    });
  }

  function bindBackgroundImage() {
    $('#btnPickBg').addEventListener('click', async () => {
      const url = await api.pickImage();
      if (url) {
        await patchStyle({ bgImage: url });
        toast('背景图片已更新');
      }
    });

    $('#btnClearBg').addEventListener('click', () => {
      patchStyle({ bgImage: '' });
      toast('已移除背景图片');
    });

    $('#fitSeg').addEventListener('click', (event) => {
      const btn = event.target.closest('button[data-fit]');
      if (btn) patchStyle({ bgImageFit: btn.dataset.fit });
    });

    $('#rImgAlpha').addEventListener('input', () => {
      const value = Number($('#rImgAlpha').value);
      $('#imgAlphaVal').textContent = `${value}%`;
      patchStyle({ bgImageOpacity: value });
    });

    $('#rImgZoom').addEventListener('input', () => {
      const value = Number($('#rImgZoom').value);
      $('#imgZoomVal').textContent = `${value}%`;
      patchStyle({ bgImageZoom: value });
    });

    $('#rImgX').addEventListener('input', () => {
      const value = Number($('#rImgX').value);
      $('#imgXVal').textContent = `${value}%`;
      patchStyle({ bgImageOffsetX: value });
    });

    $('#rImgY').addEventListener('input', () => {
      const value = Number($('#rImgY').value);
      $('#imgYVal').textContent = `${value}%`;
      patchStyle({ bgImageOffsetY: value });
    });
  }

  function bindGeometry() {
    const fields = [
      ['#fX', 'x'],
      ['#fY', 'y'],
      ['#fW', 'w'],
      ['#fH', 'h'],
    ];
    fields.forEach(([selector, key]) => {
      $(selector).addEventListener('change', () => {
        const box = currentBox();
        if (!box) return;
        if ($(selector).value.trim() === '') return;
        const value = Math.round(Number($(selector).value));
        if (!Number.isFinite(value)) return;
        api.setBounds(box.id, { [key]: value });
      });
    });
  }

  function bindBehavior() {
    $('#fLock').addEventListener('change', () => {
      const box = currentBox();
      if (!box) return;
      const locked = $('#fLock').checked;
      api.updateBox(box.id, { locked });
      toast(locked ? '已锁定，鼠标将穿透这个文本框' : '已解锁');
    });

    $('#fTop').addEventListener('change', () => {
      const box = currentBox();
      if (!box) return;
      api.updateBox(box.id, { alwaysOnTop: $('#fTop').checked });
    });

    $('#btnLocate').addEventListener('click', () => {
      const box = currentBox();
      if (!box) return;
      api.flashBox(box.id);
      toast('闪烁的文本框就是它');
    });

    $('#btnReset').addEventListener('click', () => {
      const box = currentBox();
      if (!box) return;
      if (confirm('恢复默认样式？背景图片也会被移除。')) {
        api.updateBox(box.id, { resetStyle: true });
        toast('已恢复默认样式');
      }
    });

    $('#btnDelete').addEventListener('click', async () => {
      const box = currentBox();
      if (!box) return;
      if (confirm(`删除「${displayLabel(box)}」？`)) {
        await api.deleteBox(box.id);
        toast('已删除');
      }
    });
  }

  function bindKeyboard() {
    document.addEventListener('keydown', (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'n') {
        event.preventDefault();
        createBoxFlow();
      }
      if (event.key === 'Escape') closeFontPop();
    });
  }

  function bindStaticEvents() {
    bindTitlebar();
    bindSidebar();
    bindText();
    bindFontPicker();
    bindTypography();
    bindBackground();
    bindBackgroundImage();
    bindGeometry();
    bindBehavior();
    bindKeyboard();
  }

  /* ------------------------------ 启动 ------------------------------ */

  async function init() {
    api.onState(applyState);
    api.onSelectBox((id) => {
      pendingSelect = id;
      if (S) {
        ensureSelection();
        renderAll();
      }
    });

    bindStaticEvents();

    const [stateData, fontData] = await Promise.all([
      api.getState(),
      api.listFonts().catch(() => ({ fonts: [], common: [] })),
    ]);

    fonts = fontData.fonts || [];
    commonFonts = fontData.common || [];
    fontsReady = true;

    applyState(stateData);
  }

  document.addEventListener('DOMContentLoaded', init);
})();
