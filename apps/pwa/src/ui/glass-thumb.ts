/**
 * ui/glass-thumb.ts — gắn "viên kính trượt" (Liquid Glass nhẹ) vào một nhóm nút chọn có sẵn.
 *
 * Dùng cho các bộ chọn tự dựng trong trang (tab Check-in, tab/lọc Hành trình yêu) để có cùng
 * hiệu ứng với `createSegmentedControl`. Vị trí viên kính tính thuần CSS qua `--seg-i`/`--seg-n`
 * (ô chia đều), chỉ animate `transform` → không đo layout, không blur, rất nhẹ trên mobile.
 * Trang vẫn tự bật/tắt class `active` như cũ; MutationObserver chỉ đọc lại chỉ số đang chọn.
 */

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

  const sync = (): void => {
    const list = items();
    const index = list.findIndex(
      (el) => el.classList.contains('active') || el.getAttribute('aria-selected') === 'true',
    );
    group.style.setProperty('--seg-n', String(Math.max(1, list.length)));
    group.style.setProperty('--seg-i', String(Math.max(0, index)));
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
