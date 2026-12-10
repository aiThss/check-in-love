import type { RecapDto } from '../api/recap';

export const RECAP_POSTER_WIDTH = 1080;
export const RECAP_POSTER_HEIGHT = 1920;

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

async function loadImageViaFetch(url: string): Promise<HTMLImageElement | null> {
  try {
    const res = await fetch(url, { mode: 'cors', credentials: 'omit' });
    if (!res.ok) return null;
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    return await new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(objectUrl);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        resolve(null);
      };
      img.src = objectUrl;
    });
  } catch {
    return null;
  }
}

export async function renderRecapPosterBlob(
  data: RecapDto,
  options: { dark?: boolean; accentHex?: string } = {},
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = RECAP_POSTER_WIDTH;
  canvas.height = RECAP_POSTER_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Trình duyệt không hỗ trợ xuất ảnh Canvas');
  }

  const dark = Boolean(options.dark);
  const accent = options.accentHex || (dark ? '#ff6ea1' : '#d9205f');
  const bg = dark ? '#0f0f12' : '#f8e2e7';
  const paper = dark ? '#1b1b20' : '#fff8f4';
  const ink = dark ? '#f7f7fa' : '#1f0f15';
  const inkSub = dark ? '#b8b8c4' : '#593944';
  const stroke = dark ? '#ded7e0' : '#1f0f15';
  const goldBg = dark ? '#3e3213' : '#ffeaa7';
  const goldInk = dark ? '#ffe487' : '#1f0f15';

  // 1. Background + radial ambient glow
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, RECAP_POSTER_WIDTH, RECAP_POSTER_HEIGHT);

  const glow = ctx.createRadialGradient(880, 180, 40, 880, 180, 620);
  glow.addColorStop(0, dark ? 'rgba(255, 110, 161, 0.22)' : 'rgba(255, 130, 174, 0.34)');
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, RECAP_POSTER_WIDTH, RECAP_POSTER_HEIGHT);

  // 2. Header
  ctx.fillStyle = accent;
  ctx.font = '700 28px "Be Vietnam Pro", system-ui, sans-serif';
  ctx.fillText('CHECK IN LOVE · POLAROID WRAPPED', 84, 128);

  ctx.fillStyle = ink;
  ctx.font = '700 74px "Fraunces Variable", Georgia, serif';
  ctx.fillText(truncateText(ctx, data.label, 912), 84, 214);

  ctx.fillStyle = inkSub;
  ctx.font = '600 32px "Be Vietnam Pro", system-ui, sans-serif';
  const coupleLine = `${data.couple.myName} & ${data.couple.partnerName}${
    data.couple.daysTogether > 0 ? `  ·  ${data.couple.daysTogether} ngày bên nhau` : ''
  }`;
  ctx.fillText(truncateText(ctx, coupleLine, 912), 84, 272);

  // 3. Polaroid Hero Card
  const cardX = 84;
  const cardY = 324;
  const cardW = 912;
  const cardH = 740;

  ctx.fillStyle = stroke;
  drawRoundedRect(ctx, cardX + 10, cardY + 10, cardW, cardH, 36);
  ctx.fill();

  ctx.fillStyle = paper;
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 36);
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = stroke;
  ctx.stroke();

  const imgX = cardX + 28;
  const imgY = cardY + 28;
  const imgW = cardW - 56;
  const imgH = 560;

  const topPhoto = data.topPhotos[0];
  const loadedImg = topPhoto?.photoUrl ? await loadImageViaFetch(topPhoto.photoUrl) : null;

  ctx.save();
  drawRoundedRect(ctx, imgX, imgY, imgW, imgH, 24);
  ctx.clip();
  if (loadedImg && loadedImg.naturalWidth > 0 && loadedImg.naturalHeight > 0) {
    const scale = Math.max(imgW / loadedImg.naturalWidth, imgH / loadedImg.naturalHeight);
    const drawW = loadedImg.naturalWidth * scale;
    const drawH = loadedImg.naturalHeight * scale;
    ctx.drawImage(loadedImg, imgX + (imgW - drawW) / 2, imgY + (imgH - drawH) / 2, drawW, drawH);
  } else {
    const fallbackGrad = ctx.createLinearGradient(imgX, imgY, imgX + imgW, imgY + imgH);
    fallbackGrad.addColorStop(0, dark ? '#2a1c28' : '#ffd8e6');
    fallbackGrad.addColorStop(1, dark ? '#1f2333' : '#ffeaa7');
    ctx.fillStyle = fallbackGrad;
    ctx.fillRect(imgX, imgY, imgW, imgH);
    ctx.fillStyle = ink;
    ctx.font = '700 112px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(data.award.emoji || '💕', imgX + imgW / 2, imgY + imgH / 2 + 24);
    ctx.textAlign = 'left';
  }
  ctx.restore();

  ctx.fillStyle = ink;
  ctx.font = '600 32px "Fraunces Variable", Georgia, serif';
  const captionText = topPhoto?.caption?.trim() || `${data.award.emoji} ${data.award.title}`;
  ctx.fillText(truncateText(ctx, captionText, imgW - 16), imgX + 8, imgY + imgH + 62);

  ctx.fillStyle = inkSub;
  ctx.font = '500 24px "Be Vietnam Pro", system-ui, sans-serif';
  const subText = topPhoto
    ? `Khoảnh khắc nổi bật của ${topPhoto.ownerName} · ${topPhoto.reactionCount} cảm xúc`
    : data.award.subtitle;
  ctx.fillText(truncateText(ctx, subText, imgW - 16), imgX + 8, imgY + imgH + 104);

  // 4. 2x2 Stat Sticker Cards
  const stats = [
    { label: 'KHOẢNH KHẮC', value: String(data.checkins.total), hint: `${data.checkins.photos} ảnh Polaroid` },
    { label: 'TIN NHẮN', value: String(data.messages.total), hint: data.messages.voiceCount > 0 ? `${data.messages.voiceCount} lời nhắn giọng nói` : 'Nhịp trò chuyện hai đứa' },
    { label: 'CHUỖI GIỮ LỬA', value: `${data.couple.currentStreak} ngày`, hint: 'Ngọn lửa đang cháy' },
    {
      label: 'QUÁN QUEN / ĐIỂM HẸN',
      value: data.topVenues[0]?.venueName || `${data.journey.visitedCount} điểm`,
      hint: data.topVenues[0] ? `${data.topVenues[0].count} lần check-in` : 'Trên Hành trình yêu',
    },
  ];

  const boxW = 440;
  const boxH = 194;
  const gap = 32;
  const gridY = 1114;

  stats.forEach((stat, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = cardX + col * (boxW + gap);
    const y = gridY + row * (boxH + gap);

    ctx.fillStyle = stroke;
    drawRoundedRect(ctx, x + 6, y + 6, boxW, boxH, 26);
    ctx.fill();

    ctx.fillStyle = paper;
    drawRoundedRect(ctx, x, y, boxW, boxH, 26);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = stroke;
    ctx.stroke();

    ctx.fillStyle = accent;
    ctx.font = '700 21px "Be Vietnam Pro", system-ui, sans-serif';
    ctx.fillText(stat.label, x + 28, y + 48);

    ctx.fillStyle = ink;
    ctx.font = '700 44px "Fraunces Variable", Georgia, serif';
    ctx.fillText(truncateText(ctx, stat.value, boxW - 56), x + 28, y + 114);

    ctx.fillStyle = inkSub;
    ctx.font = '500 22px "Be Vietnam Pro", system-ui, sans-serif';
    ctx.fillText(truncateText(ctx, stat.hint, boxW - 56), x + 28, y + 158);
  });

  // 5. Award & Top Emojis Banner
  const awardY = 1568;
  ctx.fillStyle = goldBg;
  drawRoundedRect(ctx, cardX, awardY, cardW, 184, 30);
  ctx.fill();
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = stroke;
  ctx.stroke();

  ctx.fillStyle = goldInk;
  ctx.font = '700 34px "Be Vietnam Pro", system-ui, sans-serif';
  ctx.fillText(truncateText(ctx, `${data.award.emoji}  ${data.award.title}`, cardW - 64), cardX + 32, awardY + 66);

  ctx.font = '500 24px "Be Vietnam Pro", system-ui, sans-serif';
  const emojiLine = data.topEmojis.length > 0
    ? `Top cảm xúc: ${data.topEmojis.map((e) => `${e.emoji} ${e.count}`).join('   ')}`
    : data.award.subtitle;
  ctx.fillText(truncateText(ctx, emojiLine, cardW - 64), cardX + 32, awardY + 128);

  // 6. Footer signature
  ctx.fillStyle = inkSub;
  ctx.font = '600 24px "Be Vietnam Pro", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Check IN Love  ·  couple.io.vn', RECAP_POSTER_WIDTH / 2, 1846);
  ctx.textAlign = 'left';

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Không tạo được tệp ảnh PNG'));
      },
      'image/png',
      1,
    );
  });
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
