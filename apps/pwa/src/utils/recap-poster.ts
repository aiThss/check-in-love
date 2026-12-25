import type { RecapDto } from '../api/recap';

export const RECAP_POSTER_WIDTH = 1080;
export const RECAP_POSTER_HEIGHT = 1920;

export type RecapPosterTheme = 'cream' | 'obsidian' | 'sunset';

interface PosterPalette {
  bgTop: string;
  bgBottom: string;
  glowA: string;
  glowB: string;
  paper: string;
  polaroidFrame: string;
  polaroidInk: string;
  polaroidSub: string;
  ink: string;
  inkSub: string;
  hairline: string;
  accent: string;
  sealBg: string;
  sealInk: string;
  sealBorder: string;
  tapeBg: string;
  grainRgb: string;
}

function resolvePalette(theme: RecapPosterTheme, accentHex?: string): PosterPalette {
  if (theme === 'obsidian') {
    const accent = accentHex || '#ff6ea1';
    return {
      bgTop: '#121218',
      bgBottom: '#0a0a0e',
      glowA: 'rgba(255, 110, 161, 0.22)',
      glowB: 'rgba(242, 204, 96, 0.14)',
      paper: '#1a1a22',
      polaroidFrame: '#fbf8f4',
      polaroidInk: '#1f0f15',
      polaroidSub: '#6b4d57',
      ink: '#f7f5f0',
      inkSub: '#b8b5c2',
      hairline: 'rgba(255, 255, 255, 0.15)',
      accent,
      sealBg: '#342912',
      sealInk: '#ffe694',
      sealBorder: 'rgba(255, 230, 148, 0.5)',
      tapeBg: 'rgba(255, 234, 167, 0.42)',
      grainRgb: '255, 255, 255',
    };
  }
  if (theme === 'sunset') {
    const accent = accentHex || '#c61d56';
    return {
      bgTop: '#ffd9e6',
      bgBottom: '#ffe9cf',
      glowA: 'rgba(255, 102, 153, 0.34)',
      glowB: 'rgba(255, 198, 128, 0.42)',
      paper: 'rgba(255, 250, 246, 0.88)',
      polaroidFrame: '#fffdf9',
      polaroidInk: '#251019',
      polaroidSub: '#6d4452',
      ink: '#251019',
      inkSub: '#6a3e4d',
      hairline: 'rgba(115, 36, 65, 0.18)',
      accent,
      sealBg: '#251019',
      sealInk: '#ffe9b0',
      sealBorder: '#251019',
      tapeBg: 'rgba(255, 255, 255, 0.56)',
      grainRgb: '60, 20, 35',
    };
  }
  const accent = accentHex || '#c91e5a';
  return {
    bgTop: '#faf4ec',
    bgBottom: '#f2e6dc',
    glowA: 'rgba(255, 166, 198, 0.3)',
    glowB: 'rgba(255, 222, 168, 0.35)',
    paper: '#fffdf9',
    polaroidFrame: '#ffffff',
    polaroidInk: '#1f0f15',
    polaroidSub: '#6b4d57',
    ink: '#1f0f15',
    inkSub: '#5e3d49',
    hairline: 'rgba(31, 15, 21, 0.15)',
    accent,
    sealBg: '#ffeaa7',
    sealInk: '#1f0f15',
    sealBorder: '#1f0f15',
    tapeBg: 'rgba(255, 230, 168, 0.62)',
    grainRgb: '31, 15, 21',
  };
}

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

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const drawW = img.naturalWidth * scale;
  const drawH = img.naturalHeight * scale;
  ctx.drawImage(img, x + (w - drawW) / 2, y + (h - drawH) / 2, drawW, drawH);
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

function drawSubtleGrain(ctx: CanvasRenderingContext2D, grainRgb: string): void {
  ctx.save();
  ctx.fillStyle = `rgba(${grainRgb}, 0.032)`;
  let seed = 1337;
  for (let i = 0; i < 900; i += 1) {
    seed = (seed * 16807) % 2147483647;
    const gx = seed % RECAP_POSTER_WIDTH;
    seed = (seed * 16807) % 2147483647;
    const gy = seed % RECAP_POSTER_HEIGHT;
    ctx.fillRect(gx, gy, 2.5, 2.5);
  }
  ctx.restore();
}

export async function renderRecapPosterBlob(
  data: RecapDto,
  options: { dark?: boolean; accentHex?: string; theme?: RecapPosterTheme } = {},
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = RECAP_POSTER_WIDTH;
  canvas.height = RECAP_POSTER_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Trình duyệt không hỗ trợ xuất ảnh Canvas');
  }

  const theme: RecapPosterTheme = options.theme ?? (options.dark ? 'obsidian' : 'cream');
  const p = resolvePalette(theme, options.accentHex);

  // 1. Editorial gradient backdrop + dual ambient glows + subtle print grain
  const bgGrad = ctx.createLinearGradient(0, 0, 0, RECAP_POSTER_HEIGHT);
  bgGrad.addColorStop(0, p.bgTop);
  bgGrad.addColorStop(1, p.bgBottom);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, RECAP_POSTER_WIDTH, RECAP_POSTER_HEIGHT);

  const glow1 = ctx.createRadialGradient(900, 210, 40, 900, 210, 620);
  glow1.addColorStop(0, p.glowA);
  glow1.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, RECAP_POSTER_WIDTH, RECAP_POSTER_HEIGHT);

  const glow2 = ctx.createRadialGradient(160, 1520, 40, 160, 1520, 560);
  glow2.addColorStop(0, p.glowB);
  glow2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, RECAP_POSTER_WIDTH, RECAP_POSTER_HEIGHT);

  drawSubtleGrain(ctx, p.grainRgb);

  // 2. Magazine Masthead Row + Hairlines
  const margin = 76;
  const contentW = RECAP_POSTER_WIDTH - margin * 2;

  ctx.strokeStyle = p.hairline;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(margin, 94);
  ctx.lineTo(margin + contentW, 94);
  ctx.stroke();

  ctx.fillStyle = p.accent;
  ctx.font = '700 22px "Be Vietnam Pro", system-ui, sans-serif';
  ctx.fillText(
    data.kind === 'year'
      ? `CHECK-IN-LOVE RECAP ${data.period}  ·  1 NĂM YÊU THƯƠNG`
      : 'SỐ ĐẶC BIỆT  ·  NHÌN LẠI YÊU THƯƠNG',
    margin,
    134,
  );

  ctx.fillStyle = p.inkSub;
  ctx.font = '600 22px "Be Vietnam Pro", system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(data.period, margin + contentW, 134);
  ctx.textAlign = 'left';

  ctx.beginPath();
  ctx.moveTo(margin, 154);
  ctx.lineTo(margin + contentW, 154);
  ctx.stroke();

  // Editorial Display Title
  ctx.fillStyle = p.ink;
  ctx.font = 'italic 700 84px "Fraunces Variable", "Be Vietnam Pro", "Times New Roman", serif';
  ctx.fillText(truncateText(ctx, data.kind === 'year' ? `Recap ${data.period}` : data.label, contentW), margin, 250);

  ctx.fillStyle = p.inkSub;
  ctx.font = '600 30px "Be Vietnam Pro", system-ui, sans-serif';
  const coupleLine = `${data.couple.myName} & ${data.couple.partnerName}${
    data.couple.daysTogether > 0 ? `   ·   ${data.couple.daysTogether} ngày bên nhau` : ''
  }`;
  ctx.fillText(truncateText(ctx, coupleLine, contentW), margin, 304);

  // 3. Scrapbook Polaroid Stack (Primary photo + subtle secondary peek + washi tape)
  const [heroImg, secondImg] = await Promise.all([
    data.topPhotos[0]?.photoUrl ? loadImageViaFetch(data.topPhotos[0].photoUrl) : Promise.resolve(null),
    data.topPhotos[1]?.photoUrl ? loadImageViaFetch(data.topPhotos[1].photoUrl) : Promise.resolve(null),
  ]);

  if (secondImg && secondImg.naturalWidth > 0) {
    ctx.save();
    ctx.translate(650, 690);
    ctx.rotate(0.09);
    ctx.shadowColor = 'rgba(0, 0, 0, 0.18)';
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 14;
    ctx.fillStyle = p.polaroidFrame;
    drawRoundedRect(ctx, -230, -270, 460, 540, 22);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    drawRoundedRect(ctx, -206, -246, 412, 412, 12);
    ctx.clip();
    drawCoverImage(ctx, secondImg, -206, -246, 412, 412);
    ctx.restore();
  }

  // Primary Polaroid tilted gently. The photo is square, like every memory photo outside chat.
  ctx.save();
  ctx.translate(540, 777);
  ctx.rotate(-0.024);

  const photoPad = 28;
  const photoSide = 700;
  const polW = photoSide + photoPad * 2;
  const polH = photoPad + photoSide + 122;
  const px = -polW / 2;
  const py = -polH / 2;

  ctx.shadowColor = theme === 'obsidian' ? 'rgba(0, 0, 0, 0.55)' : 'rgba(42, 16, 28, 0.2)';
  ctx.shadowBlur = 44;
  ctx.shadowOffsetY = 20;
  ctx.fillStyle = p.polaroidFrame;
  drawRoundedRect(ctx, px, py, polW, polH, 28);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  const imgX = px + photoPad;
  const imgY = py + photoPad;
  const imgW = photoSide;
  const imgH = photoSide;

  ctx.save();
  drawRoundedRect(ctx, imgX, imgY, imgW, imgH, 18);
  ctx.clip();
  if (heroImg && heroImg.naturalWidth > 0 && heroImg.naturalHeight > 0) {
    drawCoverImage(ctx, heroImg, imgX, imgY, imgW, imgH);
  } else {
    const fb = ctx.createLinearGradient(imgX, imgY, imgX + imgW, imgY + imgH);
    fb.addColorStop(0, theme === 'obsidian' ? '#2c1e2a' : '#ffd5e5');
    fb.addColorStop(1, theme === 'obsidian' ? '#23283c' : '#ffe8b5');
    ctx.fillStyle = fb;
    ctx.fillRect(imgX, imgY, imgW, imgH);
    ctx.fillStyle = p.polaroidInk;
    ctx.font = '700 116px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(data.award.emoji || '💕', imgX + imgW / 2, imgY + imgH / 2 + 34);
    ctx.textAlign = 'left';
  }
  ctx.restore();

  // Caption & signature inside Polaroid chin
  const topPhoto = data.topPhotos[0];
  ctx.fillStyle = p.polaroidInk;
  ctx.font = 'italic 600 32px "Fraunces Variable", "Be Vietnam Pro", "Times New Roman", serif';
  const captionText = topPhoto?.caption?.trim() || `${data.award.emoji} ${data.award.title}`;
  ctx.fillText(truncateText(ctx, `“${captionText}”`, imgW - 12), imgX + 6, imgY + imgH + 50);

  ctx.fillStyle = p.polaroidSub;
  ctx.font = '600 22px "Be Vietnam Pro", system-ui, sans-serif';
  const subText = topPhoto
    ? `Khoảnh khắc của ${topPhoto.ownerName}  ·  ${topPhoto.reactionCount} cảm xúc  ·  ${topPhoto.replyCount} lời nhắn`
    : data.award.subtitle;
  ctx.fillText(truncateText(ctx, subText, imgW - 12), imgX + 6, imgY + imgH + 88);

  // Translucent Washi Tape strip at top center of Polaroid
  ctx.save();
  ctx.translate(0, py + 4);
  ctx.rotate(0.03);
  ctx.fillStyle = p.tapeBg;
  drawRoundedRect(ctx, -92, -22, 184, 44, 6);
  ctx.fill();
  ctx.restore();

  ctx.restore();

  // 4. Editorial 2x2 Archival Metrics Block (Hairline grid — Kinfolk / Strava monograph vibe)
  const gridY = 1240;
  const gridH = 326;
  ctx.fillStyle = p.paper;
  drawRoundedRect(ctx, margin, gridY, contentW, gridH, 30);
  ctx.fill();
  ctx.strokeStyle = p.hairline;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Inner cross hairlines
  const midX = margin + contentW / 2;
  const midY = gridY + gridH / 2;
  ctx.beginPath();
  ctx.moveTo(midX, gridY + 24);
  ctx.lineTo(midX, gridY + gridH - 24);
  ctx.moveTo(margin + 28, midY);
  ctx.lineTo(margin + contentW - 28, midY);
  ctx.stroke();

  const stats = [
    {
      index: '01',
      label: 'KHOẢNH KHẮC',
      value: String(data.checkins.total),
      hint: `${data.checkins.photos} ảnh · ${data.checkins.texts} ghi chú`,
    },
    {
      index: '02',
      label: 'TIN NHẮN',
      value: String(data.messages.total),
      hint:
        data.messages.voiceCount > 0
          ? `${data.messages.voiceCount} lời nhắn giọng nói`
          : `${data.couple.myName} ${data.messages.myCount} · ${data.couple.partnerName} ${data.messages.partnerCount}`,
    },
    {
      index: '03',
      label: 'CHUỖI GIỮ LỬA',
      value: `${data.couple.currentStreak} ngày`,
      hint: data.checkins.favoriteTimeSlot
        ? `Hay check-in: ${data.checkins.favoriteTimeSlot.label}`
        : 'Ngọn lửa vẫn đang cháy',
    },
    {
      index: '04',
      label: data.topVenues[0] ? 'QUÁN QUEN NHẤT' : 'HÀNH TRÌNH YÊU',
      value: data.topVenues[0]?.venueName || `${data.journey.visitedCount}/${data.journey.totalPlaces} điểm`,
      hint: data.topVenues[0]
        ? `Ghé chung ${data.topVenues[0].count} lần`
        : 'Những nơi hai đứa đặt chân',
    },
  ];

  const cellW = contentW / 2;
  const cellH = gridH / 2;
  stats.forEach((stat, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const cx = margin + col * cellW + 34;
    const cy = gridY + row * cellH + 41;

    ctx.fillStyle = p.accent;
    ctx.font = '700 20px "Be Vietnam Pro", system-ui, sans-serif';
    ctx.fillText(`${stat.index} / ${stat.label}`, cx, cy);

    ctx.fillStyle = p.ink;
    ctx.font = '700 46px "Fraunces Variable", "Be Vietnam Pro", "Times New Roman", serif';
    ctx.fillText(truncateText(ctx, stat.value, cellW - 64), cx, cy + 59);

    ctx.fillStyle = p.inkSub;
    ctx.font = '500 22px "Be Vietnam Pro", system-ui, sans-serif';
    ctx.fillText(truncateText(ctx, stat.hint, cellW - 64), cx, cy + 100);
  });

  // 5. Award Ribbon & Top Emojis Seal
  const sealY = 1596;
  const sealH = 172;
  ctx.fillStyle = p.sealBg;
  drawRoundedRect(ctx, margin, sealY, contentW, sealH, 30);
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = p.sealBorder;
  ctx.stroke();

  ctx.fillStyle = p.sealInk;
  ctx.font = '700 20px "Be Vietnam Pro", system-ui, sans-serif';
  ctx.fillText('DANH HIỆU KỲ NÀY', margin + 36, sealY + 42);

  ctx.font = '700 36px "Fraunces Variable", "Be Vietnam Pro", "Times New Roman", serif';
  ctx.fillText(truncateText(ctx, `${data.award.emoji}  ${data.award.title}`, contentW - 72), margin + 36, sealY + 92);

  ctx.font = '600 24px "Be Vietnam Pro", system-ui, sans-serif';
  const emojiSummary = data.topEmojis.length > 0
    ? `Ngôn ngữ cảm xúc:   ${data.topEmojis.slice(0, 5).map((e) => `${e.emoji} ${e.count}`).join('   ')}`
    : data.award.subtitle;
  ctx.fillText(truncateText(ctx, emojiSummary, contentW - 72), margin + 36, sealY + 140);

  // 6. Editorial Colophon Footer
  ctx.strokeStyle = p.hairline;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(margin, 1806);
  ctx.lineTo(margin + contentW, 1806);
  ctx.stroke();

  ctx.fillStyle = p.inkSub;
  ctx.font = '600 22px "Be Vietnam Pro", system-ui, sans-serif';
  ctx.fillText('CHECK IN LOVE', margin, 1852);
  ctx.textAlign = 'right';
  ctx.fillText('COUPLE.IO.VN', margin + contentW, 1852);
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
