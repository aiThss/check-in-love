/* global console, process */
/**
 * scripts/release-notes-lib.mjs — Logic thuần để phân loại commit tính năng/giao diện
 * và sinh nội dung "Có gì mới" (ReleaseNotes) tự động.
 */

export const DEFAULT_SINCE_DATE = '2026-12-25T00:00:00+07:00';
export const DEFAULT_MAX_ITEMS = 12;

export const VALID_ICONS = new Set([
  'home',
  'memories',
  'checkin-lens',
  'chat',
  'profile',
  'camera',
  'flash',
  'flash-off',
  'flip-camera',
  'shutter',
  'gallery',
  'image',
  'polaroid',
  'send',
  'attach',
  'sticker',
  'emoji',
  'mic',
  'reply',
  'forward',
  'copy',
  'delete',
  'edit',
  'share',
  'more',
  'back',
  'chevron-right',
  'chevron-down',
  'close',
  'check',
  'double-check',
  'clock',
  'alert',
  'wifi-off',
  'heart',
  'heart-broken',
  'heart-burst',
  'react-love',
  'react-haha',
  'react-wow',
  'react-ouch',
  'react-hug',
  'react-fire',
  'streak',
  'sparkle',
  'star',
  'calendar',
  'anniversary',
  'gift',
  'location-pin',
  'map',
  'route',
  'bucket-list',
  'scratch-card',
  'dice',
  'search',
  'filter',
  'settings',
  'bell',
  'bell-off',
  'moon',
  'sun',
  'palette',
  'refresh',
  'download',
  'upload',
  'lock',
  'shield',
  'key',
  'mail',
  'google',
  'eye',
  'eye-off',
  'link',
  'user',
  'couple',
  'logout',
  'install',
  'info',
  'help',
]);

export const IGNORED_COMMITS = new Set([
  'a561faf', // Commit giới thiệu tính năng "Có gì mới" (meta)
  'ee05304', // docs: PROGRESS log
  '456c798', // build(android): bump versionCode/versionName
]);

/** Nội dung tiếng Việt biên tập sẵn cho các commit nền ngày 25/12/2026. */
export const CURATED_BY_COMMIT = {
  '1e0020f': [
    {
      id: '1e0020f:piggy-bank',
      icon: 'gift',
      title: 'Ống heo & Quỹ hẹn hò chung',
      body: 'Tạo ống heo tiết kiệm cho chuyến đi sắp tới, ghi sổ đi chơi khao nhau hoặc góp đôi 50/50 và hiển thị dấu tiếng Việt rõ nét hơn.',
      cta: { label: 'Mở ống heo', route: '/app/piggy-bank' },
      category: 'feature',
    },
  ],
  d12f9de: [
    {
      id: 'd12f9de:love-foil',
      icon: 'scratch-card',
      title: 'Lớp cào ngày mới kiểu sương kính & dấu sáp',
      body: 'Ảnh đầu ngày nay phủ sương kính mờ ấm cùng dấu sáp trái tim 3D, cào nhẹ hơn hoặc chạm đúp để mở ngay.',
      category: 'ui',
    },
  ],
  c00189e: [
    {
      id: 'c00189e:home-glass',
      icon: 'sparkle',
      title: 'Trang chủ gọn hơn & thẻ Album kính mới',
      body: 'Ở giao diện Liquid Glass, các mục Trang chủ được sắp lại gọn mắt hơn và danh sách Album Kỷ niệm thành dạng viên kính.',
      note: 'Hồ sơ → Giao diện → Liquid Glass',
      category: 'ui',
    },
  ],
  f5da260: [
    {
      id: 'f5da260:glass',
      icon: 'palette',
      title: 'Thêm giao diện kính Liquid Glass',
      body: 'Nút và thanh dưới trong như kính. App vẫn y như cũ cho tới khi bạn tự bật.',
      note: 'Hồ sơ → Giao diện → Kiểu giao diện',
      cta: { label: 'Bật thử', route: '/app/profile', focus: 'skin' },
      category: 'ui',
    },
    {
      id: 'f5da260:square',
      icon: 'polaroid',
      title: 'Ảnh mở to giờ vuông vắn',
      body: 'Chạm một kỷ niệm, ảnh hiện trong khung vuông. Ảnh trong Chat vẫn giữ nguyên khổ.',
      category: 'ui',
    },
    {
      id: 'f5da260:map',
      icon: 'map',
      title: 'Xem địa điểm trên bản đồ dễ hơn',
      body: 'Chạm một nơi, bản đồ tự trượt để thẻ không che mất ghim.',
      cta: { label: 'Xem bản đồ', route: '/app/journey' },
      category: 'ui',
    },
    {
      id: 'f5da260:camera',
      icon: 'camera',
      title: 'Android: đỡ mất ảnh khi chụp',
      body: 'Máy lỡ đóng app khi đang mở camera? Bạn vẫn quay lại đúng màn gửi, ảnh còn nguyên.',
      note: 'Cần cập nhật app Android lên 0.0.8',
      androidOnly: true,
      category: 'feature',
    },
  ],
};

const CONVENTIONAL_RE =
  /^(feat|fix|ui|style|design|docs|chore|test|ci|build|refactor|perf|revert)(?:\(([^)]+)\))?(!)?:\s*(.+)$/i;

const EXCLUDED_TYPES = new Set([
  'docs',
  'chore',
  'test',
  'ci',
  'build',
  'refactor',
  'perf',
  'revert',
]);

const INTERNAL_SCOPES = new Set(['admin', 'docs', 'ci', 'deps', 'handoff', 'test', 'scripts']);

const UI_FIX_KEYWORD_RE =
  /\b(ui|ux|layout|font|theme|skin|glass|modal|viewer|camera|momo|piggy|map|chat|recap|album|sticker|emoji|voice|icon|dark|light)\b|giao diện|hiển thị|cào|ống heo|bản đồ|nhắn tin|nút|bố cục|dấu sáp|lớp cào/i;

const UI_ONLY_KEYWORD_RE =
  /\b(ui|ux|style|design|layout|font|theme|skin|glass|dark|light|css|reorder|polish|redesign)\b|giao diện|bố cục|lớp cào|viên kính|màu/i;

const NON_USER_FILE_RE =
  /^(?:HANDOFF\.md|README\.md|AGENTS\.md|THIRD_PARTY_LICENSES\.md|docs\/|scripts\/|\.github\/|apps\/pwa\/src\/data\/release-notes|apps\/pwa\/src\/ui\/whats-new|apps\/pwa\/src\/styles\/[^/]+\/whats-new)|\.test\.[a-z]+$|\.md$/i;

const USER_FACING_FILE_RE =
  /^(?:apps\/pwa\/src\/|apps\/pwa\/public\/|apps\/android\/app\/src\/|apps\/api\/src\/routes\/)/;

const MARKER_START = '/* @release-notes-json:start */';
const MARKER_END = '/* @release-notes-json:end */';

function normalizePath(filePath) {
  return String(filePath || '').replace(/\\/g, '/').trim();
}

function truncateText(text, maxLen) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, Math.max(0, maxLen - 1)).trim();
  const lastSpace = sliced.lastIndexOf(' ');
  return `${lastSpace > maxLen * 0.55 ? sliced.slice(0, lastSpace) : sliced}…`;
}

function capitalizeFirst(text) {
  const clean = String(text || '').trim();
  if (!clean) return clean;
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

function validateIcon(name, fallback = 'sparkle') {
  const candidate = String(name || '').trim();
  return VALID_ICONS.has(candidate) ? candidate : fallback;
}

function parseTrailers(body) {
  const trailers = {};
  const lines = String(body || '').split(/\r?\n/);
  for (const line of lines) {
    const match = line.match(/^(Whats-New-[A-Za-z-]+):\s*(.+)$/);
    if (match) {
      trailers[match[1].toLowerCase()] = match[2].trim();
    }
  }
  return trailers;
}

function extractFirstCleanParagraph(body) {
  const lines = String(body || '').split(/\r?\n/);
  const kept = [];
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      if (kept.length > 0) break;
      continue;
    }
    if (/^(Whats-New-[A-Za-z-]+|Co-Authored-By|Signed-off-by|Reviewed-by):/i.test(line)) {
      continue;
    }
    if (/^[-*#>[]/.test(line)) continue;
    kept.push(line);
  }
  if (kept.length === 0) return '';
  return truncateText(kept.join(' '), 180);
}

function inferArea(subject, files) {
  const haystack = `${subject} ${files.join(' ')}`.toLowerCase();
  if (/(piggy[-_ ]?bank|momo|ống heo|quỹ hẹn hò)/.test(haystack)) {
    return {
      icon: 'gift',
      cta: { label: 'Mở ống heo', route: '/app/piggy-bank' },
      topic: 'Ống heo',
    };
  }
  if (/(love[-_ ]?journey|journey|bản đồ|\bmap\b)/.test(haystack)) {
    return {
      icon: 'map',
      cta: { label: 'Xem bản đồ', route: '/app/journey' },
      topic: 'Bản đồ',
    };
  }
  if (/(memories|album|polaroid|kỷ niệm)/.test(haystack)) {
    return {
      icon: 'polaroid',
      cta: { label: 'Xem kỷ niệm', route: '/app/memories' },
      topic: 'Kỷ niệm',
    };
  }
  if (/(messages|\bchat\b|sticker|\bboi\b|nhắn tin|tin nhắn)/.test(haystack)) {
    return {
      icon: 'chat',
      cta: { label: 'Mở tin nhắn', route: '/app/messages' },
      topic: 'Nhắn tin',
    };
  }
  if (/(checkin|check-in|camera|chụp ảnh)/.test(haystack)) {
    return {
      icon: 'camera',
      cta: { label: 'Check-in ngay', route: '/app/checkin' },
      topic: 'Check-in',
    };
  }
  if (/(countdown|đếm ngược|lịch hẹn)/.test(haystack)) {
    return {
      icon: 'calendar',
      cta: { label: 'Xem lịch hẹn', route: '/app/countdowns' },
      topic: 'Lịch hẹn',
    };
  }
  if (/(recap|nhìn lại)/.test(haystack)) {
    return {
      icon: 'star',
      cta: { label: 'Xem Recap', route: '/app/recap-album' },
      topic: 'Recap',
    };
  }
  if (/(cards-studio|love[-_ ]?foil|scratch|cào|thiệp)/.test(haystack)) {
    return {
      icon: 'scratch-card',
      topic: 'Lớp cào mới',
    };
  }
  if (/(30-skins|liquid[-_ ]?glass|\bskin\b|\btheme\b|palette|giao diện kính)/.test(haystack)) {
    return {
      icon: 'palette',
      cta: { label: 'Xem giao diện', route: '/app/profile', focus: 'skin' },
      topic: 'Giao diện',
    };
  }
  if (/(profile|hồ sơ)/.test(haystack)) {
    return {
      icon: 'profile',
      cta: { label: 'Mở hồ sơ', route: '/app/profile' },
      topic: 'Hồ sơ',
    };
  }
  return { icon: 'sparkle', topic: 'Cập nhật' };
}

function getTopicLabelForItem(item) {
  const hay = `${item.title} ${item.cta?.route || ''}`.toLowerCase();
  if (/(ống heo|momo|piggy)/.test(hay)) return 'Ống heo';
  if (/(cào|sương kính|dấu sáp|thiệp)/.test(hay)) return 'lớp cào mới';
  if (/(album|kỷ niệm|ảnh mở to)/.test(hay)) return 'album & ảnh';
  if (/(bản đồ|địa điểm|journey)/.test(hay)) return 'bản đồ';
  if (/(tin nhắn|chat|sticker|boi)/.test(hay)) return 'nhắn tin';
  if (/(camera|check-in|chụp)/.test(hay)) return 'camera';
  if (/(lịch hẹn|đếm ngược)/.test(hay)) return 'lịch hẹn';
  if (/(recap)/.test(hay)) return 'Recap';
  if (/(giao diện|liquid glass|trang chủ|theme|skin)/.test(hay)) return 'giao diện';
  return truncateText(item.title, 18);
}

function buildTeaser(items) {
  const topics = [];
  for (const item of items) {
    const label = getTopicLabelForItem(item);
    const normalized = label.toLowerCase();
    if (!topics.some((t) => t.toLowerCase() === normalized)) {
      topics.push(topics.length === 0 ? capitalizeFirst(label) : label);
    }
    if (topics.length >= 3) break;
  }
  if (topics.length === 0) return 'Tính năng & giao diện mới';
  let teaser = topics.join(', ');
  if (teaser.length > 44 && topics.length > 2) {
    teaser = topics.slice(0, 2).join(', ');
  }
  return truncateText(teaser, 44);
}

function formatVnDate(isoString) {
  const ms = Date.parse(isoString);
  const safeMs = Number.isFinite(ms) ? ms : Date.now();
  const vn = new Date(safeMs + 7 * 60 * 60 * 1000);
  const yyyy = String(vn.getUTCFullYear());
  const mm = String(vn.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(vn.getUTCDate()).padStart(2, '0');
  return {
    dateKey: `${yyyy}-${mm}-${dd}`,
    dateLabel: `${dd}/${mm}/${yyyy}`,
  };
}

function cloneItem(item, extras) {
  const cloned = { ...item, ...extras };
  if (item.cta) cloned.cta = { ...item.cta };
  return cloned;
}

/**
 * Phân loại 1 commit xem có nên tự động đưa vào "Có gì mới" hay không.
 * @returns {{ include: true, items: Array<object> } | null}
 */
export function classifyCommit(commit) {
  if (!commit || !commit.hash || !commit.subject) return null;
  const short = String(commit.hash).slice(0, 7);
  const subject = String(commit.subject).trim();
  const body = String(commit.body || '');
  const files = Array.isArray(commit.files) ? commit.files.map(normalizePath).filter(Boolean) : [];

  if (IGNORED_COMMITS.has(short)) return null;
  if (/\[(skip|no)[-\s]?whats[-\s]?new\]/i.test(`${subject}\n${body}`)) return null;

  // 1. Bản biên tập ưu tiên cho các commit nền
  if (Object.prototype.hasOwnProperty.call(CURATED_BY_COMMIT, short)) {
    const items = CURATED_BY_COMMIT[short].map((item) =>
      cloneItem(item, { commitHash: short, publishedAt: commit.date }),
    );
    return { include: true, items };
  }

  // 2. Trailer tường minh từ commit body
  const trailers = parseTrailers(body);
  if (trailers['whats-new-title']) {
    const category = trailers['whats-new-category'] === 'ui' ? 'ui' : 'feature';
    const item = {
      id: `${short}:trailer`,
      icon: validateIcon(trailers['whats-new-icon'], 'sparkle'),
      title: truncateText(trailers['whats-new-title'], 76),
      body:
        truncateText(trailers['whats-new-body'], 180) ||
        extractFirstCleanParagraph(body) ||
        (category === 'ui'
          ? 'Tinh chỉnh giao diện để app gọn đẹp và dễ dùng hơn.'
          : 'Bổ sung tính năng mới cho hai đứa trải nghiệm.'),
      commitHash: short,
      publishedAt: commit.date,
      category,
    };
    if (trailers['whats-new-note']) item.note = truncateText(trailers['whats-new-note'], 90);
    if (trailers['whats-new-route']) {
      item.cta = {
        label: truncateText(trailers['whats-new-cta'] || 'Xem ngay', 28),
        route: trailers['whats-new-route'],
        ...(trailers['whats-new-focus'] === 'skin' ? { focus: 'skin' } : {}),
      };
    }
    if (/^(1|true|yes)$/i.test(trailers['whats-new-android-only'] || '')) {
      item.androidOnly = true;
    }
    return { include: true, items: [item] };
  }

  // 3. Phân tích Conventional Commit
  const conv = subject.match(CONVENTIONAL_RE);
  let category = 'feature';
  let scopes = [];
  let description = subject;

  if (conv) {
    const type = conv[1].toLowerCase();
    scopes = conv[2]
      ? conv[2]
          .split(',')
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean)
      : [];
    description = conv[4].trim();

    if (EXCLUDED_TYPES.has(type)) return null;
    if (scopes.length > 0 && scopes.every((s) => INTERNAL_SCOPES.has(s))) return null;

    // Lọc file nếu git cung cấp danh sách file thay đổi
    const meaningfulFiles = files.filter((f) => !NON_USER_FILE_RE.test(f));
    const userFacingFiles = meaningfulFiles.filter((f) => USER_FACING_FILE_RE.test(f));
    if (files.length > 0 && userFacingFiles.length === 0) return null;

    if (type === 'ui' || type === 'style' || type === 'design') {
      category = 'ui';
    } else if (type === 'fix') {
      const touchesStyles = userFacingFiles.some((f) => f.startsWith('apps/pwa/src/styles/'));
      const touchesUiCode = userFacingFiles.some((f) =>
        /^apps\/pwa\/src\/(pages|components|ui)\//.test(f),
      );
      const matchesUiKeyword = UI_FIX_KEYWORD_RE.test(description);
      if (!(touchesStyles || (touchesUiCode && matchesUiKeyword) || (files.length === 0 && matchesUiKeyword))) {
        return null;
      }
      category = 'ui';
    } else if (type === 'feat') {
      const onlyStyles =
        userFacingFiles.length > 0 && userFacingFiles.every((f) => f.startsWith('apps/pwa/src/styles/'));
      category = onlyStyles || UI_ONLY_KEYWORD_RE.test(description) ? 'ui' : 'feature';
    }
  } else {
    if (/^Merge\s+/i.test(subject)) return null;
    const touchesPwaUi = files.some((f) =>
      /^apps\/pwa\/src\/(pages|components|ui|styles)\//.test(f) && !NON_USER_FILE_RE.test(f),
    );
    if (!touchesPwaUi) return null;
    category = UI_ONLY_KEYWORD_RE.test(subject) ? 'ui' : 'feature';
  }

  // 4. Tạo item tự động thân thiện tiếng Việt
  const meaningfulFiles = files.filter((f) => !NON_USER_FILE_RE.test(f));
  const userFacingFiles = meaningfulFiles.filter((f) => USER_FACING_FILE_RE.test(f));
  const area = inferArea(description, userFacingFiles);
  const bodyParagraph = extractFirstCleanParagraph(body);
  const fallbackBody =
    category === 'ui'
      ? `Tinh chỉnh giao diện mục ${area.topic} để app gọn đẹp và dễ thao tác hơn.`
      : `Tính năng mới ở mục ${area.topic} đã sẵn sàng để hai đứa trải nghiệm.`;

  const onlyAndroidScope = scopes.length === 1 && scopes[0] === 'android';
  const onlyAndroidFiles =
    userFacingFiles.length > 0 && userFacingFiles.every((f) => f.startsWith('apps/android/'));

  const item = {
    id: `${short}:auto`,
    icon: area.icon,
    title: truncateText(capitalizeFirst(description), 76),
    body: bodyParagraph || fallbackBody,
    ...(area.cta ? { cta: { ...area.cta } } : {}),
    ...(onlyAndroidScope || onlyAndroidFiles ? { androidOnly: true } : {}),
    commitHash: short,
    publishedAt: commit.date,
    category,
  };

  return { include: true, items: [item] };
}

/**
 * Hợp nhất các commit mới với dữ liệu `existing` (bảo toàn lịch sử khi clone nông depth=1).
 */
export function mergeReleaseNotes({
  commits = [],
  existing = null,
  sinceDate = DEFAULT_SINCE_DATE,
  maxItems = DEFAULT_MAX_ITEMS,
} = {}) {
  const sinceMs = Date.parse(sinceDate);
  const freshItems = [];

  for (const commit of commits) {
    const commitMs = Date.parse(commit?.date || '');
    if (Number.isFinite(sinceMs) && Number.isFinite(commitMs) && commitMs < sinceMs) {
      continue;
    }
    const result = classifyCommit(commit);
    if (!result?.include) continue;
    for (const item of result.items) {
      freshItems.push(item);
    }
  }

  const seenIds = new Set();
  const seenHashes = new Set();
  const merged = [];

  for (const item of freshItems) {
    if (!item?.id || seenIds.has(item.id)) continue;
    seenIds.add(item.id);
    if (item.commitHash) seenHashes.add(item.commitHash);
    merged.push(item);
  }

  const existingItems = Array.isArray(existing?.items) ? existing.items : [];
  for (const item of existingItems) {
    const itemId = item?.id || item?.title;
    if (!itemId || seenIds.has(itemId)) continue;
    if (item?.commitHash && seenHashes.has(item.commitHash)) continue;
    seenIds.add(itemId);
    merged.push(item);
  }

  // Giữ thứ tự tương đối trong cùng commit, sắp mới nhất lên đầu theo publishedAt.
  const indexed = merged.map((item, idx) => ({ item, idx }));
  indexed.sort((a, b) => {
    const aMs = Date.parse(a.item.publishedAt || existing?.publishedAt || '');
    const bMs = Date.parse(b.item.publishedAt || existing?.publishedAt || '');
    if (Number.isFinite(aMs) && Number.isFinite(bMs) && aMs !== bMs) {
      return bMs - aMs;
    }
    return a.idx - b.idx;
  });

  const finalItems = indexed.slice(0, maxItems).map((entry) => entry.item);
  if (finalItems.length === 0) {
    return existing || {
      id: 'initial',
      dateLabel: formatVnDate(sinceDate).dateLabel,
      publishedAt: sinceDate,
      teaser: 'Tính năng & giao diện mới',
      items: [],
    };
  }

  const newest = finalItems[0];
  const publishedAt = newest.publishedAt || existing?.publishedAt || sinceDate;
  const { dateKey, dateLabel } = formatVnDate(publishedAt);
  const id = `${dateKey}-${newest.commitHash || 'latest'}`;

  return {
    id,
    dateLabel,
    publishedAt,
    teaser: buildTeaser(finalItems),
    items: finalItems,
  };
}

export function parseGeneratedReleaseNotesTs(source) {
  if (!source) return null;
  const startIdx = source.indexOf(MARKER_START);
  const endIdx = source.indexOf(MARKER_END);
  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) return null;
  const rawJson = source.slice(startIdx + MARKER_START.length, endIdx).trim();
  if (!rawJson) return null;
  try {
    return JSON.parse(rawJson);
  } catch {
    return null;
  }
}

export function renderGeneratedReleaseNotesTs(notes) {
  const json = JSON.stringify(notes, null, 2);
  return `// AUTO-GENERATED by scripts/sync-release-notes.mjs — do not edit manually.
// Chạy \`npm run release-notes:sync\` hoặc build PWA để tự động đồng bộ từ commit mới.
import type { ReleaseNotes } from './release-notes';

export const GENERATED_RELEASE_NOTES: ReleaseNotes = ${MARKER_START}
${json}
${MARKER_END};
`;
}

if (typeof process !== 'undefined' && process.env.DEBUG_RELEASE_NOTES === '1') {
  console.log('[release-notes-lib] loaded');
}
