/* global console, process */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const VNLOGOS_ROOT = path.join(REPO_ROOT, 'node_modules', 'vnlogos');
const META_PATH = path.join(VNLOGOS_ROOT, 'dist', 'meta.json');
const LOGOS_ROOT = path.join(VNLOGOS_ROOT, 'logos');

const PWA_ROOT = path.join(REPO_ROOT, 'apps', 'pwa');
const MANIFEST_PATH = path.join(PWA_ROOT, 'vn-manifest.json');
const PUBLIC_VN_ROOT = path.join(PWA_ROOT, 'public', 'vn');
const GENERATED_TS_PATH = path.join(PWA_ROOT, 'src', 'data', 'vn-assets.ts');

const ALLOWED_BRAND_CATEGORIES = [
  'Coffee & fast food',
  'Coffee & tea',
  'Fast food',
  'Restaurants',
  'Hotpot & BBQ',
  'Bakeries',
  'Bars & karaoke',
  'Convenience',
  'Supermarkets',
  'Entertainment',
];

const DISALLOWED_BRAND_CATEGORIES = new Set([
  'Construction',
  'Building materials',
  'Architecture',
  'Furniture',
  'Electronics & appliances',
  'Computers',
  'Electronics chains',
  'Electronics & retail',
  'Telecom',
  'Ride-hailing',
  'E-commerce',
  'Pharmacy & beauty',
  'Fuel & travel',
]);

// Extra colloquial aliases & false-positive guards for Vietnamese couple captions
const EXTRA_BRAND_ALIASES = {
  highlands: ['highland'],
  'the-coffee-house': ['coffee house'],
  'cong-ca-phe': ['ca phe cong'],
  'kichi-kichi': ['kichi'],
  'pizza-4ps': ['4p'],
  go: ['sieu thi go'],
};

const EXTRA_BRAND_NOT_WITH = {
  'phe-la': ['ca phe la'],
};

const PROVINCE_DEFAULT_ICONS = {
  'ninh-binh': 'trang-an',
  'ha-noi': 'ho-guom',
  'lai-chau': 'deo-o-quy-ho-tam-duong',
  'dien-bien': 'doi-a1-dien-bien-phu',
  'son-la': 'doi-che-moc-chau',
  'lao-cai': 'nha-tho-da-sa-pa',
  'tuyen-quang': 'cao-nguyen-da-dong-van',
  'cao-bang': 'thac-ban-gioc',
  'lang-son': 'mau-son',
  'thai-nguyen': 'ho-ba-be',
  'phu-tho': 'tam-dao-ba-dinh',
  'bac-ninh': 'quan-ho-bac-ninh',
  'quang-ninh': 'hon-trong-mai-ha-long',
  'hung-yen': 'pho-hien-hung-yen',
  'thanh-hoa': 'guong-nuoc-pu-luong',
  'nghe-an': 'lan-chau-cua-lo',
  'quang-tri': 'dong-phong-nha',
  hue: 'ngo-mon-hue',
  'da-nang': 'cau-rong-da-nang',
  'quang-ngai': 'cong-to-vo-ly-son',
  'gia-lai': 'eo-gio-quy-nhon',
  'dak-lak': 'ganh-da-dia',
  'khanh-hoa': 'thap-ba-po-nagar',
  'lam-dong': 'ga-da-lat',
  'ho-chi-minh': 'nha-tho-duc-ba-sai-gon',
  'dong-nai': 'bau-sau-cat-tien',
  'tay-ninh': 'nui-ba-den',
  'vinh-long': 'keo-dua-ben-tre',
  'can-tho': 'cho-noi-cai-rang',
  'an-giang': 'dinh-cau-phu-quoc',
  'ca-mau': 'mui-ca-mau',
};

function createManifestFromMeta(meta) {
  const allowedSet = new Set(ALLOWED_BRAND_CATEGORIES);
  const selectedBrands = meta.brands.filter((brand) => allowedSet.has(brand.category));

  const names = {
    dishes: Object.fromEntries(meta.dishes.map((d) => [d.id, d.name])),
    lines: Object.fromEntries(meta.lines.map((l) => [l.id, l.name])),
    brands: Object.fromEntries(selectedBrands.map((b) => [b.id, b.name])),
  };

  return {
    version: meta.version,
    allowedBrandCategories: ALLOWED_BRAND_CATEGORIES,
    dishes: meta.dishes.map((d) => d.id),
    lines: meta.lines.map((l) => l.id),
    brands: selectedBrands.map((b) => b.id),
    names,
  };
}

function validateManifest(manifest, meta) {
  if ('banks' in manifest || 'pro' in manifest) {
    throw new Error('vn-manifest.json must NEVER include banks or pro collections.');
  }

  const allowedSet = new Set(ALLOWED_BRAND_CATEGORIES);
  for (const cat of manifest.allowedBrandCategories || []) {
    if (!allowedSet.has(cat) || DISALLOWED_BRAND_CATEGORIES.has(cat)) {
      throw new Error(`Disallowed brand category in vn-manifest.json: "${cat}"`);
    }
  }

  const bankIds = new Set((meta.banks || []).map((b) => b.id));
  const dishById = new Map((meta.dishes || []).map((d) => [d.id, d]));
  const lineById = new Map((meta.lines || []).map((l) => [l.id, l]));
  const brandById = new Map((meta.brands || []).map((b) => [b.id, b]));

  const dishes = (manifest.dishes || []).map((id) => {
    const dish = dishById.get(id);
    if (!dish) throw new Error(`Unknown dish id in vn-manifest.json: "${id}"`);
    return dish;
  });

  const lines = (manifest.lines || []).map((id) => {
    const line = lineById.get(id);
    if (!line) throw new Error(`Unknown line id in vn-manifest.json: "${id}"`);
    return line;
  });

  const brands = (manifest.brands || []).map((id) => {
    const brand = brandById.get(id);
    if (!brand) {
      if (bankIds.has(id)) {
        throw new Error(`Bank id "${id}" is strictly forbidden in vn-manifest.json!`);
      }
      throw new Error(`Unknown brand id in vn-manifest.json: "${id}"`);
    }
    if (!allowedSet.has(brand.category) || DISALLOWED_BRAND_CATEGORIES.has(brand.category)) {
      throw new Error(
        `Brand "${id}" belongs to excluded category "${brand.category}" and cannot be synced.`,
      );
    }
    if (!brand.logo?.file || brand.logo.file.includes('pro/') || brand.logo.file.includes('banks/')) {
      throw new Error(`Brand "${id}" has missing or forbidden logo path "${brand.logo?.file}".`);
    }
    return brand;
  });

  return { dishes, lines, brands };
}

function cleanAndPrepareDirs() {
  // Strictly guarantee banks and pro directories never exist
  fs.rmSync(path.join(PUBLIC_VN_ROOT, 'banks'), { recursive: true, force: true });
  fs.rmSync(path.join(PUBLIC_VN_ROOT, 'pro'), { recursive: true, force: true });

  for (const sub of ['dishes', 'lines', 'brands']) {
    const dir = path.join(PUBLIC_VN_ROOT, sub);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
  }
}

function directoryBytes(dirPath) {
  let total = 0;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) total += directoryBytes(full);
    else total += fs.statSync(full).size;
  }
  return total;
}

function buildProvincesMetadata(lines) {
  const map = new Map();
  for (const line of lines) {
    let prov = map.get(line.province);
    if (!prov) {
      const cleanName = String(line.provinceName || '').replace(/\s+mới$/u, '').trim();
      prov = {
        id: line.province,
        name: cleanName || line.provinceName,
        rawName: line.provinceName,
        region: line.region,
        oldProvinces: [],
        defaultIconId: PROVINCE_DEFAULT_ICONS[line.province] || line.id,
      };
      map.set(line.province, prov);
    }
    if (line.oldProvince) {
      for (const part of String(line.oldProvince).split(',').map((s) => s.trim()).filter(Boolean)) {
        if (!prov.oldProvinces.includes(part)) {
          prov.oldProvinces.push(part);
        }
      }
    }
  }

  const lineIdSet = new Set(lines.map((l) => l.id));
  return [...map.values()].map((prov) => ({
    ...prov,
    defaultIconId: lineIdSet.has(prov.defaultIconId)
      ? prov.defaultIconId
      : lines.find((l) => l.province === prov.id)?.id || '',
  }));
}

function generateVnAssetsTs({ version, dishes, lines, provinces, brands }) {
  // Compact tuple tables keep JS bundle tiny (~6 KB gzipped) while hydrating full typed objects at load.
  const dishRows = dishes.map((d) => [
    d.id,
    d.name,
    d.english,
    d.region,
    d.place,
    d.background,
    d.color,
    d.seal[0],
    d.seal[1],
  ]);

  const lineRows = lines.map((l) => [
    l.id,
    l.name,
    l.province,
    l.oldProvince || '',
    l.place || '',
  ]);

  const venueRows = brands.map((b) => {
    const mergedAliases = [...new Set([...(b.aliases || []), ...(EXTRA_BRAND_ALIASES[b.id] || [])])];
    const mergedNotWith = [...new Set([...(b.notWith || []), ...(EXTRA_BRAND_NOT_WITH[b.id] || [])])];
    return mergedNotWith.length > 0
      ? [b.id, b.name, b.mark, b.background, b.foreground, b.category, mergedAliases, mergedNotWith]
      : [b.id, b.name, b.mark, b.background, b.foreground, b.category, mergedAliases];
  });

  const dishRowsCode = dishRows.map((row) => `  ${JSON.stringify(row)},`).join('\n');
  const lineRowsCode = lineRows.map((row) => `  ${JSON.stringify(row)},`).join('\n');
  const venueRowsCode = venueRows.map((row) => `  ${JSON.stringify(row)},`).join('\n');

  return `// AUTO-GENERATED by scripts/vnlogos-sync.mjs from vnlogos@${version} + apps/pwa/vn-manifest.json.
// Typed metadata & matchers only — zero inline SVG/base64 payloads in the JS bundle.

export type VnRegion = 'bac' | 'trung' | 'nam';

export type VnVenueCategoryKey =
  | 'Coffee & fast food'
  | 'Coffee & tea'
  | 'Fast food'
  | 'Restaurants'
  | 'Hotpot & BBQ'
  | 'Bakeries'
  | 'Bars & karaoke'
  | 'Convenience'
  | 'Supermarkets'
  | 'Entertainment';

export interface VnDish {
  readonly id: string;
  readonly name: string;
  readonly english: string;
  readonly region: VnRegion;
  readonly place: string;
  readonly background: string;
  readonly color: string;
  readonly seal: readonly [string, string];
  readonly iconUrl: string;
  readonly sealUrl: string;
}

export interface VnLineIcon {
  readonly id: string;
  readonly name: string;
  readonly province: string;
  readonly provinceName: string;
  readonly region: VnRegion;
  readonly oldProvince: string;
  readonly place: string;
  readonly iconUrl: string;
}

export interface VnProvince {
  readonly id: string;
  readonly name: string;
  readonly rawName: string;
  readonly region: VnRegion;
  readonly oldProvinces: readonly string[];
  readonly defaultIconId: string;
}

export interface VnVenueCategory {
  readonly id: VnVenueCategoryKey;
  readonly label: string;
}

export interface VnVenue {
  readonly id: string;
  readonly name: string;
  readonly mark: string;
  readonly background: string;
  readonly foreground: string;
  readonly aliases: readonly string[];
  readonly notWith?: readonly string[];
  readonly category: VnVenueCategoryKey;
  readonly logoUrl: string;
}

export interface VnLineSuggestion {
  iconId: string;
  provinceId: string;
}

export const VN_ASSETS_VERSION = ${JSON.stringify(version)} as const;

export const VN_VENUE_CATEGORIES: readonly VnVenueCategory[] = [
  { id: 'Coffee & tea', label: 'Cà phê & Trà sữa' },
  { id: 'Coffee & fast food', label: 'Chuỗi cà phê & Ăn nhanh' },
  { id: 'Hotpot & BBQ', label: 'Lẩu & Nướng' },
  { id: 'Restaurants', label: 'Nhà hàng' },
  { id: 'Fast food', label: 'Đồ ăn nhanh' },
  { id: 'Bakeries', label: 'Tiệm bánh' },
  { id: 'Entertainment', label: 'Rạp phim & Giải trí' },
  { id: 'Bars & karaoke', label: 'Bar & Karaoke' },
  { id: 'Convenience', label: 'Cửa hàng tiện lợi' },
  { id: 'Supermarkets', label: 'Siêu thị & TTTM' },
];

export const VN_PROVINCES: readonly VnProvince[] = ${JSON.stringify(provinces, null, 2)};

const provinceByIdMap = new Map<string, VnProvince>(VN_PROVINCES.map((p) => [p.id, p]));

const RAW_DISHES: readonly (readonly [string, string, string, VnRegion, string, string, string, string, string])[] = [
${dishRowsCode}
];

export const VN_DISHES: readonly VnDish[] = RAW_DISHES.map(
  ([id, name, english, region, place, background, color, sealTop, sealBottom]) => ({
    id,
    name,
    english,
    region,
    place,
    background,
    color,
    seal: [sealTop, sealBottom] as const,
    iconUrl: \`/vn/dishes/\${id}.svg\`,
    sealUrl: \`/vn/dishes/\${id}-seal.svg\`,
  }),
);

const RAW_LINES: readonly (readonly [string, string, string, string, string])[] = [
${lineRowsCode}
];

export const VN_LINES: readonly VnLineIcon[] = RAW_LINES.map(
  ([id, name, province, oldProvince, place]) => {
    const prov = provinceByIdMap.get(province);
    return {
      id,
      name,
      province,
      provinceName: prov?.rawName ?? province,
      region: prov?.region ?? 'bac',
      oldProvince,
      place,
      iconUrl: \`/vn/lines/\${id}.svg\`,
    };
  },
);

type RawVenueTuple =
  | readonly [string, string, string, string, string, VnVenueCategoryKey, readonly string[]]
  | readonly [string, string, string, string, string, VnVenueCategoryKey, readonly string[], readonly string[]];

const RAW_VENUES: readonly RawVenueTuple[] = [
${venueRowsCode}
];

export const VN_VENUES: readonly VnVenue[] = RAW_VENUES.map((row) => {
  const [id, name, mark, background, foreground, category, aliases, notWith] = row;
  return notWith
    ? { id, name, mark, background, foreground, aliases, notWith, category, logoUrl: \`/vn/brands/\${id}.webp\` }
    : { id, name, mark, background, foreground, aliases, category, logoUrl: \`/vn/brands/\${id}.webp\` };
});

const dishByIdMap = new Map<string, VnDish>(VN_DISHES.map((d) => [d.id, d]));
const lineByIdMap = new Map<string, VnLineIcon>(VN_LINES.map((l) => [l.id, l]));
const venueByIdMap = new Map<string, VnVenue>(VN_VENUES.map((v) => [v.id, v]));

const linesByProvinceMap = (() => {
  const map = new Map<string, VnLineIcon[]>();
  for (const line of VN_LINES) {
    const bucket = map.get(line.province);
    if (bucket) bucket.push(line);
    else map.set(line.province, [line]);
  }
  return map;
})();

export function getDishById(id: string | null | undefined): VnDish | undefined {
  if (!id) return undefined;
  return dishByIdMap.get(id.trim());
}

export function getDishIconUrl(id: string): string {
  return \`/vn/dishes/\${encodeURIComponent(id.trim())}.svg\`;
}

export function getDishSealUrl(id: string): string {
  return \`/vn/dishes/\${encodeURIComponent(id.trim())}-seal.svg\`;
}

export function getLineIconById(id: string | null | undefined): VnLineIcon | undefined {
  if (!id) return undefined;
  return lineByIdMap.get(id.trim());
}

export function getLineIconUrl(id: string): string {
  return \`/vn/lines/\${encodeURIComponent(id.trim())}.svg\`;
}

export function getLineIconsByProvince(provinceId: string | null | undefined): readonly VnLineIcon[] {
  if (!provinceId) return [];
  return linesByProvinceMap.get(provinceId.trim()) ?? [];
}

export function getProvinceById(provinceId: string | null | undefined): VnProvince | undefined {
  if (!provinceId) return undefined;
  return provinceByIdMap.get(provinceId.trim());
}

export function getVenueById(id: string | null | undefined): VnVenue | undefined {
  if (!id) return undefined;
  return venueByIdMap.get(id.trim());
}

export function getVenueLogoUrl(id: string): string {
  return \`/vn/brands/\${encodeURIComponent(id.trim())}.webp\`;
}

/** Accent-insensitive Vietnamese word tokenizer ("Đà Lạt" -> ["da", "lat"], "TP.HCM" -> ["tp", "hcm"]). */
export function normalizeVnTokens(text: string | null | undefined): string[] {
  if (!text) return [];
  return String(text)
    .normalize('NFD')
    .replace(/[\\u0300-\\u036f]/g, '')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .split(/[^\\p{L}\\p{N}]+/u)
    .filter(Boolean);
}

function findPhraseIndex(needle: readonly string[], haystack: readonly string[]): number {
  if (needle.length === 0 || needle.length > haystack.length) return -1;
  for (let start = 0; start + needle.length <= haystack.length; start += 1) {
    let ok = true;
    for (let i = 0; i < needle.length; i += 1) {
      if (haystack[start + i] !== needle[i]) {
        ok = false;
        break;
      }
    }
    if (ok) return start;
  }
  return -1;
}

function sameTokens(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((word, idx) => word === b[idx]);
}

interface PlaceAliasRule {
  readonly phrases: readonly string[];
  readonly iconId: string;
  readonly provinceId: string;
  readonly tier: 1 | 2;
}

// Curated Vietnam travel, island, mountain, bay & city aliases (tier 1 = specific destination, tier 2 = city/province)
const PLACE_ALIAS_RULES: readonly PlaceAliasRule[] = [
  // Lâm Đồng · Đà Lạt · Bình Thuận · Đắk Nông
  { phrases: ['da lat', 'dalat', 'ho xuan huong', 'tiem ca phe tui mo to'], iconId: 'ga-da-lat', provinceId: 'lam-dong', tier: 1 },
  { phrases: ['langbiang', 'lang biang', 'lac duong'], iconId: 'langbiang-lam-vien', provinceId: 'lam-dong', tier: 1 },
  { phrases: ['bao loc', 'baoloc'], iconId: 'tra-blao-bao-loc', provinceId: 'lam-dong', tier: 1 },
  { phrases: ['ta dung', 'tadung', 'dak nong'], iconId: 'ho-ta-dung', provinceId: 'lam-dong', tier: 1 },
  { phrases: ['mui ne', 'muine', 'phan thiet', 'phanthiet', 'binh thuan', 'phu quy', 'dao phu quy'], iconId: 'thap-po-sah-inu', provinceId: 'lam-dong', tier: 1 },
  { phrases: ['bau trang'], iconId: 'bau-trang-bac-binh', provinceId: 'lam-dong', tier: 1 },
  { phrases: ['ke ga', 'hai dang ke ga'], iconId: 'hai-dang-ke-ga', provinceId: 'lam-dong', tier: 1 },

  // Quảng Ninh · Hạ Long · Cô Tô · Yên Tử
  { phrases: ['ha long', 'halong', 'vinh ha long', 'bai chay', 'tuan chau'], iconId: 'hon-trong-mai-ha-long', provinceId: 'quang-ninh', tier: 1 },
  { phrases: ['co to', 'coto', 'dao co to'], iconId: 'hai-dang-co-to', provinceId: 'quang-ninh', tier: 1 },
  { phrases: ['yen tu', 'yentu'], iconId: 'thap-hue-quang-yen-tu', provinceId: 'quang-ninh', tier: 1 },
  { phrases: ['van don', 'quan lan', 'minh chau'], iconId: 'dua-boi-quan-lan-van-don', provinceId: 'quang-ninh', tier: 1 },
  { phrases: ['mong cai', 'tra co'], iconId: 'dinh-tra-co-mong-cai', provinceId: 'quang-ninh', tier: 1 },
  { phrases: ['binh lieu'], iconId: 'dan-tinh-tay-binh-lieu', provinceId: 'quang-ninh', tier: 1 },

  // Đà Nẵng · Hội An · Quảng Nam
  { phrases: ['hoi an', 'hoian', 'pho co hoi an', 'chua cau'], iconId: 'chua-cau-hoi-an', provinceId: 'da-nang', tier: 1 },
  { phrases: ['ba na', 'bana', 'ba na hills', 'cau vang', 'cau rong', 'song han', 'my khe'], iconId: 'cau-rong-da-nang', provinceId: 'da-nang', tier: 1 },
  { phrases: ['son tra', 'ban dao son tra', 'chua linh ung'], iconId: 'vooc-cha-va-son-tra', provinceId: 'da-nang', tier: 1 },
  { phrases: ['ngu hanh son'], iconId: 'ngu-hanh-son-da-nang', provinceId: 'da-nang', tier: 1 },
  { phrases: ['deo hai van', 'hai van quan'], iconId: 'hai-van-quan', provinceId: 'da-nang', tier: 1 },
  { phrases: ['cu lao cham'], iconId: 'cu-lao-cham', provinceId: 'da-nang', tier: 1 },
  { phrases: ['my son', 'thanh dia my son'], iconId: 'thap-my-son', provinceId: 'da-nang', tier: 1 },
  { phrases: ['da nang', 'danang'], iconId: 'cau-rong-da-nang', provinceId: 'da-nang', tier: 2 },

  // Lào Cai · Sa Pa · Yên Bái
  { phrases: ['sa pa', 'sapa', 'ban cat cat', 'muong hoa'], iconId: 'nha-tho-da-sa-pa', provinceId: 'lao-cai', tier: 1 },
  { phrases: ['fansipan', 'phan xi pang', 'dinh fansipan'], iconId: 'dinh-fansipan', provinceId: 'lao-cai', tier: 1 },
  { phrases: ['y ty', 'yty'], iconId: 'nha-trinh-tuong-y-ty', provinceId: 'lao-cai', tier: 1 },
  { phrases: ['mu cang chai', 'khau pha', 'tu le', 'tram tau'], iconId: 'ruong-bac-thang-mu-cang-chai', provinceId: 'lao-cai', tier: 1 },
  { phrases: ['bac ha'], iconId: 'dinh-hoang-a-tuong', provinceId: 'lao-cai', tier: 1 },

  // An Giang · Phú Quốc · Kiên Giang
  { phrases: ['phu quoc', 'phuquoc', 'dao ngoc', 'duong dong', 'an thoi', 'hon thom', 'nam du', 'quan dao nam du'], iconId: 'dinh-cau-phu-quoc', provinceId: 'an-giang', tier: 1 },
  { phrases: ['ha tien'], iconId: 'thach-dong-ha-tien', provinceId: 'an-giang', tier: 1 },
  { phrases: ['rach gia'], iconId: 'dinh-nguyen-trung-truc-rach-gia', provinceId: 'an-giang', tier: 1 },
  { phrases: ['chau doc', 'nui sam'], iconId: 'ba-chua-xu-nui-sam', provinceId: 'an-giang', tier: 1 },
  { phrases: ['tra su', 'rung tram tra su', 'tri ton', 'bay nui'], iconId: 'rung-tram-tra-su', provinceId: 'an-giang', tier: 1 },

  // Khánh Hoà · Nha Trang · Ninh Thuận
  { phrases: ['nha trang', 'nhatrang', 'cam ranh', 'vinwonders', 'hon tre', 'hon mun', 'ninh van'], iconId: 'thap-ba-po-nagar', provinceId: 'khanh-hoa', tier: 1 },
  { phrases: ['vinh hy', 'nui chua', 'hang rai', 'binh hung', 'binh ba'], iconId: 'nui-chua', provinceId: 'khanh-hoa', tier: 1 },
  { phrases: ['phan rang', 'thap cham', 'ninh thuan'], iconId: 'thap-po-klong-garai', provinceId: 'khanh-hoa', tier: 1 },

  // TP.HCM · Sài Gòn · Vũng Tàu · Côn Đảo
  { phrases: ['vung tau', 'vungtau', 'ho tram', 'long hai', 'ba ria'], iconId: 'tuong-chua-kito-vua-vung-tau', provinceId: 'ho-chi-minh', tier: 1 },
  { phrases: ['con dao', 'condao'], iconId: 'rua-bien-con-dao', provinceId: 'ho-chi-minh', tier: 1 },
  { phrases: ['ben thanh', 'cho ben thanh'], iconId: 'cho-ben-thanh', provinceId: 'ho-chi-minh', tier: 1 },
  { phrases: ['cu chi', 'dia dao cu chi'], iconId: 'dia-dao-cu-chi', provinceId: 'ho-chi-minh', tier: 1 },
  { phrases: ['can gio'], iconId: 'rung-sac-can-gio', provinceId: 'ho-chi-minh', tier: 1 },
  { phrases: ['sai gon', 'saigon', 'tp hcm', 'tphcm', 'ho chi minh', 'hcm', 'thao dien', 'nguyen hue', 'ben bach dang'], iconId: 'nha-tho-duc-ba-sai-gon', provinceId: 'ho-chi-minh', tier: 2 },

  // Gia Lai · Quy Nhơn · Bình Định
  { phrases: ['quy nhon', 'quynhon', 'eo gio', 'ky co', 'nhon ly', 'hon kho'], iconId: 'eo-gio-quy-nhon', provinceId: 'gia-lai', tier: 1 },
  { phrases: ['pleiku', 'bien ho', 'chu dang ya'], iconId: 'bien-ho-pleiku', provinceId: 'gia-lai', tier: 1 },

  // Ninh Bình · Tràng An · Tam Cốc · Hà Nam · Nam Định
  { phrases: ['trang an', 'trangan', 'ninh binh', 'ninhbinh'], iconId: 'trang-an', provinceId: 'ninh-binh', tier: 1 },
  { phrases: ['tam coc', 'tamcoc', 'bich dong'], iconId: 'tam-coc', provinceId: 'ninh-binh', tier: 1 },
  { phrases: ['hang mua'], iconId: 'hang-mua', provinceId: 'ninh-binh', tier: 1 },
  { phrases: ['hoa lu', 'co do hoa lu'], iconId: 'hoa-lu', provinceId: 'ninh-binh', tier: 1 },
  { phrases: ['bai dinh', 'chua bai dinh'], iconId: 'bai-dinh', provinceId: 'ninh-binh', tier: 1 },
  { phrases: ['tam chuc', 'chua tam chuc'], iconId: 'tam-chuc', provinceId: 'ninh-binh', tier: 1 },
  { phrases: ['hai hau', 'nha tho do'], iconId: 'nha-tho-hai-ly', provinceId: 'ninh-binh', tier: 1 },

  // Tuyên Quang · Hà Giang · Đồng Văn
  { phrases: ['ha giang', 'hagiang', 'dong van', 'meo vac', 'quan ba', 'yen minh'], iconId: 'cao-nguyen-da-dong-van', provinceId: 'tuyen-quang', tier: 1 },
  { phrases: ['lung cu', 'cot co lung cu', 'lo lo chai'], iconId: 'cot-co-lung-cu', provinceId: 'tuyen-quang', tier: 1 },
  { phrases: ['ma pi leng', 'nho que', 'song nho que', 'hem tu san'], iconId: 'ma-pi-leng', provinceId: 'tuyen-quang', tier: 1 },
  { phrases: ['hoang su phi'], iconId: 'ruong-bac-thang-hoang-su-phi', provinceId: 'tuyen-quang', tier: 1 },
  { phrases: ['na hang'], iconId: 'na-hang-lam-binh', provinceId: 'tuyen-quang', tier: 1 },

  // Sơn La · Mộc Châu · Tà Xùa
  { phrases: ['moc chau', 'mocchau', 'doi che moc chau', 'na ka'], iconId: 'doi-che-moc-chau', provinceId: 'son-la', tier: 1 },
  { phrases: ['ta xua', 'taxua', 'song lung khung long'], iconId: 'song-lung-khung-long-ta-xua', provinceId: 'son-la', tier: 1 },
  { phrases: ['pha din', 'deo pha din'], iconId: 'deo-pha-din-thuan-chau', provinceId: 'son-la', tier: 1 },

  // Huế · Hà Nội · Cần Thơ & other famous destinations
  { phrases: ['dai noi', 'hoang thanh hue', 'kinh thanh hue'], iconId: 'ngo-mon-hue', provinceId: 'hue', tier: 1 },
  { phrases: ['truong tien', 'cau truong tien', 'song huong'], iconId: 'cau-truong-tien', provinceId: 'hue', tier: 1 },
  { phrases: ['lang co', 'vinh lang co'], iconId: 'vinh-lang-co', provinceId: 'hue', tier: 1 },
  { phrases: ['hue', 'co do hue'], iconId: 'ngo-mon-hue', provinceId: 'hue', tier: 2 },

  { phrases: ['ho guom', 'ho hoan kiem', 'hoan kiem', 'pho co ha noi', 'nha tho lon'], iconId: 'ho-guom', provinceId: 'ha-noi', tier: 1 },
  { phrases: ['van mieu', 'khue van cac'], iconId: 'khue-van-cac', provinceId: 'ha-noi', tier: 1 },
  { phrases: ['ho tay', 'tay ho'], iconId: 'tra-sen', provinceId: 'ha-noi', tier: 1 },
  { phrases: ['long bien', 'cau long bien'], iconId: 'cau-long-bien', provinceId: 'ha-noi', tier: 1 },
  { phrases: ['bat trang'], iconId: 'gom-bat-trang', provinceId: 'ha-noi', tier: 1 },
  { phrases: ['ba vi', 'son tay', 'duong lam'], iconId: 'duong-lam', provinceId: 'ha-noi', tier: 1 },
  { phrases: ['ha noi', 'hanoi', 'thu do'], iconId: 'ho-guom', provinceId: 'ha-noi', tier: 2 },

  { phrases: ['cai rang', 'cho noi cai rang', 'ben ninh kieu', 'ninh kieu'], iconId: 'cho-noi-cai-rang', provinceId: 'can-tho', tier: 1 },
  { phrases: ['can tho', 'cantho'], iconId: 'cho-noi-cai-rang', provinceId: 'can-tho', tier: 2 },

  { phrases: ['phu yen', 'phuyen', 'tuy hoa', 'ganh da dia', 'mui dien', 'hoa vang tren co xanh'], iconId: 'ganh-da-dia', provinceId: 'dak-lak', tier: 1 },
  { phrases: ['buon ma thuot', 'ban me', 'bmt'], iconId: 'ca-phe-buon-ma-thuot', provinceId: 'dak-lak', tier: 1 },
  { phrases: ['mang den', 'mangden', 'kon tum'], iconId: 'mang-den-kon-plong', provinceId: 'quang-ngai', tier: 1 },
  { phrases: ['ly son', 'dao ly son'], iconId: 'cong-to-vo-ly-son', provinceId: 'quang-ngai', tier: 1 },
  { phrases: ['phong nha', 'ke bang', 'son doong', 'quang binh', 'dong hoi', 'nhat le'], iconId: 'dong-phong-nha', provinceId: 'quang-tri', tier: 1 },
  { phrases: ['tam dao', 'tamdao', 'dai lai'], iconId: 'tam-dao-ba-dinh', provinceId: 'phu-tho', tier: 1 },
  { phrases: ['mai chau', 'maichau', 'hoa binh', 'thung nai'], iconId: 'nha-san-muong-hoa-binh', provinceId: 'phu-tho', tier: 1 },
  { phrases: ['ban gioc', 'thac ban gioc', 'pac bo', 'suoi le nin'], iconId: 'thac-ban-gioc', provinceId: 'cao-bang', tier: 1 },
  { phrases: ['ba be', 'ho ba be', 'bac kan'], iconId: 'ho-ba-be', provinceId: 'thai-nguyen', tier: 1 },
  { phrases: ['mau son'], iconId: 'mau-son', provinceId: 'lang-son', tier: 1 },
  { phrases: ['pu luong', 'puluong'], iconId: 'guong-nuoc-pu-luong', provinceId: 'thanh-hoa', tier: 1 },
  { phrases: ['sam son', 'hai tien'], iconId: 'hon-trong-mai-sam-son', provinceId: 'thanh-hoa', tier: 1 },
  { phrases: ['cua lo', 'thanh chuong'], iconId: 'lan-chau-cua-lo', provinceId: 'nghe-an', tier: 1 },
  { phrases: ['nui ba den'], iconId: 'nui-ba-den', provinceId: 'tay-ninh', tier: 1 },
  { phrases: ['cat tien', 'nam cat tien', 'tri an', 'ho tri an'], iconId: 'bau-sau-cat-tien', provinceId: 'dong-nai', tier: 1 },
  { phrases: ['dat mui', 'mui ca mau'], iconId: 'mui-ca-mau', provinceId: 'ca-mau', tier: 1 },
];

interface CompiledPlaceCandidate {
  readonly tokens: readonly string[];
  readonly joinedLen: number;
  readonly iconId: string;
  readonly provinceId: string;
  readonly tier: 1 | 2 | 3;
}

let compiledPlaceCandidates: CompiledPlaceCandidate[] | null = null;

function getPlaceCandidates(): CompiledPlaceCandidate[] {
  if (compiledPlaceCandidates) return compiledPlaceCandidates;
  const list: CompiledPlaceCandidate[] = [];

  for (const rule of PLACE_ALIAS_RULES) {
    if (!lineByIdMap.has(rule.iconId)) continue;
    for (const phrase of rule.phrases) {
      const toks = normalizeVnTokens(phrase);
      if (toks.length === 0) continue;
      list.push({
        tokens: toks,
        joinedLen: toks.join('').length,
        iconId: rule.iconId,
        provinceId: rule.provinceId,
        tier: rule.tier,
      });
    }
  }

  // Index all 496 landmark names (>= 2 tokens)
  for (const line of VN_LINES) {
    const toks = normalizeVnTokens(line.name);
    if (toks.length >= 2) {
      list.push({
        tokens: toks,
        joinedLen: toks.join('').length,
        iconId: line.id,
        provinceId: line.province,
        tier: 2,
      });
    }
  }

  // Index all 31 province names & pre-merger province names
  for (const prov of VN_PROVINCES) {
    if (!prov.defaultIconId) continue;
    for (const label of [prov.name, prov.rawName, ...prov.oldProvinces]) {
      const toks = normalizeVnTokens(label);
      if (toks.length === 0) continue;
      list.push({
        tokens: toks,
        joinedLen: toks.join('').length,
        iconId: prov.defaultIconId,
        provinceId: prov.id,
        tier: 3,
      });
    }
  }

  compiledPlaceCandidates = list;
  return list;
}

/**
 * Suggests a landmark line icon and province from an album or journey place title.
 * Accent-insensitive, whole-word safe, prioritizing specific destinations over province names.
 */
export function suggestLineIconForName(name: string): VnLineSuggestion | null {
  const words = normalizeVnTokens(name);
  if (words.length === 0) return null;

  let best: { candidate: CompiledPlaceCandidate; start: number } | null = null;
  for (const candidate of getPlaceCandidates()) {
    const start = findPhraseIndex(candidate.tokens, words);
    if (start < 0) continue;
    if (
      !best ||
      candidate.tier < best.candidate.tier ||
      (candidate.tier === best.candidate.tier &&
        (candidate.joinedLen > best.candidate.joinedLen ||
          (candidate.joinedLen === best.candidate.joinedLen && start < best.start)))
    ) {
      best = { candidate, start };
    }
  }

  return best
    ? { iconId: best.candidate.iconId, provinceId: best.candidate.provinceId }
    : null;
}

interface CompiledVenueEntry {
  readonly venue: VnVenue;
  readonly aliases: readonly (readonly string[])[];
  readonly notWith: readonly (readonly string[])[];
}

let compiledVenueEntries: CompiledVenueEntry[] | null = null;

function getCompiledVenues(): CompiledVenueEntry[] {
  if (compiledVenueEntries) return compiledVenueEntries;
  compiledVenueEntries = VN_VENUES.map((venue) => {
    const seen = new Set<string>();
    const aliases: string[][] = [];
    for (const raw of [venue.name, ...venue.aliases]) {
      const toks = normalizeVnTokens(raw);
      const key = toks.join(' ');
      if (toks.length > 0 && !seen.has(key)) {
        seen.add(key);
        aliases.push(toks);
      }
    }
    const notWith = (venue.notWith ?? [])
      .map((item) => normalizeVnTokens(item))
      .filter((toks) => toks.length > 0);
    return { venue, aliases, notWith };
  });
  return compiledVenueEntries;
}

/**
 * Whole-word accent-insensitive venue matcher for free-form check-in captions.
 * Honors \`aliases\` and \`notWith\`, and guards short words (like "go" vs "ghế gỗ", or "phê là" vs "Phê La").
 */
export function suggestVenueFromCaption(caption: string): VnVenue | null {
  if (!caption || !caption.trim()) return null;
  const words = normalizeVnTokens(caption);
  if (words.length === 0) return null;

  const hasExplicitGoBang = /(?:^|[^\\p{L}\\p{N}])go!(?=$|[^\\p{L}\\p{N}])/iu.test(caption);
  const hasAccentedCopulaPheLa = /phê\\s+là(?=$|[^\\p{L}\\p{N}])/iu.test(caption);

  let best: { venue: VnVenue; start: number; length: number } | null = null;

  for (const entry of getCompiledVenues()) {
    if (entry.notWith.some((blocked) => findPhraseIndex(blocked, words) >= 0)) {
      continue;
    }
    if (entry.venue.id === 'phe-la' && hasAccentedCopulaPheLa) {
      continue;
    }

    for (const alias of entry.aliases) {
      const joined = alias.join('');
      let start: number;

      if (joined.length <= 2) {
        // Short 1-2 char names like "GO!" never match bare words in sentences ("ghế gỗ", "let's go")
        // unless written explicitly as "GO!" with exclamation mark.
        if (entry.venue.id === 'go' && joined === 'go') {
          start = hasExplicitGoBang ? findPhraseIndex(alias, words) : -1;
        } else {
          start = sameTokens(words, alias) && joined.length >= 2 ? 0 : -1;
        }
      } else {
        start = findPhraseIndex(alias, words);
      }

      if (start < 0) continue;
      const length = joined.length;
      if (
        !best ||
        start < best.start ||
        (start === best.start && length > best.length)
      ) {
        best = { venue: entry.venue, start, length };
      }
    }
  }

  return best ? best.venue : null;
}

/**
 * Searches curated venues by query and optional category.
 * Uses whole-word and word-start prefix matching (accent-insensitive) while honoring \`aliases\` and \`notWith\`.
 */
export function searchVenues(query: string, category?: string): VnVenue[] {
  const normalizedCategory = category?.trim();
  const filterByCategory = Boolean(normalizedCategory && normalizedCategory !== 'all');
  const queryWords = normalizeVnTokens(query);

  if (queryWords.length === 0) {
    return filterByCategory
      ? VN_VENUES.filter((v) => v.category === normalizedCategory)
      : [...VN_VENUES];
  }

  const scored: Array<{ venue: VnVenue; rank: number; lengthDelta: number }> = [];

  for (const entry of getCompiledVenues()) {
    if (filterByCategory && entry.venue.category !== normalizedCategory) continue;
    if (entry.notWith.some((blocked) => findPhraseIndex(blocked, queryWords) >= 0)) continue;

    let bestRank = Number.POSITIVE_INFINITY;
    let bestDelta = Number.POSITIVE_INFINITY;

    for (const alias of entry.aliases) {
      if (sameTokens(alias, queryWords)) {
        bestRank = Math.min(bestRank, 0);
        bestDelta = 0;
        continue;
      }

      const exactIdx = findPhraseIndex(queryWords, alias);
      if (exactIdx >= 0) {
        const rank = exactIdx === 0 ? 1 : 2;
        if (rank < bestRank) {
          bestRank = rank;
          bestDelta = alias.length - queryWords.length;
        }
        continue;
      }

      // Word-prefix matching when every query token has >= 2 chars (never matches mid-word substrings)
      if (queryWords.every((qw) => qw.length >= 2) && queryWords.length <= alias.length) {
        let prefixMatch = false;
        for (let start = 0; start + queryWords.length <= alias.length; start += 1) {
          const allMatch = queryWords.every((qw, idx) => alias[start + idx].startsWith(qw));
          if (allMatch) {
            prefixMatch = true;
            const rank = start === 0 ? 3 : 4;
            if (rank < bestRank) {
              bestRank = rank;
              bestDelta = alias.join('').length - queryWords.join('').length;
            }
            break;
          }
        }
        if (prefixMatch) continue;
      }
    }

    if (Number.isFinite(bestRank)) {
      scored.push({ venue: entry.venue, rank: bestRank, lengthDelta: bestDelta });
    }
  }

  scored.sort((a, b) => a.rank - b.rank || a.lengthDelta - b.lengthDelta);
  return scored.map((item) => item.venue);
}
`;
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const meta = JSON.parse(fs.readFileSync(META_PATH, 'utf8'));

  if (args.has('--init-manifest') || !fs.existsSync(MANIFEST_PATH)) {
    const initialManifest = createManifestFromMeta(meta);
    fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(initialManifest, null, 2)}\n`, 'utf8');
    console.log(`[vnlogos:sync] Wrote manifest: ${path.relative(REPO_ROOT, MANIFEST_PATH)}`);
  }

  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  const { dishes, lines, brands } = validateManifest(manifest, meta);

  cleanAndPrepareDirs();

  // 1) Copy dish SVGs (<id>.svg and <id>-seal.svg)
  let dishSvgCount = 0;
  for (const dish of dishes) {
    const iconSrc = path.join(LOGOS_ROOT, dish.logos.icon.file);
    const sealSrc = path.join(LOGOS_ROOT, dish.logos.seal.file);
    fs.copyFileSync(iconSrc, path.join(PUBLIC_VN_ROOT, 'dishes', `${dish.id}.svg`));
    fs.copyFileSync(sealSrc, path.join(PUBLIC_VN_ROOT, 'dishes', `${dish.id}-seal.svg`));
    dishSvgCount += 2;
  }

  // 2) Copy 24px landmark line SVGs (<id>.svg)
  for (const line of lines) {
    const lineSrc = path.join(LOGOS_ROOT, line.logo.file);
    fs.copyFileSync(lineSrc, path.join(PUBLIC_VN_ROOT, 'lines', `${line.id}.svg`));
  }

  // 3) Convert curated merchant brand PNGs to 96x96 WebP (quality: 86)
  await Promise.all(
    brands.map(async (brand) => {
      const pngSrc = path.join(LOGOS_ROOT, brand.logo.file);
      const webpDest = path.join(PUBLIC_VN_ROOT, 'brands', `${brand.id}.webp`);
      await sharp(pngSrc)
        .resize(96, 96, {
          fit: 'contain',
          background: { r: 0, g: 0, b: 0, alpha: 0 },
        })
        .webp({ quality: 86 })
        .toFile(webpDest);
    }),
  );

  // 4) Generate typed metadata + helpers in apps/pwa/src/data/vn-assets.ts
  const provinces = buildProvincesMetadata(lines);
  const tsSource = generateVnAssetsTs({
    version: manifest.version || meta.version,
    dishes,
    lines,
    provinces,
    brands,
  });
  fs.mkdirSync(path.dirname(GENERATED_TS_PATH), { recursive: true });
  fs.writeFileSync(GENERATED_TS_PATH, tsSource, 'utf8');

  const dishesBytes = directoryBytes(path.join(PUBLIC_VN_ROOT, 'dishes'));
  const linesBytes = directoryBytes(path.join(PUBLIC_VN_ROOT, 'lines'));
  const brandsBytes = directoryBytes(path.join(PUBLIC_VN_ROOT, 'brands'));
  const totalBytes = dishesBytes + linesBytes + brandsBytes;
  const tsBytes = fs.statSync(GENERATED_TS_PATH).size;

  const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
  console.log(`[vnlogos:sync] Synced vnlogos@${meta.version}:`);
  console.log(`  dishes : ${dishes.length} dishes (${dishSvgCount} SVGs) — ${kb(dishesBytes)}`);
  console.log(`  lines  : ${lines.length} line icons (${provinces.length} provinces) — ${kb(linesBytes)}`);
  console.log(`  brands : ${brands.length} WebP tiles (96x96, q=86) — ${kb(brandsBytes)}`);
  console.log(`  total public/vn/ : ${kb(totalBytes)}`);
  console.log(`  generated TS     : ${path.relative(REPO_ROOT, GENERATED_TS_PATH)} (${kb(tsBytes)})`);
}

main().catch((error) => {
  console.error('[vnlogos:sync] Failed:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
