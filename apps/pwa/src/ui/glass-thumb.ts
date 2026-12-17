/**
 * ui/glass-thumb.ts — gắn "viên kính trượt" (Liquid Glass nhẹ) vào một nhóm nút chọn có sẵn.
 *
 * Dùng cho các bộ chọn tự dựng trong trang (tab Check-in, tab/lọc Hành trình yêu) để có cùng
 * hiệu ứng với `createSegmentedControl`. Vị trí viên kính tính thuần CSS qua `--seg-i`/`--seg-n`
 * (ô chia đều), chỉ animate `transform` → không đo layout, không blur, rất nhẹ trên mobile.
 * Trang vẫn tự bật/tắt class `active` như cũ; MutationObserver chỉ đọc lại chỉ số đang chọn.
 */

function motionReduced(): boolean {
  const attr = document.documentElement.getAttribute('data-reduced-motion');
  if (attr === 'on') return true;
  if (attr === 'off') return false;
  try {
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  } catch {
    return false;
  }
}

const canAnimateScale =
  typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('scale', '1 1');

/**
 * Hiệu ứng "giọt kính" khi viên kính trượt: giãn ngang/dẹt dọc giữa đường rồi trở về hình dạng.
 * Chạy bằng Web Animations trên thuộc tính `scale` (tách khỏi transform trượt) → compositor, không reflow.
 */
export function stretchGlassThumb(thumb: HTMLElement, distance: number): void {
  if (!canAnimateScale || typeof thumb.animate !== 'function' || motionReduced()) return;
  const stretch = Math.min(1.28, 1.1 + 0.08 * Math.abs(distance));
  thumb.animate(
    [
      { scale: '1 1' },
      { scale: `${stretch} 0.9`, offset: 0.4 },
      { scale: '1 1' },
    ],
    { duration: 340, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
  );
}

export function attachGlassThumb(group: HTMLElement, itemSelector: string): () => void {
  const items = (): HTMLElement[] => Array.from(group.querySelectorAll<HTMLElement>(itemSelector));

  let thumb = group.querySelector<HTMLElement>(':scope > .c-seg-thumb');
  if (!thumb) {
    thumb = document.createElement('span');
    thumb.className = 'c-seg-thumb';
    thumb.setAttribute('aria-hidden', 'true');
    group.prepend(thumb);
  }
  group.classList.add('c-glass-group', 'has-thumb');

  let lastIndex = -1;
  const sync = (): void => {
    const list = items();
    const index = Math.max(
      0,
      list.findIndex((el) => el.classList.contains('active') || el.getAttribute('aria-selected') === 'true'),
    );
    group.style.setProperty('--seg-n', String(Math.max(1, list.length)));
    group.style.setProperty('--seg-i', String(index));
    if (lastIndex >= 0 && index !== lastIndex && thumb) stretchGlassThumb(thumb, index - lastIndex);
    lastIndex = index;
  };

  sync();
  const observer = new MutationObserver(sync);
  items().forEach((el) => observer.observe(el, { attributes: true, attributeFilter: ['class', 'aria-selected'] }));

  // Bật transition sau 2 khung hình để lần hiện đầu không trượt từ ô đầu tiên
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => requestAnimationFrame(() => group.classList.add('is-ready')));
  } else {
    group.classList.add('is-ready');
  }

  return () => observer.disconnect();
}
