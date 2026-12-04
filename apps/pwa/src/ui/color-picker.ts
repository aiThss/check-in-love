import '../styles/10-components/color-picker.css';
import { iconMarkup } from './icons/icons';
import {
  ACCENT_PRESETS,
  clamp,
  deriveAccentPalette,
  getActiveAccentHex,
  getPresetById,
  getResolvedTheme,
  getUiAccent,
  hexToHsv,
  hsvToHex,
  isValidAccentId,
  oklchToP3Css,
  parseAccentColor,
  parseHexColor,
  rgbToOklch,
  hexToRgb,
  setUiAccent,
  setUiCustomAccent,
  type DerivedAccentTheme,
  type UiAccentId,
} from './theme/index';

export interface AccentChangePayload {
  /** 'custom' when chosen via pad/hue/hex, or preset id when a quick-pick swatch is tapped */
  accentId: UiAccentId;
  /** Normalized lowercase 6-digit sRGB hex (#rrggbb) */
  hex: string;
  /** Friendly Vietnamese colour name (e.g. "Hồng cherry" or "Màu tự chọn") */
  label: string;
  /** Whether the selection came from a preset swatch or free custom input */
  source: 'preset' | 'custom';
  /** Auto-derived WCAG AA light & dark palettes */
  palette: DerivedAccentTheme;
}

export interface AccentPickerOptions {
  /** Optional starting preset id or hex/oklch string. Defaults to current persisted UI accent. */
  value?: string;
  /** Persist & apply to <html> automatically via setUiAccent / setUiCustomAccent (default: true). */
  autoApply?: boolean;
  /** Fired when the user commits a colour (swatch tap, pointerup, keyboard step, or valid hex). */
  onChange?: (payload: AccentChangePayload) => void;
  /** Fired live on every drag frame while sliding the pad or hue bar. */
  onInput?: (payload: AccentChangePayload) => void;
}

export interface AccentPickerInstance {
  element: HTMLElement;
  getValue: () => { accentId: UiAccentId; hex: string };
  setValue: (accentIdOrColor: string) => void;
  destroy: () => void;
}

function pureHueP3(hueDeg: number): string {
  const pureHex = hsvToHex(hueDeg, 1, 1);
  const [r, g, b] = hexToRgb(pureHex);
  const oklch = rgbToOklch(r, g, b);
  return oklchToP3Css(oklch.l, oklch.c, oklch.h);
}

export function createAccentPicker(options: AccentPickerOptions = {}): AccentPickerInstance {
  const autoApply = options.autoApply !== false;

  let currentAccentId: UiAccentId = getUiAccent();
  let currentHex = getActiveAccentHex();

  if (options.value) {
    if (isValidAccentId(options.value) && options.value !== 'custom') {
      const preset = getPresetById(options.value);
      if (preset) {
        currentAccentId = preset.id;
        currentHex = preset.swatchHex;
      }
    } else {
      const parsed = parseAccentColor(options.value);
      if (parsed) {
        currentAccentId = 'custom';
        currentHex = parsed.hex;
      }
    }
  }

  let hsv = hexToHsv(currentHex, 342);

  const root = document.createElement('div');
  root.className = 'c-accent-picker';

  // 1. 2D Saturation / Brightness Pad
  const pad = document.createElement('div');
  pad.className = 'c-accent-picker__pad';
  pad.tabIndex = 0;
  pad.setAttribute('role', 'slider');
  pad.setAttribute('aria-label', 'Chọn độ đậm nhạt của màu nhấn');
  pad.setAttribute('aria-valuemin', '0');
  pad.setAttribute('aria-valuemax', '100');
  const padThumb = document.createElement('span');
  padThumb.className = 'c-accent-picker__pad-thumb';
  padThumb.setAttribute('aria-hidden', 'true');
  pad.appendChild(padThumb);

  // 2. Hue Slider
  const hueBar = document.createElement('div');
  hueBar.className = 'c-accent-picker__hue';
  hueBar.tabIndex = 0;
  hueBar.setAttribute('role', 'slider');
  hueBar.setAttribute('aria-label', 'Thanh sắc màu');
  hueBar.setAttribute('aria-valuemin', '0');
  hueBar.setAttribute('aria-valuemax', '360');
  const hueTrack = document.createElement('div');
  hueTrack.className = 'c-accent-picker__hue-track';
  hueTrack.setAttribute('aria-hidden', 'true');
  const hueThumb = document.createElement('span');
  hueThumb.className = 'c-accent-picker__hue-thumb';
  hueThumb.setAttribute('aria-hidden', 'true');
  hueBar.append(hueTrack, hueThumb);

  // 3. Preview Pill + Hex Input Bar
  const bar = document.createElement('div');
  bar.className = 'c-accent-picker__bar';

  const preview = document.createElement('div');
  preview.className = 'c-accent-picker__preview';
  preview.setAttribute('aria-live', 'polite');
  const previewDot = document.createElement('span');
  previewDot.className = 'c-accent-picker__preview-dot';
  previewDot.setAttribute('aria-hidden', 'true');
  const previewPill = document.createElement('span');
  previewPill.className = 'c-accent-picker__preview-pill';
  preview.append(previewDot, previewPill);

  const hexWrap = document.createElement('label');
  hexWrap.className = 'c-accent-picker__hex';
  const hexPrefix = document.createElement('span');
  hexPrefix.className = 'c-accent-picker__hex-prefix';
  hexPrefix.setAttribute('aria-hidden', 'true');
  hexPrefix.textContent = '#';
  const hexInput = document.createElement('input');
  hexInput.type = 'text';
  hexInput.className = 'c-accent-picker__hex-input';
  hexInput.inputMode = 'text';
  hexInput.autocomplete = 'off';
  hexInput.spellcheck = false;
  hexInput.maxLength = 7;
  hexInput.placeholder = 'FF2E6C';
  hexInput.setAttribute('aria-label', 'Mã màu hex');
  hexInput.setAttribute('aria-invalid', 'false');
  hexWrap.append(hexPrefix, hexInput);

  bar.append(preview, hexWrap);

  // 4. 8 Quick-Pick Swatches
  const swatchesWrap = document.createElement('div');
  swatchesWrap.className = 'c-accent-picker__swatches';
  swatchesWrap.setAttribute('role', 'radiogroup');
  swatchesWrap.setAttribute('aria-label', '8 màu gợi ý trẻ trung');

  const swatchButtons = new Map<string, { btn: HTMLButtonElement; dot: HTMLSpanElement }>();
  for (const preset of ACCENT_PRESETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'c-accent-picker__swatch';
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', 'false');
    btn.setAttribute('aria-label', `Màu ${preset.label}`);
    btn.title = preset.label;
    btn.dataset.accentPreset = preset.id;

    const dot = document.createElement('span');
    dot.className = 'c-accent-picker__swatch-dot';
    dot.setAttribute('aria-hidden', 'true');
    dot.style.setProperty('--swatch-bg', preset.swatchHex);
    dot.style.setProperty('--swatch-bg-p3', preset.swatchP3);
    dot.style.setProperty('--swatch-fg', preset.textOnAccent);

    const lbl = document.createElement('span');
    lbl.className = 'c-accent-picker__swatch-label';
    lbl.textContent = preset.label;

    btn.append(dot, lbl);
    btn.addEventListener('click', () => {
      currentAccentId = preset.id;
      currentHex = preset.swatchHex;
      hsv = hexToHsv(currentHex, hsv.h);
      if (autoApply) setUiAccent(preset.id);
      const derived = syncUi(true);
      const payload: AccentChangePayload = {
        accentId: preset.id,
        hex: currentHex,
        label: preset.label,
        source: 'preset',
        palette: derived,
      };
      options.onInput?.(payload);
      options.onChange?.(payload);
    });

    swatchButtons.set(preset.id, { btn, dot });
    swatchesWrap.appendChild(btn);
  }

  // 5. Free picker (pad + hue + hex) ẩn sau nút, mặc định đóng để không chạm nhầm khi cuộn trang
  const freeId = `cp-free-${Math.random().toString(36).slice(2, 8)}`;
  const toggleBtn = document.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.className = 'c-accent-picker__toggle';
  toggleBtn.setAttribute('aria-expanded', 'false');
  toggleBtn.setAttribute('aria-controls', freeId);
  toggleBtn.innerHTML = `<span class="c-accent-picker__toggle-dot" aria-hidden="true"></span><span class="c-accent-picker__toggle-label">Tự chọn màu</span><span class="c-accent-picker__toggle-chevron" aria-hidden="true">${iconMarkup('chevron-down', { size: 16 })}</span>`;

  const free = document.createElement('div');
  free.className = 'c-accent-picker__free';
  free.id = freeId;
  free.setAttribute('inert', '');
  const freeInner = document.createElement('div');
  freeInner.className = 'c-accent-picker__free-inner';
  freeInner.append(pad, hueBar, bar);
  free.appendChild(freeInner);

  const onToggleFree = (): void => {
    const open = toggleBtn.getAttribute('aria-expanded') !== 'true';
    toggleBtn.setAttribute('aria-expanded', String(open));
    root.classList.toggle('is-free-open', open);
    if (open) free.removeAttribute('inert');
    else free.setAttribute('inert', '');
  };
  toggleBtn.addEventListener('click', onToggleFree);

  root.append(swatchesWrap, toggleBtn, free);

  function getActiveLabel(): string {
    if (currentAccentId !== 'custom') {
      const preset = getPresetById(currentAccentId);
      if (preset) return preset.label;
    }
    return 'Màu tự chọn';
  }

  function syncUi(syncHexInput: boolean): DerivedAccentTheme {
    const derived = deriveAccentPalette(currentHex);
    const pureHex = hsvToHex(hsv.h, 1, 1);
    const isDark = getResolvedTheme() === 'dark';
    const activePal = isDark ? derived.dark : derived.light;

    root.classList.toggle('is-custom', currentAccentId === 'custom');
    root.style.setProperty('--cp-pure-hue', pureHex);
    root.style.setProperty('--cp-pure-hue-p3', pureHueP3(hsv.h));
    root.style.setProperty('--cp-current-hex', currentHex);
    root.style.setProperty('--cp-current-p3', derived.swatchP3);
    root.style.setProperty('--cp-solid-bg', activePal.solidBg);
    root.style.setProperty('--cp-on-solid', activePal.onSolid);
    root.style.setProperty('--cp-pad-x', `${(hsv.s * 100).toFixed(1)}%`);
    root.style.setProperty('--cp-pad-y', `${((1 - hsv.v) * 100).toFixed(1)}%`);
    root.style.setProperty('--cp-hue-x', `${((hsv.h / 360) * 100).toFixed(2)}%`);

    const satPct = Math.round(hsv.s * 100);
    const valPct = Math.round(hsv.v * 100);
    const hueDeg = Math.round(hsv.h);
    pad.setAttribute('aria-valuenow', String(satPct));
    pad.setAttribute('aria-valuetext', `Độ đậm ${satPct}%, độ sáng ${valPct}%`);
    hueBar.setAttribute('aria-valuenow', String(hueDeg));
    hueBar.setAttribute('aria-valuetext', `Sắc độ ${hueDeg}°`);

    previewPill.textContent = getActiveLabel();

    if (syncHexInput) {
      hexInput.value = currentHex.slice(1).toUpperCase();
      hexWrap.classList.remove('is-invalid');
      hexInput.setAttribute('aria-invalid', 'false');
    }

    swatchButtons.forEach(({ btn, dot }, id) => {
      const active = currentAccentId === id;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-checked', String(active));
      dot.innerHTML = active ? iconMarkup('check', { size: 16 }) : '';
    });

    return derived;
  }

  function applyCustomFromHsv(commit: boolean, syncHexField = true): void {
    currentAccentId = 'custom';
    currentHex = hsvToHex(hsv.h, hsv.s, hsv.v);
    const derived = autoApply ? (setUiCustomAccent(currentHex) ?? deriveAccentPalette(currentHex)) : deriveAccentPalette(currentHex);
    syncUi(syncHexField);
    const payload: AccentChangePayload = {
      accentId: 'custom',
      hex: currentHex,
      label: 'Màu tự chọn',
      source: 'custom',
      palette: derived,
    };
    options.onInput?.(payload);
    if (commit) {
      options.onChange?.(payload);
    }
  }

  // ── Pointer Drag Helper for Pad & Hue Slider ──────────────────
  const cleanups: Array<() => void> = [];

  function bindPointerTrack(
    el: HTMLElement,
    onCoord: (rx: number, ry: number, commit: boolean) => void,
  ): void {
    let dragging = false;

    const computeRatios = (clientX: number, clientY: number): [number, number] => {
      const rect = el.getBoundingClientRect();
      const w = rect.width || 240;
      const h = rect.height || 136;
      return [clamp((clientX - rect.left) / w, 0, 1), clamp((clientY - rect.top) / h, 0, 1)];
    };

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();
      dragging = true;
      el.classList.add('is-dragging');
      try {
        el.setPointerCapture(e.pointerId);
      } catch {}
      const [rx, ry] = computeRatios(e.clientX, e.clientY);
      onCoord(rx, ry, false);
    };

    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      e.preventDefault();
      const [rx, ry] = computeRatios(e.clientX, e.clientY);
      onCoord(rx, ry, false);
    };

    const onUp = (e: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      el.classList.remove('is-dragging');
      try {
        el.releasePointerCapture(e.pointerId);
      } catch {}
      const [rx, ry] = computeRatios(e.clientX, e.clientY);
      onCoord(rx, ry, true);
    };

    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    cleanups.push(() => {
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
    });
  }

  bindPointerTrack(pad, (rx, ry, commit) => {
    hsv.s = rx;
    hsv.v = 1 - ry;
    applyCustomFromHsv(commit);
  });

  bindPointerTrack(hueBar, (rx, _ry, commit) => {
    hsv.h = clamp(rx * 360, 0, 359.99);
    applyCustomFromHsv(commit);
  });

  // ── Keyboard Navigation (Accessible Sliders) ──────────────────
  pad.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 0.1 : 0.025;
    if (e.key === 'ArrowRight') hsv.s = clamp(hsv.s + step, 0, 1);
    else if (e.key === 'ArrowLeft') hsv.s = clamp(hsv.s - step, 0, 1);
    else if (e.key === 'ArrowUp') hsv.v = clamp(hsv.v + step, 0, 1);
    else if (e.key === 'ArrowDown') hsv.v = clamp(hsv.v - step, 0, 1);
    else return;
    e.preventDefault();
    applyCustomFromHsv(true);
  });

  hueBar.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 15 : 3;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') hsv.h = (hsv.h + step) % 360;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') hsv.h = (hsv.h - step + 360) % 360;
    else if (e.key === 'Home') hsv.h = 0;
    else if (e.key === 'End') hsv.h = 359;
    else return;
    e.preventDefault();
    applyCustomFromHsv(true);
  });

  // ── Hex Code Input Validation & Live Commit ───────────────────
  hexInput.addEventListener('input', () => {
    const raw = hexInput.value.trim().replace(/^#/, '');
    if (raw.length === 0) {
      hexWrap.classList.remove('is-invalid');
      hexInput.setAttribute('aria-invalid', 'false');
      return;
    }
    const validChars = /^[0-9a-fA-F]{1,6}$/.test(raw);
    if (!validChars) {
      hexWrap.classList.add('is-invalid');
      hexInput.setAttribute('aria-invalid', 'true');
      return;
    }
    hexWrap.classList.remove('is-invalid');
    hexInput.setAttribute('aria-invalid', 'false');

    // Auto-apply immediately once all 6 hex digits are entered
    if (raw.length === 6) {
      const parsed = parseHexColor(raw);
      if (parsed) {
        currentAccentId = 'custom';
        currentHex = parsed;
        hsv = hexToHsv(parsed, hsv.h);
        const derived = autoApply ? (setUiCustomAccent(parsed) ?? deriveAccentPalette(parsed)) : deriveAccentPalette(parsed);
        syncUi(false);
        const payload: AccentChangePayload = {
          accentId: 'custom',
          hex: parsed,
          label: 'Màu tự chọn',
          source: 'custom',
          palette: derived,
        };
        options.onInput?.(payload);
        options.onChange?.(payload);
      }
    }
  });

  const commitHexField = () => {
    const parsed = parseHexColor(hexInput.value);
    if (parsed) {
      if (parsed !== currentHex || currentAccentId !== 'custom') {
        currentAccentId = 'custom';
        currentHex = parsed;
        hsv = hexToHsv(parsed, hsv.h);
        const derived = autoApply ? (setUiCustomAccent(parsed) ?? deriveAccentPalette(parsed)) : deriveAccentPalette(parsed);
        syncUi(true);
        const payload: AccentChangePayload = {
          accentId: 'custom',
          hex: parsed,
          label: 'Màu tự chọn',
          source: 'custom',
          palette: derived,
        };
        options.onInput?.(payload);
        options.onChange?.(payload);
      } else {
        syncUi(true);
      }
    } else {
      // Revert invalid partial input back to current active hex cleanly
      syncUi(true);
    }
  };

  hexInput.addEventListener('blur', commitHexField);
  hexInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitHexField();
      hexInput.blur();
    }
  });

  syncUi(true);

  return {
    element: root,
    getValue: () => ({ accentId: currentAccentId, hex: currentHex }),
    setValue: (accentIdOrColor: string) => {
      if (isValidAccentId(accentIdOrColor) && accentIdOrColor !== 'custom') {
        const preset = getPresetById(accentIdOrColor);
        if (preset) {
          currentAccentId = preset.id;
          currentHex = preset.swatchHex;
          hsv = hexToHsv(currentHex, hsv.h);
          if (autoApply) setUiAccent(preset.id);
          syncUi(true);
          return;
        }
      }
      const parsed = parseAccentColor(accentIdOrColor);
      if (parsed) {
        currentAccentId = 'custom';
        currentHex = parsed.hex;
        hsv = hexToHsv(currentHex, hsv.h);
        if (autoApply) setUiCustomAccent(currentHex);
        syncUi(true);
      }
    },
    destroy: () => {
      for (const fn of cleanups) fn();
      cleanups.length = 0;
    },
  };
}
