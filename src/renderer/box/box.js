'use strict';

(() => {
  const api = window.api;
  const boxId = location.hash.slice(1);

  const stage = document.getElementById('stage');
  const bgImageEl = document.getElementById('bgImage');
  const contentEl = document.getElementById('content');
  const textEl = document.getElementById('text');
  const btnEdit = document.getElementById('btnEdit');
  const resizeEl = document.getElementById('resize');

  const ICON_PENCIL =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"></path></svg>';
  const ICON_CHECK =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"></path></svg>';

  let box = null;
  let editing = false;
  let textTimer = null;
  let resizing = false;
  let autoHide = true;
  let hovering = false;
  let revealUntil = 0;
  let idleTimer = null;
  let prevLocked = null;
  let fontFacesSig = '';

  function cssFont(name) {
    return `'${String(name || '').replace(/['"\\\n\r]/g, '')}', sans-serif`;
  }

  function quoteFamily(name) {
    return `'${String(name || '').replace(/['"\\\n\r]/g, '')}'`;
  }

  function ensureFontFaces(fonts) {
    const list = Array.isArray(fonts) ? fonts : [];
    const sig = list.map((font) => `${font.family}|${font.url}`).join('\u0001');
    if (sig === fontFacesSig) return;
    fontFacesSig = sig;

    const style = document.getElementById('custom-font-faces');
    if (!style) return;
    style.textContent = list
      .map(
        (font) =>
          `@font-face{font-family:${quoteFamily(font.family)};src:url(${JSON.stringify(
            font.url
          )});font-display:swap;}`
      )
      .join('\n');
  }

  function rgba(hex, opacity) {
    const match = /^#([0-9a-f]{6})$/i.exec(String(hex || ''));
    const value = match ? match[1] : '101418';
    const r = parseInt(value.slice(0, 2), 16);
    const g = parseInt(value.slice(2, 4), 16);
    const b = parseInt(value.slice(4, 6), 16);
    const a = Math.max(0, Math.min(1, Number(opacity) / 100));
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }

  function mixHex(first, second) {
    const parse = (hex) => {
      const match = /^#([0-9a-f]{6})$/i.exec(String(hex || ''));
      const value = match ? match[1] : 'ffffff';
      return [0, 2, 4].map((offset) => parseInt(value.slice(offset, offset + 2), 16));
    };
    const a = parse(first);
    const b = parse(second);
    return `#${a
      .map((value, index) =>
        Math.round((value + b[index]) / 2)
          .toString(16)
          .padStart(2, '0')
      )
      .join('')}`;
  }

  function applyStyle(style) {
    const root = document.documentElement.style;
    const gradient = style.textFill === 'gradient';
    const textColor = rgba(style.color, style.textOpacity);
    const shadowCss =
      style.shadow && style.shadowStrength > 0
        ? `0 ${Math.round(1 + style.shadowStrength * 0.07)}px ${Math.round(
            4 + style.shadowStrength * 0.24
          )}px rgba(0, 0, 0, ${(0.3 + style.shadowStrength / 170).toFixed(2)})`
        : 'none';

    root.setProperty('--font-family', cssFont(style.fontFamily));
    root.setProperty('--font-size', style.fontSize + 'px');
    root.setProperty('--font-weight', style.bold ? '700' : '400');
    root.setProperty('--font-style', style.italic ? 'italic' : 'normal');
    root.setProperty('--text-decoration', style.underline ? 'underline' : 'none');
    root.setProperty('--text-color', gradient ? 'transparent' : textColor);
    root.setProperty('--text-align', style.align);
    root.setProperty('--line-height', String(style.lineHeight));
    root.setProperty('--letter-spacing', style.letterSpacing + 'px');
    root.setProperty('--text-shadow', gradient ? 'none' : shadowCss);
    root.setProperty(
      '--text-filter',
      gradient && shadowCss !== 'none' ? `drop-shadow(${shadowCss})` : 'none'
    );
    root.setProperty(
      '--text-decoration-color',
      gradient
        ? rgba(
            mixHex(style.gradientStart || '#ffffff', style.gradientEnd || '#000000'),
            style.textOpacity
          )
        : textColor
    );
    root.setProperty('--caret-color', gradient ? '#7aa2ff' : textColor);

    if (gradient) {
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
      const start = rgba(style.gradientStart || '#ffffff', style.textOpacity);
      const end = rgba(style.gradientEnd || '#000000', style.textOpacity);
      root.setProperty(
        '--text-fill-image',
        `linear-gradient(${angle}deg, ${start} 0%, ${start} ${p1}%, ${end} ${p2}%, ${end} 100%)`
      );
    } else {
      root.setProperty('--text-fill-image', 'none');
    }

    if (textEl) textEl.classList.toggle('gradient-text', gradient);

    root.setProperty('--radius', style.radius + 'px');
    root.setProperty('--padding', style.padding + 'px');
    root.setProperty('--bg-color', rgba(style.bgColor, style.bgOpacity));
    root.setProperty('--bg-image-opacity', String(style.bgImageOpacity / 100));

    stage.style.borderRadius =
      style.shape === 'ellipse'
        ? '50%'
        : style.shape === 'pill'
          ? '999px'
          : style.radius + 'px';

    contentEl.style.alignItems =
      style.valign === 'middle' ? 'center' : style.valign === 'bottom' ? 'flex-end' : 'flex-start';

    if (style.bgImage) {
      bgImageEl.style.backgroundImage = `url("${style.bgImage.replace(/"/g, '%22')}")`;
      bgImageEl.style.backgroundSize =
        style.bgImageFit === 'contain'
          ? 'contain'
          : style.bgImageFit === 'fill'
            ? '100% 100%'
            : style.bgImageFit === 'tile'
              ? 'auto'
              : 'cover';
      bgImageEl.style.backgroundRepeat = style.bgImageFit === 'tile' ? 'repeat' : 'no-repeat';

      const zoomPercent = Math.max(100, Math.min(300, Number(style.bgImageZoom) || 100));
      const maxOffset = (zoomPercent - 100) / 2;
      const offsetX = Math.max(
        -maxOffset,
        Math.min(maxOffset, Number(style.bgImageOffsetX) || 0)
      );
      const offsetY = Math.max(
        -maxOffset,
        Math.min(maxOffset, Number(style.bgImageOffsetY) || 0)
      );
      bgImageEl.style.transform =
        zoomPercent === 100 && offsetX === 0 && offsetY === 0
          ? 'none'
          : `translate(${offsetX}%, ${offsetY}%) scale(${zoomPercent / 100})`;
    } else {
      bgImageEl.style.backgroundImage = 'none';
      bgImageEl.style.transform = 'none';
    }
  }

  function apply(next, settings) {
    const wasLocked = prevLocked;
    const firstApply = prevLocked === null;
    prevLocked = !!next.locked;
    if (settings) autoHide = settings.autoHideChrome !== false;

    box = next;
    applyStyle(next.style);
    document.body.classList.toggle('locked', !!next.locked);
    const dynamic = !!(next.content && next.content.mode !== 'static');
    if (editing) {
      if (dynamic) finishEditing(false);
      else if (next.locked) finishEditing();
    }
    const displayText = typeof next.displayText === 'string' ? next.displayText : next.text;
    if (!editing && textEl.textContent !== displayText) {
      textEl.textContent = displayText;
    }
    syncEditButton();

    if (firstApply || (wasLocked !== null && wasLocked !== !!next.locked)) {
      revealChrome();
    } else {
      refreshChrome();
    }
  }

  function refreshChrome() {
    if (idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
    if (!box) return;
    if (box.locked || !autoHide) {
      document.body.classList.remove('idle');
      return;
    }
    if (editing || hovering) {
      document.body.classList.remove('idle');
      return;
    }
    const remain = revealUntil - Date.now();
    if (remain > 0) {
      document.body.classList.remove('idle');
      idleTimer = setTimeout(refreshChrome, remain + 40);
    } else {
      document.body.classList.add('idle');
    }
  }

  function revealChrome(delay = 3000) {
    revealUntil = Math.max(revealUntil, Date.now() + delay);
    refreshChrome();
  }

  function syncEditButton() {
    const dynamic = !!(box && box.content && box.content.mode !== 'static');
    btnEdit.classList.toggle('active', editing);
    btnEdit.innerHTML = editing ? ICON_CHECK : ICON_PENCIL;
    btnEdit.title = dynamic
      ? '动态内容，在控制面板修改'
      : editing
        ? '完成编辑（Esc）'
        : '编辑文字';
  }

  function placeCaretAtEnd() {
    const range = document.createRange();
    range.selectNodeContents(textEl);
    range.collapse(false);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  }

  function startEditing() {
    if (!box || box.locked || editing) return;
    if (box.content && box.content.mode !== 'static') {
      revealChrome();
      api.openControl(box.id);
      return;
    }
    editing = true;
    document.body.classList.add('editing');
    textEl.setAttribute('contenteditable', 'plaintext-only');
    textEl.focus();
    placeCaretAtEnd();
    syncEditButton();
    revealChrome();
  }

  function finishEditing(report = true) {
    if (!editing) return;
    editing = false;
    document.body.classList.remove('editing');
    textEl.removeAttribute('contenteditable');
    clearTimeout(textTimer);
    if (report && box) {
      const value = textEl.innerText.replace(/ /g, ' ').replace(/\n+$/, '');
      api.updateBox(box.id, { text: value });
    }
    syncEditButton();
    revealChrome();
  }

  textEl.addEventListener('input', () => {
    if (!editing || !box) return;
    clearTimeout(textTimer);
    const value = textEl.innerText.replace(/ /g, ' ');
    textTimer = setTimeout(() => {
      if (editing && box) api.updateBox(box.id, { text: value });
    }, 180);
  });

  document.getElementById('chrome').addEventListener('mousedown', (event) => {
    if (event.target.closest('button')) event.preventDefault();
  });

  btnEdit.addEventListener('click', () => {
    if (editing) finishEditing();
    else startEditing();
  });

  document.getElementById('btnSettings').addEventListener('click', () => {
    finishEditing();
    revealChrome();
    api.openControl(box ? box.id : '');
  });

  document.getElementById('btnLock').addEventListener('click', () => {
    if (!box) return;
    finishEditing();
    api.updateBox(box.id, { locked: true });
  });

  document.getElementById('btnDelete').addEventListener('click', () => {
    if (!box) return;
    finishEditing();
    if (confirm('删除这个文本框？')) api.deleteBox(box.id);
  });

  document.addEventListener('keydown', (event) => {
    if (!editing || event.isComposing) return;
    if (event.key === 'Escape' || (event.key === 'Enter' && (event.ctrlKey || event.metaKey))) {
      event.preventDefault();
      finishEditing();
    }
  });

  /* ---------------- 拖动缩放（主进程轮询鼠标位置，天然支持高 DPI） ---------------- */

  resizeEl.addEventListener('pointerdown', (event) => {
    if (!box || box.locked || editing) return;
    event.preventDefault();
    event.stopPropagation();
    resizing = true;
    revealChrome();
    try {
      resizeEl.setPointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
    api.resizeStart(box.id);
  });

  function endResize() {
    if (!resizing) return;
    resizing = false;
    api.resizeStop(box ? box.id : '');
    revealChrome();
  }

  resizeEl.addEventListener('pointerup', endResize);
  resizeEl.addEventListener('pointercancel', endResize);
  window.addEventListener('blur', endResize);

  /* ---------------- 状态同步 ---------------- */

  api.onState((nextState) => {
    ensureFontFaces(nextState.customFonts);
    const next = nextState.boxes.find((item) => item.id === boxId);
    if (next) apply(next, nextState.settings);
  });

  api.onHover((inside) => {
    hovering = !!inside;
    if (!inside && !editing) {
      revealUntil = Math.max(revealUntil, Date.now() + 3000);
    }
    refreshChrome();
  });

  api.onFlash(() => {
    stage.classList.remove('flash');
    void stage.offsetWidth;
    stage.classList.add('flash');
    setTimeout(() => stage.classList.remove('flash'), 2800);
  });

  api.getState().then((nextState) => {
    ensureFontFaces(nextState.customFonts);
    const next = nextState.boxes.find((item) => item.id === boxId);
    if (next) apply(next, nextState.settings);
  });
})();
