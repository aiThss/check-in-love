import { apiFetch } from './client';
import type { RandomCategory, RandomHistoryItem, RandomItem } from './types';
import { getDishById } from '../data/vn-assets';
import { isMockPreviewMode, loadMockPreviewData, saveMockPreviewData } from '../dev/mock-data';

export interface RandomHistoryEntry extends RandomHistoryItem {
  id?: string;
  dishId?: string;
  dishPlace?: string;
}

export interface RandomDrawResult extends RandomItem {
  dishId?: string;
  dishPlace?: string;
  event?: NonNullable<RandomItem['event']> & {
    _id?: string;
    dishId?: string;
    dishPlace?: string;
  };
}

interface MockFoodPrompt {
  dishId: string;
  prompt: string;
  detail: string;
}

const MOCK_VN_FOOD_PROMPTS: readonly MockFoodPrompt[] = [
  {
    dishId: 'pho-bo',
    prompt: 'Đi làm hai bát phở bò nóng hổi không?',
    detail: 'Nước phở thơm mùi quế hồi, gọi bát tái chín thêm quẩy giòn ngồi xì xụp cạnh nhau là ấm bụng liền.',
  },
  {
    dishId: 'bun-bo-hue',
    prompt: 'Trưa nay rủ nhau đi ăn bún bò Huế đậm đà nhé!',
    detail: 'Nước dùng sả ớt thơm lừng, thêm chả cua với giò heo nóng hổi cho hai đứa xì xụp.',
  },
  {
    dishId: 'com-tam',
    prompt: 'Gọi hai dĩa cơm tấm sườn bì chả trứng ốp la nha',
    detail: 'Sườn nướng mật ong cháy cạnh thơm phức, rưới muỗng mỡ hành và nước mắm kẹo ăn cực bắt miệng.',
  },
  {
    dishId: 'ca-phe-trung',
    prompt: 'Tìm một góc quán nhỏ nhâm nhi tách cà phê trứng nhé',
    detail: 'Lớp kem trứng bông mịn béo ngậy quyện vị cà phê đắng nhẹ bên dưới, ngồi sát nhau nghe nhạc thì hết ý.',
  },
  {
    dishId: 'cao-lau',
    prompt: 'Đổi vị bằng tô cao lầu Hội An sợi dai giòn rụm',
    detail: 'Thịt xá xíu đậm vị trộn rau sống Trà Quế và tóp mỡ giòn tan, ăn một lần là nhớ mãi.',
  },
  {
    dishId: 'banh-mi-hoi-an',
    prompt: 'Cầm ổ bánh mì Hội An nóng giòn đi dạo phố cùng nhau',
    detail: 'Vỏ bánh nướng giòn rụm, nhân pate thịt xíu rưới nước sốt đậm đà vừa đi vừa cắn chung.',
  },
  {
    dishId: 'bun-cha',
    prompt: 'Hôm nay đi ăn bún chả nướng than thơm nức mũi đi!',
    detail: 'Chả viên chả miếng xém cạnh chấm ngập bát mắm đu đủ chua ngọt, gọi thêm nem rán chia đôi.',
  },
  {
    dishId: 'ca-phe-sua-da',
    prompt: 'Chiều nay ghé làm hai ly cà phê sữa đá mát lạnh nhé',
    detail: 'Cà phê phin đậm đà khuấy đều cùng sữa đặc ngọt ngào, ngồi tâm sự đủ chuyện trên đời.',
  },
];

export async function getCategories(): Promise<RandomCategory[]> {
  if (isMockPreviewMode()) return Promise.resolve(loadMockPreviewData().categories);

  const res = await apiFetch<{ categories: RandomCategory[] }>('/random/categories');
  return res.categories || [];
}

export function drawRandom(category?: string): Promise<RandomDrawResult> {
  if (isMockPreviewMode()) {
    const preview = loadMockPreviewData();
    const selected = category || preview.categories[Math.floor(Math.random() * preview.categories.length)].category;
    const prompts: Record<string, [string, string]> = {
      questions: ['Điều gì làm bạn mỉm cười hôm nay?', 'Kể cho nhau nghe một điều nhỏ bé nhưng thật vui.'],
      snap: ['Chụp một tấm ảnh theo màu của hôm nay.', 'Cùng lưu lại khoảnh khắc hiện tại nhé.'],
      today: ['Tối nay dành 15 phút chỉ để nói chuyện với nhau.', 'Một khoảng thời gian nhỏ cũng đủ làm ngày vui hơn.'],
      universe: ['Nếu được đi đâu ngay lúc này, bạn sẽ chọn nơi nào?', 'Cùng mơ một chuyến đi thật đẹp nhé.'],
    };

    let prompt: string;
    let detail: string;
    let dishId: string | undefined;
    let dishPlace: string | undefined;

    if (selected === 'food') {
      const priorVnFoodDraws = preview.randomHistory.filter((item) =>
        Boolean((item as RandomHistoryEntry).dishId),
      ).length;
      const picked = MOCK_VN_FOOD_PROMPTS[priorVnFoodDraws % MOCK_VN_FOOD_PROMPTS.length];
      const dish = getDishById(picked.dishId);
      prompt = picked.prompt;
      detail = picked.detail;
      dishId = picked.dishId;
      dishPlace = dish?.place ?? 'Việt Nam';
    } else {
      [prompt, detail] = prompts[selected] ?? prompts.questions;
    }

    const eventId = `mock_random_${Date.now()}`;
    const eventDetails = {
      id: eventId,
      _id: eventId,
      coupleId: preview.couple.id,
      userId: preview.user.id,
      category: selected,
      prompt,
      detail,
      ...(dishId ? { dishId } : {}),
      ...(dishPlace ? { dishPlace } : {}),
      createdAt: new Date().toISOString(),
    };
    const historyItem: RandomHistoryEntry = { ...eventDetails };
    const event: RandomDrawResult = {
      category: selected,
      prompt,
      detail,
      ...(dishId ? { dishId } : {}),
      ...(dishPlace ? { dishPlace } : {}),
      event: eventDetails,
    };
    preview.randomHistory.unshift(historyItem);
    const targetCategory = preview.categories.find((cat) => cat.category === selected);
    if (targetCategory) {
      targetCategory.usageCount = (targetCategory.usageCount ?? 0) + 1;
    }
    saveMockPreviewData(preview);
    return Promise.resolve(event);
  }

  return apiFetch<RandomDrawResult>('/random/draw', {
    method: 'POST',
    body: category ? JSON.stringify({ category }) : undefined,
  });
}

export async function getHistory(): Promise<RandomHistoryEntry[]> {
  if (isMockPreviewMode()) {
    return Promise.resolve(loadMockPreviewData().randomHistory as RandomHistoryEntry[]);
  }

  const res = await apiFetch<{ events: RandomHistoryEntry[] }>('/random/history');
  return res.events || [];
}
