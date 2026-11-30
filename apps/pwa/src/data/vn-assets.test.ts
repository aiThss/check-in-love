// @vitest-environment jsdom
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  VN_DISHES,
  VN_LINES,
  VN_PROVINCES,
  VN_VENUES,
  VN_VENUE_CATEGORIES,
  getDishById,
  getLineIconById,
  getLineIconsByProvince,
  getVenueById,
  searchVenues,
  suggestLineIconForName,
  suggestVenueFromCaption,
} from './vn-assets';
import {
  clampVenueTileSize,
  createVnDishArt,
  createVnLineIcon,
  createVnVenueChip,
} from '../ui/vn-icon';

const REPO_ROOT = path.resolve(__dirname, '../../../..');
const PWA_ROOT = path.resolve(__dirname, '../..');

describe('vnlogos Foundation — Metadata, Place/Venue Matchers, UI & Sync Check', () => {
  it('ships exact curated counts with zero excluded categories or inline SVG/base64 payloads', () => {
    expect(VN_DISHES).toHaveLength(36);
    expect(VN_LINES).toHaveLength(496);
    expect(VN_PROVINCES).toHaveLength(31);
    expect(VN_VENUES).toHaveLength(77);
    expect(VN_VENUE_CATEGORIES).toHaveLength(10);

    expect(getDishById('pho-bo')?.name).toBe('Phở bò');
    expect(getDishById('pho-bo')?.iconUrl).toBe('/vn/dishes/pho-bo.svg');
    expect(getDishById('pho-bo')?.sealUrl).toBe('/vn/dishes/pho-bo-seal.svg');
    expect(getLineIconById('trang-an')?.province).toBe('ninh-binh');
    expect(getLineIconsByProvince('lam-dong')).toHaveLength(16);
    expect(getVenueById('highlands')?.logoUrl).toBe('/vn/brands/highlands.webp');

    const allowedCats = new Set(VN_VENUE_CATEGORIES.map((c) => c.id));
    for (const venue of VN_VENUES) {
      expect(allowedCats.has(venue.category)).toBe(true);
    }

    // Forbidden categories/banks must never appear in VN_VENUES
    const forbiddenIds = ['vcb', 'tcb', 'grab', 'shopee', 'the-gioi-di-dong', 'pharmacity', 'viettel', 'coteccons'];
    for (const id of forbiddenIds) {
      expect(getVenueById(id)).toBeUndefined();
    }

    // Ensure generated TS contains zero inline SVG markup or base64 data URIs
    const tsSource = fs.readFileSync(path.join(PWA_ROOT, 'src/data/vn-assets.ts'), 'utf8');
    expect(tsSource).not.toContain('<svg');
    expect(tsSource).not.toContain('data:image/');
  });

  it('maps Vietnamese travel destinations & aliases accent-insensitively via suggestLineIconForName', () => {
    const cases: Array<[string, string, string?]> = [
      ['Chuyến đi Đà Lạt mộng mơ', 'lam-dong', 'ga-da-lat'],
      ['Dalat 2026', 'lam-dong', 'ga-da-lat'],
      ['Mũi Né mùa hè', 'lam-dong', 'thap-po-sah-inu'],
      ['Phan Thiết cùng anh', 'lam-dong', 'thap-po-sah-inu'],
      ['Vịnh Hạ Long', 'quang-ninh', 'hon-trong-mai-ha-long'],
      ['Đảo Cô Tô', 'quang-ninh', 'hai-dang-co-to'],
      ['Chùa Yên Tử', 'quang-ninh', 'thap-hue-quang-yen-tu'],
      ['Phố cổ Hội An', 'da-nang', 'chua-cau-hoi-an'],
      ['Bà Nà Hills', 'da-nang', 'cau-rong-da-nang'],
      ['Cầu Rồng Đà Nẵng', 'da-nang', 'cau-rong-da-nang'],
      ['Săn mây Sa Pa', 'lao-cai', 'nha-tho-da-sa-pa'],
      ['Đỉnh Fansipan', 'lao-cai', 'dinh-fansipan'],
      ['Hoàng hôn Phú Quốc', 'an-giang', 'dinh-cau-phu-quoc'],
      ['Biển Nha Trang', 'khanh-hoa', 'thap-ba-po-nagar'],
      ['Cuối tuần đi Vũng Tàu', 'ho-chi-minh', 'tuong-chua-kito-vua-vung-tau'],
      ['Côn Đảo bình yên', 'ho-chi-minh', 'rua-bien-con-dao'],
      ['Dạo phố Sài Gòn', 'ho-chi-minh', 'nha-tho-duc-ba-sai-gon'],
      ['Foodtour TP.HCM', 'ho-chi-minh', 'nha-tho-duc-ba-sai-gon'],
      ['Biển Quy Nhơn', 'gia-lai', 'eo-gio-quy-nhon'],
      ['Ninh Bình', 'ninh-binh', 'trang-an'],
      ['Chèo đò Tràng An', 'ninh-binh', 'trang-an'],
      ['Tam Cốc mùa lúa chín', 'ninh-binh', 'tam-coc'],
      ['Phượt Hà Giang', 'tuyen-quang', 'cao-nguyen-da-dong-van'],
      ['Phố cổ Đồng Văn', 'tuyen-quang', 'cao-nguyen-da-dong-van'],
      ['Đồi chè Mộc Châu', 'son-la', 'doi-che-moc-chau'],
      ['Thương về Huế', 'hue', 'ngo-mon-hue'],
      ['Thu Hà Nội', 'ha-noi', 'ho-guom'],
      ['Chợ nổi Cần Thơ', 'can-tho', 'cho-noi-cai-rang'],
      ['chuyen di hoi an khong dau', 'da-nang', 'chua-cau-hoi-an'],
    ];

    for (const [input, expectedProvince, expectedIcon] of cases) {
      const match = suggestLineIconForName(input);
      expect(match, `Expected match for "${input}"`).not.toBeNull();
      expect(match?.provinceId, `Province mismatch for "${input}"`).toBe(expectedProvince);
      if (expectedIcon) {
        expect(match?.iconId, `Icon mismatch for "${input}"`).toBe(expectedIcon);
      }
      expect(getLineIconById(match?.iconId)).toBeDefined();
    }

    // Unrelated everyday album titles must return null (no false positives)
    expect(suggestLineIconForName('Kỷ niệm 1 năm yêu nhau')).toBeNull();
    expect(suggestLineIconForName('Nấu cơm tối ở nhà')).toBeNull();
    expect(suggestLineIconForName('')).toBeNull();
  });

  it('matches venues whole-word & accent-insensitively in suggestVenueFromCaption and searchVenues with zero false positives', () => {
    expect(suggestVenueFromCaption('Trốn mưa ngồi Highlands uống trà sen')?.id).toBe('highlands');
    expect(suggestVenueFromCaption('Ghé phuc long mua trà đào sữa')?.id).toBe('phuc-long');
    expect(suggestVenueFromCaption('Đêm khuya tạt GS25 ăn mì trộn')?.id).toBe('gs25');
    expect(suggestVenueFromCaption('Đi gs 25 mua kem')?.id).toBe('gs25');
    expect(suggestVenueFromCaption('Xem phim khuya ở CGV cùng em')?.id).toBe('cgv');
    expect(suggestVenueFromCaption('Hẹn hò Pizza 4Ps kỷ niệm tháng mới')?.id).toBe('pizza-4ps');
    expect(suggestVenueFromCaption('Ngồi Phê La uống ô long sữa')?.id).toBe('phe-la');
    expect(suggestVenueFromCaption('Đi siêu thị GO! mua đồ nấu lẩu')?.id).toBe('go');

    // Strict anti-false-positive checks on short & colliding Vietnamese/English words
    expect(suggestVenueFromCaption('Ngồi ghế gỗ ngoài ban công ngắm mưa')).toBeNull();
    expect(suggestVenueFromCaption("Let's go dạo phố cuối tuần")).toBeNull();
    expect(suggestVenueFromCaption('Cà phê là chân ái mỗi buổi sáng')).toBeNull();
    expect(suggestVenueFromCaption('Hôm nay ở nhà xem mèo ngủ ngon lành')).toBeNull();
    expect(suggestVenueFromCaption('Đi dạo bờ hồ hóng gió mát')).toBeNull();

    // Search & category filtering
    const coffeeResults = searchVenues('phuc long', 'Coffee & fast food');
    expect(coffeeResults[0]?.id).toBe('phuc-long');
    expect(searchVenues('phuc long', 'Entertainment')).toHaveLength(0);
    expect(searchVenues('', 'Convenience')).toHaveLength(5);
  });

  it('renders createVnLineIcon & createVnVenueChip with strict 20-24px clamping and unknown/onerror fallbacks', () => {
    // 1) Valid line icon uses CSS mask-image + currentColor
    const validLine = createVnLineIcon('trang-an', { size: 24 });
    expect(validLine.classList.contains('c-vn-line-icon--masked')).toBe(true);
    expect(validLine.dataset.vnLineId).toBe('trang-an');
    expect(validLine.style.getPropertyValue('--vn-line-mask')).toContain('/vn/lines/trang-an.svg');

    // 2) Unknown or missing line icon falls back cleanly to icon('map')
    const unknownLine = createVnLineIcon('removed-future-id');
    expect(unknownLine.classList.contains('c-vn-line-icon--fallback')).toBe(true);
    expect(unknownLine.dataset.vnLineFallback).toBe('map');
    expect(unknownLine.querySelector('svg[data-cil-icon="map"]')).not.toBeNull();

    const emptyLine = createVnLineIcon(null);
    expect(emptyLine.querySelector('svg[data-cil-icon="map"]')).not.toBeNull();

    // 3) Venue chip strictly clamps tile size to 20..24px (never > 28px) and handles onerror fallback
    expect(clampVenueTileSize(64)).toBe(24);
    expect(clampVenueTileSize(10)).toBe(20);

    const onRemove = vi.fn();
    const highlandsChip = createVnVenueChip(
      { id: 'highlands', name: 'Highlands Coffee' },
      { size: 48, onRemove },
    );
    expect(highlandsChip.style.getPropertyValue('--vn-venue-tile')).toBe('24px');

    const logoImg = highlandsChip.querySelector<HTMLImageElement>('img.c-vn-venue-chip__logo');
    expect(logoImg).not.toBeNull();
    expect(logoImg?.getAttribute('alt')).toBe('');
    expect(logoImg?.getAttribute('src')).toBe('/vn/brands/highlands.webp');
    expect(logoImg?.width).toBeLessThanOrEqual(24);

    // Simulate broken image load -> automatic colored mark fallback
    logoImg?.dispatchEvent(new Event('error'));
    const tileAfterError = highlandsChip.querySelector<HTMLElement>('.c-vn-venue-chip__tile');
    expect(tileAfterError?.classList.contains('is-fallback')).toBe(true);
    expect(tileAfterError?.dataset.vnFallbackMark).toBe('H');
    expect(tileAfterError?.querySelector('img')).toBeNull();
    expect(tileAfterError?.textContent).toBe('H');

    const removeBtn = highlandsChip.querySelector<HTMLButtonElement>('.c-vn-venue-chip__remove');
    expect(removeBtn?.getAttribute('aria-label')).toContain('Highlands Coffee');
    removeBtn?.click();
    expect(onRemove).toHaveBeenCalledTimes(1);

    // 4) Unknown venue ID renders colored 1-4 char mark immediately without broken <img>
    const unknownChip = createVnVenueChip({ id: 'legacy-deleted-brand', name: 'Tiệm Cà Phê Mơ' });
    const unknownTile = unknownChip.querySelector<HTMLElement>('.c-vn-venue-chip__tile');
    expect(unknownTile?.classList.contains('is-fallback')).toBe(true);
    expect(unknownTile?.querySelector('img')).toBeNull();
    expect(unknownTile?.textContent).toBe('TCP');
    expect(unknownChip.querySelector('.c-vn-venue-chip__name')?.textContent).toBe('Tiệm Cà Phê Mơ');

    // 5) Dish art helper renders SVG and falls back on unknown ID
    const phoArt = createVnDishArt('pho-bo', { size: 96, variant: 'seal' });
    expect(phoArt.querySelector('img')?.getAttribute('src')).toBe('/vn/dishes/pho-bo-seal.svg');
    const fallbackArt = createVnDishArt('unknown-dish');
    expect(fallbackArt.querySelector('svg')).not.toBeNull();
  });

  it('reports added, removed, and renamed dishes/lines/brands via vnlogos-check.mjs --meta-file without modifying files', () => {
    const manifestPath = path.join(PWA_ROOT, 'vn-manifest.json');
    const manifestBefore = fs.readFileSync(manifestPath, 'utf8');

    const realMetaPath = path.join(REPO_ROOT, 'node_modules/vnlogos/dist/meta.json');
    const meta = JSON.parse(fs.readFileSync(realMetaPath, 'utf8')) as {
      version: string;
      dishes: Array<{ id: string; name: string }>;
      lines: Array<{ id: string; name: string }>;
      brands: Array<{ id: string; name: string; category: string }>;
    };

    // Mutate a copy:
    // - Dishes: remove `xoi-xeo`, rename `pho-bo` display name, add `banh-mi-chao`
    meta.dishes = meta.dishes.filter((d) => d.id !== 'xoi-xeo');
    const pho = meta.dishes.find((d) => d.id === 'pho-bo');
    if (pho) pho.name = 'Phở bò tái lăn';
    meta.dishes.push({ ...meta.dishes[0], id: 'banh-mi-chao', name: 'Bánh mì chảo' });

    // - Lines: remove `tam-coc`, rename `trang-an` ID -> `quan-the-trang-an` (same name), add `cau-the-huc`
    const trangAn = meta.lines.find((l) => l.id === 'trang-an');
    if (trangAn) trangAn.id = 'quan-the-trang-an';
    meta.lines = meta.lines.filter((l) => l.id !== 'tam-coc');
    meta.lines.push({ ...meta.lines[0], id: 'cau-the-huc', name: 'Cầu Thê Húc' });

    // - Brands: remove `ministop`, rename `katinat` display name, add `cheese-coffee` in allowed category
    meta.brands = meta.brands.filter((b) => b.id !== 'ministop');
    const katinat = meta.brands.find((b) => b.id === 'katinat');
    if (katinat) katinat.name = 'Katinat Coffee & Tea House';
    meta.brands.push({
      ...meta.brands[0],
      id: 'cheese-coffee',
      name: 'Cheese Coffee',
      category: 'Coffee & tea',
    });

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vnlogos-check-test-'));
    const tmpMetaFile = path.join(tmpDir, 'meta-modified.json');
    fs.writeFileSync(tmpMetaFile, JSON.stringify(meta), 'utf8');

    try {
      const output = execFileSync(
        process.execPath,
        [path.join(REPO_ROOT, 'scripts/vnlogos-check.mjs'), '--meta-file', tmpMetaFile, '--skip-npm'],
        { encoding: 'utf8' },
      );

      // Dishes assertions
      expect(output).toContain('[added]   banh-mi-chao (Bánh mì chảo)');
      expect(output).toContain('[removed] xoi-xeo (Xôi xéo)');
      expect(output).toContain('[renamed] pho-bo: "Phở bò" -> "Phở bò tái lăn"');

      // Lines assertions
      expect(output).toContain('[added]   cau-the-huc (Cầu Thê Húc)');
      expect(output).toContain('[removed] tam-coc (Tam Cốc)');
      expect(output).toContain('[renamed] trang-an -> quan-the-trang-an (Tràng An)');

      // Brands assertions
      expect(output).toContain('[added]   cheese-coffee (Cheese Coffee)');
      expect(output).toContain('[removed] ministop (Ministop)');
      expect(output).toContain('[renamed] katinat: "Katinat" -> "Katinat Coffee & Tea House"');
      expect(output).toContain('Status: CHANGES DETECTED');

      // Manifest file must remain 100% untouched
      expect(fs.readFileSync(manifestPath, 'utf8')).toBe(manifestBefore);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
