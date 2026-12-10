import { normalizeVnTokens } from './vn-assets';

export type EmojiCategoryId = 'smileys' | 'gestures' | 'hearts' | 'food' | 'activity';

export interface EmojiCategoryMeta {
  readonly id: EmojiCategoryId;
  readonly label: string;
  readonly keywords: string;
}

export interface EmojiEntry {
  readonly emoji: string;
  readonly category: EmojiCategoryId;
  readonly label: string;
  readonly searchTokens: readonly string[];
}

export const RECENT_EMOJIS_STORAGE_KEY = 'lovecheck_ui_v2_recent_emojis';
export const MAX_RECENT_EMOJIS = 8;

export const DEFAULT_RECENT_EMOJIS: readonly string[] = [
  '❤️',
  '😂',
  '🥹',
  '🥰',
  '🔥',
  '👍',
  '🫶',
  '✨',
];

export const EMOJI_CATEGORIES: readonly EmojiCategoryMeta[] = [
  { id: 'smileys', label: 'Cảm xúc', keywords: 'cam xuc mat cuoi smileys face' },
  { id: 'gestures', label: 'Cử chỉ', keywords: 'cu chi tay gestures hand' },
  { id: 'hearts', label: 'Tình yêu', keywords: 'tinh yeu tim hoa hearts love symbol' },
  { id: 'food', label: 'Đồ ăn', keywords: 'do an uong mon ngon food drink' },
  { id: 'activity', label: 'Hoạt động', keywords: 'hoat dong du lich tiec activity travel' },
];

type RawEmojiTuple = readonly [emoji: string, label: string, keywords: string];

const RAW_BY_CATEGORY: Record<EmojiCategoryId, readonly RawEmojiTuple[]> = {
  smileys: [
    ['😀', 'Cười tươi', 'cuoi tuoi vui grin smile happy'],
    ['😃', 'Cười rạng rỡ', 'cuoi rang ro vui big smile happy'],
    ['😄', 'Cười híp mắt', 'cuoi hip mat vui happy beam'],
    ['😁', 'Cười nhe răng', 'cuoi nhe rang haha beam'],
    ['😆', 'Cười sảng khoái', 'cuoi sang khoai haha laugh'],
    ['😅', 'Cười trừ', 'cuoi tru do mo hoi phew sweat'],
    ['😂', 'Cười ra nước mắt', 'cuoi ra nuoc mat haha joy tears laugh'],
    ['🤣', 'Cười lăn lộn', 'cuoi lan lon haha rofl laugh'],
    ['😊', 'Mỉm cười ngại', 'mim cuoi ngai hien blush smile'],
    ['😇', 'Thiên thần', 'thien than ngoan angel halo'],
    ['🙂', 'Cười nhẹ', 'cuoi nhe ok slight smile'],
    ['😉', 'Nháy mắt', 'nhay mat tha thinh wink'],
    ['😍', 'Mê mẩn', 'me man mat tim yeu heart eyes love'],
    ['🥰', 'Yêu thương', 'yeu thuong ngot ngao love hearts'],
    ['😘', 'Hôn gió', 'hon gio chu moi kiss love'],
    ['😋', 'Ngon quá', 'ngon qua them an yum tasty'],
    ['😎', 'Ngầu lòi', 'ngau loi kinh ram cool sunglasses'],
    ['🤩', 'Lấp lánh ngưỡng mộ', 'lap lanh nguong mo wow star struck'],
    ['🥳', 'Tiệc tùng', 'tiec tung chuc mung sinh nhat party celebrate'],
    ['🥹', 'Xúc động rưng rưng', 'xuc dong rung rung cam dong thuong holding tears'],
    ['🤔', 'Suy nghĩ', 'suy nghi thac mac hmm thinking'],
    ['😮', 'Bất ngờ', 'bat ngo o oa wow surprised'],
    ['😲', 'Ngạc nhiên', 'ngac nhien soc astonished'],
    ['😳', 'Đỏ mặt ngại', 'do mat ngai xau ho flushed shy'],
    ['🥺', 'Năn nỉ nhớ nhung', 'nan ni nho nhung thuong pleading miss'],
    ['😢', 'Buồn rơi lệ', 'buon roi le khoc sad tear'],
    ['😭', 'Khóc to', 'khoc to oa oa buon sob cry'],
    ['😤', 'Dỗi hờn', 'doi hon gian huff pout'],
    ['😡', 'Giận dữ', 'gian du cau angry mad'],
    ['🫠', 'Tan chảy', 'tan chay met luoi melting'],
    ['😴', 'Buồn ngủ', 'buon ngu zzz sleepy sleep'],
    ['🤒', 'Ốm mệt', 'om met sot benh sick ill'],
  ],
  gestures: [
    ['🫶', 'Bắn tim bằng tay', 'ban tim tay yeu heart hands love'],
    ['👍', 'Thích / Ok', 'thich ok duoc tot thumbs up like'],
    ['👎', 'Không thích', 'khong thich che thumbs down dislike'],
    ['👏', 'Vỗ tay', 'vo tay gioi qua clap applause'],
    ['🙌', 'Hoan hô', 'hoan ho tuyet voi raise hands hooray'],
    ['🙏', 'Cảm ơn / Xin', 'cam on xin nan ni pray thanks please'],
    ['👋', 'Vẫy tay chào', 'vay tay chao hi bye wave hello'],
    ['🤝', 'Bắt tay chốt kèo', 'bat tay chot keo dong y handshake deal'],
    ['✌️', 'Chữ V chiến thắng', 'chu v chien thang peace victory'],
    ['🤞', 'Chúc may mắn', 'chuc may man cau nguyen fingers crossed luck'],
    ['🤟', 'Yêu bạn', 'yeu ban rock love you'],
    ['👌', 'Chuẩn luôn', 'chuan luon ok fine'],
    ['🤙', 'Gọi nhé', 'goi nhe alo call me shaka'],
    ['👊', 'Cụng tay', 'cung tay fist bump'],
    ['✊', 'Cố lên', 'co len quyet tam fist cheer'],
    ['💪', 'Mạnh mẽ cố lên', 'manh me co len gym muscle strong'],
    ['🤲', 'Nâng niu', 'nang niu open hands'],
    ['🫂', 'Ôm chặt', 'om chat an ui hug embrace'],
    ['👀', 'Hóng chuyện', 'hong chuyen nhin liem eyes look'],
    ['🙋', 'Giơ tay', 'gio tay co mat raise hand'],
    ['🙆', 'Đồng ý', 'dong y ok gesture yes'],
    ['🙅', 'Từ chối', 'tu choi khong no gesture'],
    ['🤷', 'Bó tay chịu thua', 'bo tay chiu thua khong biet shrug'],
    ['🤦', 'Ôi trời ơi', 'oi troi oi bo tay facepalm'],
    ['💁', 'Tự tin chảnh', 'tu tin chanh info desk'],
    ['🙇', 'Xin lỗi cúi đầu', 'xin loi cui dau bow sorry'],
    ['💃', 'Nhảy múa', 'nhay mua quay dance'],
    ['🕺', 'Quẩy lên', 'quay len nhay dance disco'],
    ['💅', 'Sang chảnh', 'sang chanh nail polish'],
    ['🤳', 'Tự sướng', 'tu suong chup anh selfie'],
    ['✍️', 'Ghi chép', 'ghi chep viet write'],
    ['🫡', 'Rõ thưa sếp', 'ro thua sep chao salute'],
  ],
  hearts: [
    ['❤️', 'Trái tim đỏ', 'trai tim do yeu red heart love'],
    ['🩷', 'Trái tim hồng', 'trai tim hong yeu pink heart love'],
    ['🧡', 'Trái tim cam', 'trai tim cam orange heart'],
    ['💛', 'Trái tim vàng', 'trai tim vang yellow heart'],
    ['💚', 'Trái tim xanh lá', 'trai tim xanh la green heart'],
    ['💙', 'Trái tim xanh dương', 'trai tim xanh duong blue heart'],
    ['💜', 'Trái tim tím', 'trai tim tim purple heart'],
    ['🤍', 'Trái tim trắng', 'trai tim trang white heart'],
    ['🖤', 'Trái tim đen', 'trai tim den black heart'],
    ['🤎', 'Trái tim nâu', 'trai tim nau brown heart'],
    ['💖', 'Tim lấp lánh', 'tim lap lanh yeu sparkling heart'],
    ['💕', 'Hai trái tim', 'hai trai tim doi yeu two hearts'],
    ['💞', 'Tim xoay vòng', 'tim xoay vong revolving hearts'],
    ['💓', 'Tim đập rộn ràng', 'tim dap ron rang beating heart'],
    ['💗', 'Tim lớn dần', 'tim lon dan growing heart'],
    ['💘', 'Tim mũi tên', 'tim mui ten cupid heart arrow'],
    ['💝', 'Tim gói nơ', 'tim goi no qua heart ribbon'],
    ['💌', 'Thư tình', 'thu tinh thiep love letter'],
    ['💔', 'Tan vỡ', 'tan vo buon broken heart'],
    ['💐', 'Bó hoa tươi', 'bo hoa tuoi tang bouquet flowers'],
    ['🌹', 'Hoa hồng', 'hoa hong tang rose love'],
    ['🌷', 'Hoa tulip', 'hoa tulip flower'],
    ['🎀', 'Nơ xinh', 'no xinh de thuong ribbon bow'],
    ['🧸', 'Gấu bông', 'gau bong de thuong teddy bear'],
    ['💯', 'Một trăm điểm', 'mot tram diem tuyet doi hundred perfect'],
    ['✨', 'Lấp lánh', 'lap lanh dep sparkles shine'],
    ['🔥', 'Cháy quá', 'chay qua nong hot fire lit'],
    ['⭐', 'Ngôi sao', 'ngoi sao star'],
    ['🌟', 'Sao sáng', 'sao sang glowing star'],
    ['💫', 'Sao băng', 'sao bang dizzy star'],
    ['🎵', 'Nốt nhạc', 'not nhac hat music note song'],
    ['💬', 'Tin nhắn', 'tin nhan noi chuyen speech bubble chat'],
  ],
  food: [
    ['🍜', 'Phở / Mì nóng', 'pho mi bun ramen noodles soup'],
    ['🍲', 'Lẩu nóng', 'lau nong an chung hotpot stew'],
    ['🥖', 'Bánh mì', 'banh mi baguette bread'],
    ['🥟', 'Há cảo / Bánh bao', 'ha cao banh bao dumpling'],
    ['🍣', 'Sushi', 'sushi nhat ban'],
    ['🍙', 'Cơm nắm', 'com nam onigiri rice ball'],
    ['🍕', 'Pizza', 'pizza banh'],
    ['🍔', 'Burger', 'burger banh mi kep'],
    ['🍟', 'Khoai tây chiên', 'khoai tay chien fries'],
    ['🌮', 'Taco', 'taco'],
    ['🍗', 'Gà rán', 'ga ran dui ga chicken'],
    ['🥗', 'Salad', 'salad rau xanh healthy'],
    ['🍎', 'Táo đỏ', 'tao do trai cay apple'],
    ['🍓', 'Dâu tây', 'dau tay ngot strawberry'],
    ['🍑', 'Đào tiên', 'dao tien peach'],
    ['🍉', 'Dưa hấu', 'dua hau mat watermelon'],
    ['🍋', 'Chanh vàng', 'chanh vang chua lemon'],
    ['🥑', 'Quả bơ', 'qua bo avocado'],
    ['🥭', 'Xoài chín', 'xoai chin mango'],
    ['🍒', 'Cherry', 'cherry anh dao'],
    ['🍰', 'Bánh kem', 'banh kem ngot cake'],
    ['🧁', 'Bánh cupcake', 'banh cupcake ngot'],
    ['🍩', 'Bánh donut', 'banh donut ngot'],
    ['🍪', 'Bánh quy', 'banh quy cookie'],
    ['🍫', 'Sô-cô-la', 'socola chocolate valentine'],
    ['🍦', 'Kem ốc quế', 'kem oc que ice cream'],
    ['🍮', 'Bánh flan', 'banh flan pudding'],
    ['☕', 'Cà phê nóng', 'ca phe nong coffee cafe'],
    ['🧋', 'Trà sữa trân châu', 'tra sua tran chau boba bubble tea'],
    ['🍵', 'Trà xanh / Matcha', 'tra xanh matcha tea'],
    ['🍺', 'Cụng bia', 'cung bia nhai beer'],
    ['🥂', 'Cụng ly chúc mừng', 'cung ly chuc mung hen ho cheers toast wine'],
  ],
  activity: [
    ['🎉', 'Pháo giấy chúc mừng', 'phao giay chuc mung party popper celebrate'],
    ['🎊', 'Tiệc vui', 'tiec vui confetti'],
    ['🎁', 'Hộp quà', 'hop qua tang gift present'],
    ['🎂', 'Bánh sinh nhật', 'banh sinh nhat ky niem birthday cake'],
    ['🎈', 'Bóng bay', 'bong bay balloon'],
    ['🏆', 'Cúp chiến thắng', 'cup chien thang trophy win'],
    ['🥇', 'Huy chương vàng', 'huy chuong vang so mot gold medal first'],
    ['⚽', 'Đá bóng', 'da bong soccer football'],
    ['🏀', 'Bóng rổ', 'bong ro basketball'],
    ['🏸', 'Cầu lông', 'cau long badminton'],
    ['🎾', 'Tennis / Pickleball', 'tennis pickleball'],
    ['🎮', 'Chơi game', 'choi game tay cam game'],
    ['🎧', 'Nghe nhạc', 'nghe nhac tai nghe music headphones'],
    ['🎤', 'Hát karaoke', 'hat karaoke mic microphone'],
    ['🎨', 'Vẽ tranh', 've tranh nghe thuat art paint'],
    ['📷', 'Chụp ảnh', 'chup anh may anh photo camera'],
    ['🎬', 'Xem phim', 'xem phim rap movie film cinema'],
    ['📚', 'Đọc sách / Học bài', 'doc sach hoc bai books study'],
    ['💻', 'Làm việc / Laptop', 'lam viec laptop work'],
    ['🚗', 'Đi xe hơi', 'di xe hoi cho di choi car'],
    ['🛵', 'Vi vu xe máy', 'vi vu xe may dao pho scooter'],
    ['✈️', 'Bay du lịch', 'bay du lich may bay plane travel flight'],
    ['🚂', 'Tàu hoả', 'tau hoa du lich train'],
    ['🏖️', 'Đi biển', 'di bien nghi mat beach vacation sea'],
    ['⛰️', 'Leo núi / Đà Lạt', 'leo nui da lat mountain'],
    ['⛺', 'Cắm trại', 'cam trai chill camping'],
    ['🎡', 'Công viên giải trí', 'cong vien giai tri vong quay ferris'],
    ['🎆', 'Pháo hoa', 'phao hoa tet fireworks'],
    ['🌅', 'Hoàng hôn / Bình minh', 'hoang hon binh minh sunset sunrise'],
    ['🌙', 'Chúc ngủ ngon', 'chuc ngu ngon dem trang moon night goodnight'],
    ['☀️', 'Nắng đẹp', 'nang dep chao buoi sang sun sunny morning'],
    ['🌈', 'Cầu vồng', 'cau vong dep rainbow'],
  ],
};

const CATEGORY_TOKENS = new Map<EmojiCategoryId, readonly string[]>(
  EMOJI_CATEGORIES.map((cat) => [cat.id, normalizeVnTokens(`${cat.label} ${cat.keywords}`)]),
);

export const EMOJI_CATALOG: readonly EmojiEntry[] = EMOJI_CATEGORIES.flatMap((cat) => {
  const catTokens = CATEGORY_TOKENS.get(cat.id) ?? [];
  return RAW_BY_CATEGORY[cat.id].map(([emoji, label, keywords]) => ({
    emoji,
    category: cat.id,
    label,
    searchTokens: [...normalizeVnTokens(`${label} ${keywords}`), ...catTokens],
  }));
});

export function getEmojisByCategory(category: EmojiCategoryId): readonly EmojiEntry[] {
  return EMOJI_CATALOG.filter((item) => item.category === category);
}

export function searchEmojiCatalog(query: string): readonly EmojiEntry[] {
  const trimmed = query.trim();
  if (!trimmed) return EMOJI_CATALOG;

  const exactEmoji = EMOJI_CATALOG.filter((item) => item.emoji === trimmed);
  if (exactEmoji.length > 0) return exactEmoji;

  const queryTokens = normalizeVnTokens(trimmed);
  if (queryTokens.length === 0) return [];

  return EMOJI_CATALOG.filter((entry) =>
    queryTokens.every((qt) =>
      entry.searchTokens.some((tok) => tok.startsWith(qt) || (qt.length >= 2 && tok.includes(qt))),
    ),
  );
}

export function isEmojiOnlyTextValue(value: string): boolean {
  const compact = value.replace(/\s/g, '');
  if (!compact || compact.length > 24) return false;
  return [...compact].every(
    (ch) =>
      /\p{Extended_Pictographic}/u.test(ch)
      || /\p{Emoji_Component}/u.test(ch)
      || ch === '\u200D'
      || ch === '\uFE0F',
  );
}

export function readRecentEmojis(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_EMOJIS_STORAGE_KEY);
    if (!raw) return [...DEFAULT_RECENT_EMOJIS];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [...DEFAULT_RECENT_EMOJIS];
    const valid = parsed
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .slice(0, MAX_RECENT_EMOJIS);
    return valid.length > 0 ? valid : [...DEFAULT_RECENT_EMOJIS];
  } catch {
    return [...DEFAULT_RECENT_EMOJIS];
  }
}

export function pushRecentEmoji(emoji: string): string[] {
  const trimmed = emoji.trim();
  const current = readRecentEmojis();
  if (!trimmed) return current;
  const next = [trimmed, ...current.filter((item) => item !== trimmed)].slice(0, MAX_RECENT_EMOJIS);
  try {
    localStorage.setItem(RECENT_EMOJIS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore private-mode / quota storage errors.
  }
  return next;
}
