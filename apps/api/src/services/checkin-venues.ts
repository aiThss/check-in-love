import { execute, queryAll } from '../db/d1';
import type { CheckinVenueDto, CheckinVenueRow } from '../db/types';
import { logger } from '../utils/logger';

const D1_VENUE_CHUNK_SIZE = 80;

/**
 * Display-name lookup for curated `vnlogos` venue brands (no banks).
 * Allows `{ venueId: 'highlands' }` without explicit `venueName` to resolve cleanly.
 */
export const VN_VENUE_BRAND_NAMES: Readonly<Record<string, string>> = {
  // Convenience
  gs25: 'GS25',
  'circle-k': 'Circle K',
  familymart: 'FamilyMart',
  '7-eleven': '7-Eleven',
  ministop: 'Ministop',
  // Supermarkets
  winmart: 'WinMart',
  coopmart: 'Co.opmart',
  'bach-hoa-xanh': 'Bách Hoá Xanh',
  aeon: 'AEON',
  'lotte-mart': 'Lotte Mart',
  go: 'GO!',
  'mm-mega-market': 'MM Mega Market',
  // Coffee & fast food
  highlands: 'Highlands Coffee',
  starbucks: 'Starbucks',
  'phuc-long': 'Phúc Long',
  kfc: 'KFC',
  lotteria: 'Lotteria',
  jollibee: 'Jollibee',
  mcdonalds: "McDonald's",
  'pizza-4ps': "Pizza 4P's",
  // Coffee & tea
  katinat: 'Katinat',
  'the-coffee-house': 'The Coffee House',
  'trung-nguyen-legend': 'Trung Nguyên Legend',
  'koi-the': 'Koi Thé',
  'gong-cha': 'Gong Cha',
  mixue: 'Mixue',
  'phe-la': 'Phê La',
  'cong-ca-phe': 'Cộng Cà Phê',
  tocotoco: 'Tocotoco',
  'ong-bau': 'Cà phê Ông Bầu',
  arabica: '%Arabica',
  zangtee: 'ZangTee',
  // Fast food
  dominos: "Domino's Pizza",
  'pizza-hut': 'Pizza Hut',
  'pizza-company': 'The Pizza Company',
  popeyes: 'Popeyes',
  'texas-chicken': 'Texas Chicken',
  'burger-king': 'Burger King',
  subway: 'Subway',
  'banh-mi-huynh-hoa': 'Bánh mì Huỳnh Hoa',
  // Restaurants
  'sushi-hokkaido-sachi': 'Sushi Hokkaido Sachi',
  isushi: 'iSushi',
  'tokyo-deli': 'Tokyo Deli',
  'marukame-udon': 'Marukame Udon',
  'sushi-tei': 'Sushi Tei',
  'al-frescos': "Al Fresco's",
  'nha-hang-ngon': 'Nhà hàng Ngon',
  'pho-thin': 'Phở Thìn',
  'crystal-jade': 'Crystal Jade',
  'wrap-roll': 'Wrap & Roll',
  'quan-bui': 'Quán Bụi',
  // Hotpot & BBQ
  gogi: 'Gogi House',
  manwah: 'Manwah',
  'kichi-kichi': 'Kichi-Kichi',
  dookki: 'Dookki',
  'sumo-bbq': 'Sumo BBQ',
  'king-bbq': 'King BBQ',
  hutong: 'Hutong',
  'lau-phan': 'Lẩu Phan',
  ashima: 'Ashima',
  haidilao: 'Haidilao',
  // Bakeries
  breadtalk: 'BreadTalk',
  givral: 'Givral',
  'tous-les-jours': 'Tous les Jours',
  'paris-baguette': 'Paris Baguette',
  'abc-bakery': 'ABC Bakery',
  'banh-mi-nhu-lan': 'Bánh mì Như Lan',
  // Bars & karaoke
  'pasteur-street': 'Pasteur Street Brewing',
  vuvuzela: 'Vuvuzela',
  'chill-sky-bar': 'Chill Sky Bar',
  icool: 'ICOOL Karaoke',
  // Cinemas & retail hangouts
  cgv: 'CGV',
  'lotte-cinema': 'Lotte Cinema',
  'galaxy-cinema': 'Galaxy Cinema',
  'bhd-star': 'BHD Star',
  uniqlo: 'Uniqlo',
  fahasa: 'Fahasa',
  hasaki: 'Hasaki',
  guardian: 'Guardian',
};

const bootstrappedDbs = new WeakSet<D1Database>();

export async function ensureVenuesSchema(db: D1Database): Promise<void> {
  if (bootstrappedDbs.has(db)) return;
  await execute(
    db,
    `CREATE TABLE IF NOT EXISTS checkin_venues (
      checkin_id TEXT PRIMARY KEY REFERENCES checkins(id) ON DELETE CASCADE,
      venue_id TEXT NOT NULL,
      venue_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
  );
  bootstrappedDbs.add(db);
}

export function normalizeVenueInput(
  rawVenueId: unknown,
  rawVenueName?: unknown,
): CheckinVenueDto | null {
  if (typeof rawVenueId !== 'string') return null;
  const venueId = rawVenueId.normalize('NFC').trim();
  if (!venueId || venueId.length > 64) return null;

  let venueName = '';
  if (typeof rawVenueName === 'string') {
    venueName = rawVenueName.normalize('NFC').trim();
  }
  if (!venueName) {
    venueName = VN_VENUE_BRAND_NAMES[venueId] ?? venueId;
  }
  if (venueName.length > 80) {
    venueName = venueName.slice(0, 80).trim();
  }
  if (!venueName) return null;

  return { id: venueId, name: venueName };
}

export async function saveCheckinVenueBestEffort(
  db: D1Database,
  checkinId: string,
  rawVenueId: unknown,
  rawVenueName?: unknown,
  createdAt = new Date().toISOString(),
): Promise<CheckinVenueDto | null> {
  const venue = normalizeVenueInput(rawVenueId, rawVenueName);
  if (!venue) return null;

  try {
    await ensureVenuesSchema(db);
    await execute(
      db,
      `INSERT INTO checkin_venues (checkin_id, venue_id, venue_name, created_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(checkin_id) DO UPDATE SET
         venue_id = excluded.venue_id,
         venue_name = excluded.venue_name`,
      [checkinId, venue.id, venue.name, createdAt],
    );
    return venue;
  } catch (err) {
    logger.warn('Best-effort checkin venue save failed', {
      checkinId,
      venueId: venue.id,
      err: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

export async function hydrateCheckinDtosWithVenues<T extends { id: string }>(
  db: D1Database,
  dtos: T[],
): Promise<Array<T & { venue: CheckinVenueDto | null }>> {
  if (dtos.length === 0) return [];
  const venueMap = new Map<string, CheckinVenueDto>();

  try {
    await ensureVenuesSchema(db);
    const ids = Array.from(new Set(dtos.map((item) => item.id).filter(Boolean)));
    for (let i = 0; i < ids.length; i += D1_VENUE_CHUNK_SIZE) {
      const chunk = ids.slice(i, i + D1_VENUE_CHUNK_SIZE);
      const placeholders = chunk.map(() => '?').join(', ');
      const rows = await queryAll<CheckinVenueRow>(
        db,
        `SELECT checkin_id, venue_id, venue_name, created_at
         FROM checkin_venues
         WHERE checkin_id IN (${placeholders})`,
        chunk,
      );
      for (const row of rows) {
        venueMap.set(row.checkin_id, {
          id: row.venue_id,
          name: row.venue_name,
        });
      }
    }
  } catch (err) {
    logger.warn('Failed to hydrate checkin venues', {
      err: err instanceof Error ? err.message : String(err),
    });
  }

  return dtos.map((dto) => ({
    ...dto,
    venue: venueMap.get(dto.id) ?? null,
  }));
}
