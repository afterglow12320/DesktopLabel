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
    eye:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z"></path><circle cx="12" cy="12" r="2.6"></circle></svg>',
    eyeOff:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18"></path><path d="M10.6 6.1A11.8 11.8 0 0 1 12 6c6.4 0 10 6 10 6a17.6 17.6 0 0 1-3.6 3.9"></path><path d="M6.2 6.4C3.4 8.1 2 12 2 12s3.6 6 10 6c1.8 0 3.4-.5 4.8-1.3"></path><circle cx="12" cy="12" r="2.6"></circle></svg>',
  };

  let S = null;
  let APP = null;
  let selectedId = '';
  let pendingSelect = '';
  let fonts = [];
  let commonFonts = [];
  let customFonts = [];
  let fontsReady = false;
  let fontFacesSig = '';
  let listSig = '';
  let presetSig = '';
  let scheduleSig = '';
  let scheduleStructureSig = '';
  let scheduleBoxId = '';
  let pendingRuleFocus = '';
  let textTimer = null;
  let contentTimer = null;
  let scheduleTimer = null;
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

  function quoteFamily(name) {
    return `'${String(name || '').replace(/['"\\\n\r]/g, '')}'`;
  }

  function ensureCustomFontFaces() {
    const list = Array.isArray(customFonts) ? customFonts : [];
    const sig = list.map((font) => `${font.family}|${font.url}`).join('\u0001');
    if (sig === fontFacesSig) return;
    fontFacesSig = sig;

    let style = document.getElementById('custom-font-faces');
    if (!style) {
      style = document.createElement('style');
      style.id = 'custom-font-faces';
      document.head.appendChild(style);
    }

    style.textContent = list
      .map(
        (font) =>
          `@font-face{font-family:${quoteFamily(font.family)};src:url(${JSON.stringify(
            font.url
          )});font-display:swap;}`
      )
      .join('\n');
  }

  function fmt(value) {
    return String(Number(value));
  }

  function formatBytes(bytes) {
    const value = Number(bytes);
    if (!Number.isFinite(value) || value <= 0) return '';
    if (value < 1024) return `${Math.round(value)} B`;
    if (value < 1024 * 1024) return `${Math.round(value / 1024)} KB`;
    return `${(value / 1024 / 1024).toFixed(1)} MB`;
  }

  function localDateKey(date = new Date()) {
    const pad = (value) => String(value).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  function makeRuleId() {
    return `rule-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }

  function rgba(hex, opacity = 100) {
    const match = /^#([0-9a-f]{6})$/i.exec(String(hex || ''));
    const value = match ? match[1] : '101418';
    const r = parseInt(value.slice(0, 2), 16);
    const g = parseInt(value.slice(2, 4), 16);
    const b = parseInt(value.slice(4, 6), 16);
    const a = Math.max(0, Math.min(1, Number(opacity) / 100));
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }

  function currentBox() {
    return S ? S.boxes.find((box) => box.id === selectedId) || null : null;
  }

  function boxLabel(box) {
    const line = String(box.displayText ?? box.text ?? '')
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
    if (Array.isArray(next.customFonts)) customFonts = next.customFonts;
    ensureCustomFontFaces();
    ensureSelection();
    if (selectedId !== previous) blurActiveEditor();
    renderAll();
    if (!$('#fontPop').classList.contains('hidden')) renderFontOptions();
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
    renderPresets();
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
      .map((box) =>
        [
          box.id,
          box.locked ? 1 : 0,
          box.visible === false ? 0 : 1,
          box.alwaysOnTop ? 1 : 0,
          box.content ? box.content.mode : 'static',
          box.displayText ?? box.text,
        ].join(':')
      )
      .join('\u0001');
    return `${selectedId}\u0002${base}`;
  }

  function itemHtml(box) {
    const locked = !!box.locked;
    const visible = box.visible !== false;
    const mode = box.content ? box.content.mode : 'static';
    const modeLabel = mode === 'date' ? ' · 日期' : mode === 'schedule' ? ' · 日程' : '';
    const meta = `${box.style.fontSize}px · ${Math.round(box.w)}×${Math.round(box.h)}${modeLabel}${
      locked ? ' · 已锁定' : ''
    }${visible ? '' : ' · 已隐藏'}`;
    const title = escapeHtml(
      String(box.displayText ?? box.text ?? '').trim().slice(0, 300) || '空白文本框'
    );
    return `
      <li class="box-item${box.id === selectedId ? ' selected' : ''}${locked ? ' is-locked' : ''}${
        visible ? '' : ' is-hidden'
      }" data-id="${box.id}" title="${title}">
        <div class="box-item-main">
          <div class="box-item-text">${escapeHtml(displayLabel(box))}</div>
          <div class="box-item-meta"><span class="dot"></span>${escapeHtml(meta)}</div>
        </div>
        <div class="box-item-actions">
          <button class="mini-btn" data-act="locate" title="在屏幕上定位" ${
            visible ? '' : 'disabled'
          }>${ICONS.locate}</button>
          <button class="mini-btn" data-act="visibility" title="${
            visible ? '隐藏文本框' : '显示文本框'
          }">${visible ? ICONS.eye : ICONS.eyeOff}</button>
          <button class="mini-btn" data-act="lock" title="${locked ? '解锁' : '锁定'}">${
            locked ? ICONS.unlock : ICONS.lock
          }</button>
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

  function presetSignature() {
    return JSON.stringify(S.presets || []) + '|' + (currentBox() ? '1' : '0');
  }

  function presetItemHtml(preset) {
    const st = preset.style || {};
    const thumbStyle = `background:${rgba(
      st.bgColor || '#101418',
      st.bgOpacity == null ? 40 : st.bgOpacity
    )};color:${rgba(st.color || '#ffffff', st.textOpacity == null ? 100 : st.textOpacity)};`;
    return `
      <li class="preset-item" data-id="${preset.id}" title="点击新建同款文本框">
        <span class="preset-thumb" style="${escapeHtml(thumbStyle)}">Aa</span>
        <span class="preset-main">
          <span class="preset-name">${escapeHtml(preset.name || '预设文本框')}</span>
          <span class="preset-meta">${Number(st.fontSize) || 24}px · ${Math.round(
            preset.w || 360
          )}×${Math.round(preset.h || 140)}</span>
        </span>
        <button class="mini-btn danger preset-delete" data-act="delete" title="删除预设">${ICONS.trash}</button>
      </li>`;
  }

  function renderPresets() {
    if (!S) return;
    const btn = $('#btnSavePreset');
    if (btn) btn.disabled = !currentBox();
    const sig = presetSignature();
    if (sig === presetSig) return;
    presetSig = sig;
    const list = $('#presetList');
    if (!list) return;
    const presets = S.presets || [];
    list.innerHTML = presets.length
      ? presets.map(presetItemHtml).join('')
      : '<li class="preset-empty">还没有预设<br>选中文本框后点「保存为预设」</li>';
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

    renderContent(box);
    setRange('#rSize', '#sizeVal', st.fontSize, ' px');
    setValue('#fSize', st.fontSize);
    setRange('#rLineHeight', '#lineHeightVal', fmt(st.lineHeight));
    setRange('#rLetterSpacing', '#letterSpacingVal', st.letterSpacing, ' px');
    setValue('#fColor', st.color);
    setRange('#rTextAlpha', '#textAlphaVal', st.textOpacity, '%');
    renderTextFill(st);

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

    setValue('#fVisible', box.visible !== false, 'checked');
    setValue('#fLock', box.locked, 'checked');
    setValue('#fTop', box.alwaysOnTop, 'checked');
    $('#btnLocate').disabled = box.visible === false;

    renderFontButton(st.fontFamily);
  }

  function contentOf(box) {
    return box && box.content
      ? box.content
      : { mode: 'static', dateTemplate: '', schedule: [] };
  }

  function renderContent(box) {
    const content = contentOf(box);
    const mode = content.mode || 'static';

    $$('#contentModeSeg button').forEach((button) => {
      button.classList.toggle('active', button.dataset.mode === mode);
    });

    $('#textField').classList.toggle('hidden', mode === 'date');
    $('#datePane').classList.toggle('hidden', mode !== 'date');
    $('#schedulePane').classList.toggle('hidden', mode !== 'schedule');
    $('#textFieldLabel').textContent =
      mode === 'schedule' ? '默认文案（没命中日程时显示）' : '文字内容';

    if (mode !== 'date') setValue('#fText', box.text);

    if (mode === 'date') {
      setValue('#fDateTemplate', content.dateTemplate || '');
      $('#datePreview').textContent = box.displayText || '（空白）';
    }

    if (mode === 'schedule') {
      $('#schedulePreview').textContent = box.displayText || '（空白）';
      renderSchedule(box, content);
    } else {
      scheduleSig = '';
      scheduleStructureSig = '';
    }
  }

  function scheduleRuleHtml(rule, index, total, active) {
    const start = escapeHtml(rule.start || '');
    const end = escapeHtml(rule.end || '');
    const text = escapeHtml(rule.text || '');
    return `
      <li class="schedule-rule${active ? ' is-active' : ''}" data-rule-id="${escapeHtml(
        rule.id || ''
      )}">
        <div class="rule-head">
          <span class="rule-index">${index + 1}</span>
          ${active ? '<span class="rule-active">今天生效</span>' : ''}
          <span class="rule-spacer"></span>
          <span class="rule-actions">
            <button class="mini-btn" data-act="up" title="上移" ${
              index === 0 ? 'disabled' : ''
            }>↑</button>
            <button class="mini-btn" data-act="down" title="下移" ${
              index === total - 1 ? 'disabled' : ''
            }>↓</button>
            <button class="mini-btn danger" data-act="delete" title="删除规则">${ICONS.trash}</button>
          </span>
        </div>
        <div class="rule-dates">
          <label>开始 <input type="date" data-field="start" value="${start}"></label>
          <label>结束 <input type="date" data-field="end" value="${end}"></label>
          <label class="rule-annual"><input type="checkbox" data-field="annual" ${
            rule.annual ? 'checked' : ''
          }> 每年重复</label>
        </div>
        <textarea data-field="text" rows="2" placeholder="这段时间显示的文案，可使用 {M} {d} 等日期变量">${text}</textarea>
      </li>`;
  }

  function renderSchedule(box, content) {
    const list = $('#scheduleList');
    if (!list) return;
    const rules = Array.isArray(content.schedule) ? content.schedule : [];
    const structure = `${box.id}\u0002${rules
      .map((rule) => [rule.id, rule.start, rule.end, rule.annual ? 1 : 0].join(':'))
      .join('|')}\u0002${box.activeRuleId || ''}`;
    const active = document.activeElement;
    if (
      active &&
      list.contains(active) &&
      active.tagName === 'TEXTAREA' &&
      scheduleBoxId === box.id &&
      structure === scheduleStructureSig
    ) {
      return;
    }

    const sig = `${box.id}\u0002${JSON.stringify(rules)}\u0002${box.activeRuleId || ''}`;
    if (sig === scheduleSig) return;
    scheduleSig = sig;
    scheduleStructureSig = structure;
    scheduleBoxId = box.id;

    if (!rules.length) {
      list.innerHTML =
        '<li class="schedule-empty">还没有日程规则。点击「添加规则」设置某一天或某段时间显示的文案。</li>';
      return;
    }

    list.innerHTML = rules
      .map((rule, index) =>
        scheduleRuleHtml(rule, index, rules.length, box.activeRuleId === rule.id)
      )
      .join('');

    if (pendingRuleFocus) {
      const target = list.querySelector(
        `[data-rule-id="${CSS.escape(pendingRuleFocus)}"] textarea[data-field="text"]`
      );
      pendingRuleFocus = '';
      if (target) target.focus();
    }
  }

  function gradientCss(style, opacity = 100) {
    const angle = Math.round(
      Math.max(0, Math.min(360, Number(style.gradientAngle) || 0))
    );
    const mid = Math.max(0, Math.min(100, Number(style.gradientMid) || 0));
    const soft = Math.max(
      0,
      Math.min(100, Number(style.gradientSoftness) || 0)
    );
    const half = soft / 2;
    const p1 = Math.max(0, Math.min(100, mid - half));
    const p2 = Math.max(0, Math.min(100, mid + half));
    const start = rgba(style.gradientStart || '#ffffff', opacity);
    const end = rgba(style.gradientEnd || '#000000', opacity);
    return `linear-gradient(${angle}deg, ${start} 0%, ${start} ${p1}%, ${end} ${p2}%, ${end} 100%)`;
  }

  function previewGradient(style) {
    const preview = $('#gradientPreview');
    if (preview) preview.style.backgroundImage = gradientCss(style, style.textOpacity);
  }

  function renderTextFill(style) {
    const gradient = style.textFill === 'gradient';
    $$('#textFillSeg button').forEach((button) => {
      button.classList.toggle('active', button.dataset.fill === (gradient ? 'gradient' : 'solid'));
    });
    $('#solidColorField').classList.toggle('hidden', gradient);
    $('#gradientPane').classList.toggle('hidden', !gradient);
    setValue('#fGradientStart', style.gradientStart);
    setValue('#fGradientEnd', style.gradientEnd);
    setRange('#rGradientAngle', '#gradientAngleVal', style.gradientAngle, '°');
    setRange('#rGradientMid', '#gradientMidVal', style.gradientMid, '%');
    setRange('#rGradientSoft', '#gradientSoftVal', style.gradientSoftness, '%');
    if (gradient) previewGradient(style);
  }

  function renderBgImage(box) {
    const st = box.style;
    const hasImage = !!st.bgImage;
    const info = st.bgImageInfo;
    const animated = !!(info && info.animated);
    $('#cardBgImage').classList.toggle('no-image', !hasImage);
    $('#bgThumb').classList.toggle('has-image', hasImage);

    const img = $('#bgThumbImg');
    const animatedTile = $('#bgThumbAnimated');
    if (hasImage && !animated) {
      if (img.getAttribute('src') !== st.bgImage) img.src = st.bgImage;
      img.classList.remove('hidden');
      $('.bg-thumb-empty').classList.add('hidden');
      animatedTile.classList.add('hidden');
    } else if (hasImage && animated) {
      img.classList.add('hidden');
      img.removeAttribute('src');
      $('.bg-thumb-empty').classList.add('hidden');
      animatedTile.classList.remove('hidden');
    } else {
      img.classList.add('hidden');
      img.removeAttribute('src');
      $('.bg-thumb-empty').classList.remove('hidden');
      animatedTile.classList.add('hidden');
    }

    const meta = $('#bgMeta');
    if (hasImage && info) {
      const parts = [];
      if (info.convertedFrom) {
        parts.push(
          `${String(info.convertedFrom).toUpperCase()} → ${String(info.format).toUpperCase()}`
        );
      } else if (info.format) {
        parts.push(String(info.format).toUpperCase());
      }
      if (info.lossless) parts.push('无损');
      if (info.width && info.height) parts.push(`${info.width}×${info.height}`);
      const size = formatBytes(info.bytes);
      if (size) parts.push(size);
      if (animated && info.frames > 1) parts.push(`${info.frames} 帧`);
      if (animated && info.durationMs > 0) {
        parts.push(`${(info.durationMs / 1000).toFixed(1)} 秒`);
      }
      $('#bgBadge').textContent = animated ? '动图' : '图片';
      $('#bgBadge').classList.toggle('animated', animated);
      $('#bgMetaText').textContent = parts.join(' · ');
      meta.classList.remove('hidden');
    } else {
      meta.classList.add('hidden');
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
    const custom = customFonts.find((font) => font.family === family);
    if (custom) {
      span.textContent = custom.name;
    } else {
      const found = fonts.find((font) => font.name === family);
      span.textContent = found && found.zh ? `${found.zh} · ${found.name}` : family;
    }
    span.style.fontFamily = cssFont(family);
    $('#fontBtn').dataset.family = family;
  }

  function renderFontOptions() {
    const list = $('#fontList');
    if (!fontsReady) {
      list.innerHTML = '<li class="font-empty">正在读取系统字体…</li>';
      return;
    }

    const query = $('#fontSearch').value.trim().toLowerCase();
    const current = currentBox() ? currentBox().style.fontFamily : '';
    const parts = [];

    const customItem = (font) => {
      const selected = font.family === current ? ' selected' : '';
      const isPreset = font.source === 'preset';
      const badge = isPreset ? '预设' : '导入';
      const badgeClass = isPreset ? 'preset' : 'imported';
      const metaName = isPreset ? font.fileName : font.originalName || '';
      const meta = metaName
        ? `<span class="font-item-en">${escapeHtml(metaName)}</span>`
        : '';
      const name = font.name || font.fileName || font.family;
      return `<li class="font-item${selected}" data-font="${escapeHtml(
        font.family
      )}" data-preview-font="${escapeHtml(font.family)}">
        <span class="font-item-name">${escapeHtml(
          name
        )}<span class="font-tag ${badgeClass}">${badge}</span>${meta}</span>
        <span class="font-item-prev">Aa 永</span>
      </li>`;
    };

    const systemItem = (font) => {
      const selected = font.name === current ? ' selected' : '';
      const zhPart = font.zh
        ? `<span class="font-item-en">${escapeHtml(font.name)}</span>`
        : '';
      return `<li class="font-item${selected}" data-font="${escapeHtml(font.name)}">
        <span class="font-item-name">${escapeHtml(font.zh || font.name)}${zhPart}</span>
        <span class="font-item-prev" style="font-family:${escapeHtml(
          cssFont(font.name)
        )}">Aa 永</span>
      </li>`;
    };

    const matchesCustom = (font) => {
      const values = [
        font.name,
        font.family,
        font.fileName,
        font.source === 'preset' ? '预设' : '导入',
      ];
      return values.some(
        (value) => value && String(value).toLowerCase().includes(query)
      );
    };

    const matchesSystem = (font) => {
      return (
        font.name.toLowerCase().includes(query) ||
        (font.zh && font.zh.toLowerCase().includes(query))
      );
    };

    if (query) {
      const customMatches = customFonts.filter(matchesCustom).slice(0, 100);
      const systemMatches = fonts.filter(matchesSystem).slice(0, 300);

      if (!customMatches.length && !systemMatches.length) {
        parts.push('<li class="font-empty">没有找到这个字体</li>');
      } else {
        if (customMatches.length) {
          parts.push('<li class="font-group">常用字体</li>');
          customMatches.forEach((font) => parts.push(customItem(font)));
        }
        if (systemMatches.length) {
          parts.push('<li class="font-group">系统字体</li>');
          systemMatches.forEach((font) => parts.push(systemItem(font)));
        }
      }
    } else {
      parts.push('<li class="font-group">常用字体（预设 / 导入）</li>');
      if (!customFonts.length) {
        parts.push(
          '<li class="font-empty">还没有预设或导入字体<br>点击面板中的「导入字体」添加 .ttf / .otf</li>'
        );
      } else {
        customFonts.forEach((font) => parts.push(customItem(font)));
      }

      if (fonts.length) {
        const commonSet = new Set(commonFonts.map((name) => name.toLowerCase()));
        const commonList = fonts.filter((font) => commonSet.has(font.name.toLowerCase()));
        const rest = fonts.filter((font) => !commonSet.has(font.name.toLowerCase()));

        parts.push('<li class="font-group">常用系统字体</li>');
        commonList.forEach((font) => parts.push(systemItem(font)));
        if (rest.length) {
          parts.push(`<li class="font-group">全部系统字体（共 ${fonts.length} 个）</li>`);
          rest.slice(0, 500).forEach((font) => parts.push(systemItem(font)));
        }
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

  function patchContent(content) {
    return patch({ content });
  }

  function cloneSchedule() {
    const content = contentOf(currentBox());
    return Array.isArray(content.schedule)
      ? content.schedule.map((rule) => ({ ...rule }))
      : [];
  }

  function scheduleFromDom() {
    const rules = cloneSchedule();
    const list = $('#scheduleList');
    if (!list) return rules;

    $$('.schedule-rule', list).forEach((item) => {
      const rule = rules.find((entry) => entry.id === item.dataset.ruleId);
      if (!rule) return;
      const start = $('[data-field="start"]', item);
      const end = $('[data-field="end"]', item);
      const annual = $('[data-field="annual"]', item);
      const text = $('textarea[data-field="text"]', item);
      if (start && start.value) rule.start = start.value;
      if (end) rule.end = end.value || rule.start;
      if (annual) rule.annual = annual.checked;
      if (text) rule.text = text.value;
    });

    return rules;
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
        if (box.visible === false) return;
        api.flashBox(id);
        toast('闪烁的文本框就是它');
      } else if (action === 'visibility') {
        const next = box.visible === false;
        await api.updateBox(id, { visible: next });
        toast(next ? '文本框已显示' : '文本框已隐藏');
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

  function bindPresets() {
    $('#btnSavePreset').addEventListener('click', async () => {
      const box = currentBox();
      if (!box) {
        toast('请先选择一个文本框');
        return;
      }
      const preset = await api.savePreset(box.id);
      if (preset) toast(`已保存预设「${preset.name}」`);
    });

    $('#presetList').addEventListener('click', async (event) => {
      const item = event.target.closest('.preset-item');
      if (!item || !S) return;
      const presetId = item.dataset.id;
      const deleteBtn = event.target.closest('button[data-act="delete"]');

      if (deleteBtn) {
        event.stopPropagation();
        const preset = (S.presets || []).find((entry) => entry.id === presetId);
        if (preset && confirm(`删除预设「${preset.name}」？`)) {
          await api.deletePreset(presetId);
          toast('预设已删除');
        }
        return;
      }

      const newBoxId = await api.createFromPreset(presetId);
      if (newBoxId) {
        pendingSelect = newBoxId;
        selectedId = newBoxId;
        ensureSelection();
        renderAll();
        toast('已从预设创建文本框');
      }
    });
  }

  function bindContent() {
    $('#contentModeSeg').addEventListener('click', (event) => {
      const button = event.target.closest('button[data-mode]');
      const box = currentBox();
      if (!button || !box) return;
      const mode = button.dataset.mode;
      if (box.content && box.content.mode === mode) return;

      patchContent({ mode });
      if (mode === 'date') {
        setTimeout(() => {
          const field = $('#fDateTemplate');
          if (field && !field.closest('.hidden')) field.focus();
        }, 60);
      }
      toast(
        mode === 'static'
          ? '已切换为固定文字'
          : mode === 'date'
            ? '日期模板会每天自动刷新'
            : '日程规则会按日期自动切换文案'
      );
    });

    $('#fDateTemplate').addEventListener('input', () => {
      const value = $('#fDateTemplate').value;
      clearTimeout(contentTimer);
      contentTimer = setTimeout(() => patchContent({ dateTemplate: value }), 180);
    });

    $('#tokenChips').addEventListener('click', (event) => {
      const button = event.target.closest('button[data-token]');
      if (!button) return;
      const textarea = $('#fDateTemplate');
      const token = button.dataset.token;
      const start = textarea.selectionStart ?? textarea.value.length;
      const end = textarea.selectionEnd ?? start;
      textarea.value =
        textarea.value.slice(0, start) + token + textarea.value.slice(end);
      textarea.focus();
      textarea.selectionStart = textarea.selectionEnd = start + token.length;
      clearTimeout(contentTimer);
      patchContent({ dateTemplate: textarea.value });
    });

    $('#btnAddRule').addEventListener('click', () => {
      const box = currentBox();
      if (!box) return;
      const rules = scheduleFromDom();
      const today = localDateKey();
      const rule = {
        id: makeRuleId(),
        start: today,
        end: today,
        annual: false,
        text: box.text || '',
      };
      rules.unshift(rule);
      pendingRuleFocus = rule.id;
      scheduleSig = '';
      patchContent({ schedule: rules });
      toast('已添加日程规则，设置日期和文案');
    });

    $('#scheduleList').addEventListener('click', (event) => {
      const action = event.target.closest('[data-act]');
      if (!action) return;
      const ruleEl = action.closest('.schedule-rule');
      if (!ruleEl) return;
      const ruleId = ruleEl.dataset.ruleId;
      const rules = scheduleFromDom();
      const index = rules.findIndex((rule) => rule.id === ruleId);
      if (index === -1) return;

      if (action.dataset.act === 'delete') {
        if (rules[index].text && !confirm('删除这条日程规则？')) return;
        rules.splice(index, 1);
      } else if (action.dataset.act === 'up' && index > 0) {
        [rules[index - 1], rules[index]] = [rules[index], rules[index - 1]];
      } else if (action.dataset.act === 'down' && index < rules.length - 1) {
        [rules[index + 1], rules[index]] = [rules[index], rules[index + 1]];
      } else {
        return;
      }

      scheduleSig = '';
      patchContent({ schedule: rules });
    });

    $('#scheduleList').addEventListener('change', (event) => {
      const input = event.target.closest('[data-field]');
      if (!input || !input.closest('.schedule-rule')) return;
      const ruleEl = input.closest('.schedule-rule');
      const ruleId = ruleEl.dataset.ruleId;
      const rules = scheduleFromDom();
      const rule = rules.find((item) => item.id === ruleId);
      if (!rule) return;
      const field = input.dataset.field;

      if (field === 'start') {
        if (!input.value) {
          toast('开始日期不能为空');
          input.value = rule.start;
          return;
        }
        rule.start = input.value;
      } else if (field === 'end') {
        rule.end = input.value || rule.start;
      } else if (field === 'annual') {
        rule.annual = input.checked;
      } else {
        return;
      }

      scheduleSig = '';
      patchContent({ schedule: rules });
    });

    $('#scheduleList').addEventListener('input', (event) => {
      const textarea = event.target.closest('textarea[data-field="text"]');
      if (!textarea) return;
      const ruleEl = textarea.closest('.schedule-rule');
      if (!ruleEl) return;
      const ruleId = ruleEl.dataset.ruleId;
      clearTimeout(scheduleTimer);
      scheduleTimer = setTimeout(() => {
        const rules = scheduleFromDom();
        const rule = rules.find((item) => item.id === ruleId);
        if (!rule) return;
        rule.text = textarea.value;
        patchContent({ schedule: rules });
      }, 220);
    });

    $('#scheduleList').addEventListener('focusout', (event) => {
      const textarea = event.target.closest('textarea[data-field="text"]');
      if (!textarea) return;
      clearTimeout(scheduleTimer);

      const list = $('#scheduleList');
      if (list && event.relatedTarget && list.contains(event.relatedTarget)) return;

      const ruleEl = textarea.closest('.schedule-rule');
      if (!ruleEl) return;
      const ruleId = ruleEl.dataset.ruleId;
      const rules = scheduleFromDom();
      const rule = rules.find((item) => item.id === ruleId);
      if (rule) {
        rule.text = textarea.value;
        patchContent({ schedule: rules });
      }
      scheduleSig = '';
      setTimeout(() => {
        if (currentBox()) renderEditor();
      }, 0);
    });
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

    // 自定义字体按需加载预览，避免一打开列表就加载几十个大字体文件
    $('#fontList').addEventListener('mouseover', (event) => {
      const item = event.target.closest('.font-item[data-preview-font]');
      if (!item) return;
      const preview = item.querySelector('.font-item-prev');
      if (preview && !preview.dataset.fontLoaded) {
        preview.dataset.fontLoaded = '1';
        preview.style.fontFamily = cssFont(item.dataset.previewFont);
      }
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

  function bindFontImport() {
    const btn = $('#btnImportFont');
    if (!btn) return;

    btn.addEventListener('click', async () => {
      if (btn.disabled) return;
      const label = $('#importFontLabel');
      const original = label.textContent;
      btn.disabled = true;
      label.textContent = '导入中…';

      try {
        const result = await api.importFonts();
        if (!result || result.canceled) return;

        const importedCount = (result.imported || []).length;
        const skippedCount = (result.skipped || []).length;
        const errorCount = (result.errors || []).length;

        if (importedCount) {
          const extra = skippedCount ? `，跳过 ${skippedCount} 个` : '';
          toast(`已导入 ${importedCount} 个字体${extra}`);
          openFontPop();
        } else if (skippedCount) {
          toast('这些字体已经导入过了');
        } else if (errorCount) {
          toast(`${errorCount} 个字体无法导入（仅支持 .ttf / .otf）`);
        }
      } catch {
        toast('导入字体失败');
      } finally {
        btn.disabled = false;
        label.textContent = original;
      }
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

    const patchGradient = (patch) => {
      const box = currentBox();
      if (!box) return;
      patchStyle(patch);
      previewGradient({ ...box.style, ...patch });
    };

    $('#textFillSeg').addEventListener('click', (event) => {
      const button = event.target.closest('button[data-fill]');
      const box = currentBox();
      if (!button || !box) return;
      const fill = button.dataset.fill;
      patchStyle({ textFill: fill });
      renderTextFill({ ...box.style, textFill: fill });
      if (fill === 'gradient') toast('渐变文字已开启');
    });

    $('#fGradientStart').addEventListener('input', () => {
      patchGradient({ gradientStart: $('#fGradientStart').value });
    });

    $('#fGradientEnd').addEventListener('input', () => {
      patchGradient({ gradientEnd: $('#fGradientEnd').value });
    });

    $('#rGradientAngle').addEventListener('input', () => {
      const value = Number($('#rGradientAngle').value);
      $('#gradientAngleVal').textContent = `${value}°`;
      patchGradient({ gradientAngle: value });
    });

    $('#rGradientMid').addEventListener('input', () => {
      const value = Number($('#rGradientMid').value);
      $('#gradientMidVal').textContent = `${value}%`;
      patchGradient({ gradientMid: value });
    });

    $('#rGradientSoft').addEventListener('input', () => {
      const value = Number($('#rGradientSoft').value);
      $('#gradientSoftVal').textContent = `${value}%`;
      patchGradient({ gradientSoftness: value });
    });

    $('#gradientPresets').addEventListener('click', (event) => {
      const button = event.target.closest('button[data-preset]');
      const box = currentBox();
      if (!button || !box) return;
      const style = box.style;
      const preset = button.dataset.preset;
      let patch = null;

      if (preset === 'lr') {
        patch = {
          gradientStart: '#ffffff',
          gradientEnd: '#000000',
          gradientAngle: 90,
          gradientMid: 50,
          gradientSoftness: 20,
        };
      } else if (preset === 'tb') {
        patch = {
          gradientStart: '#ffffff',
          gradientEnd: '#000000',
          gradientAngle: 180,
          gradientMid: 50,
          gradientSoftness: 20,
        };
      } else if (preset === 'diag') {
        patch = {
          gradientStart: '#ffffff',
          gradientEnd: '#000000',
          gradientAngle: 45,
          gradientMid: 50,
          gradientSoftness: 20,
        };
      } else if (preset === 'swap') {
        patch = { gradientStart: style.gradientEnd, gradientEnd: style.gradientStart };
      } else if (preset === 'hard') {
        patch = { gradientSoftness: 0 };
      }

      if (patch) patchGradient(patch);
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
      const button = $('#btnPickBg');
      if (button.disabled) return;
      const originalLabel = button.textContent;
      button.disabled = true;
      button.textContent = '处理中…';

      try {
        const result = await api.pickImage();
        if (!result || result.canceled || !result.url) return;
        await patchStyle({ bgImage: result.url, bgImageInfo: result.info });

        if (result.conversion) {
          const { sourceBytes, outputBytes } = result.conversion;
          const percent =
            sourceBytes > 0
              ? Math.max(0, Math.round((1 - outputBytes / sourceBytes) * 100))
              : 0;
          toast(
            `已无损转换为 WebP${percent > 0 ? `，体积减少 ${percent}%` : ''}`
          );
        } else {
          toast(result.info && result.info.animated ? '动图背景已更新' : '背景图片已更新');
        }
      } catch {
        toast('选择图片失败');
      } finally {
        button.disabled = false;
        button.textContent = originalLabel;
      }
    });

    $('#btnClearBg').addEventListener('click', () => {
      patchStyle({ bgImage: '', bgImageInfo: null });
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
    $('#fVisible').addEventListener('change', () => {
      const box = currentBox();
      if (!box) return;
      const visible = $('#fVisible').checked;
      api.updateBox(box.id, { visible });
      toast(visible ? '文本框已显示' : '文本框已隐藏');
    });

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
      if (!box || box.visible === false) return;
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
    bindPresets();
    bindContent();
    bindText();
    bindFontPicker();
    bindFontImport();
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
    customFonts = stateData.customFonts || fontData.customFonts || [];
    fontsReady = true;

    ensureCustomFontFaces();
    applyState(stateData);
  }

  document.addEventListener('DOMContentLoaded', init);
})();
