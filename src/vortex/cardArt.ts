import { ToolSpec } from '../data/tools';

export const CARD_W = 1024;
export const CARD_H = 640;

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function setCanvasFont(
  ctx: CanvasRenderingContext2D,
  weight: number,
  stretch: CanvasFontStretch,
  sizePx: number
) {
  ctx.font = `${weight} ${sizePx}px "Anybody Variable", system-ui, sans-serif`;
  ctx.fontStretch = stretch;
}

function measureTracked(
  ctx: CanvasRenderingContext2D,
  text: string,
  letterSpacingPx: number
): number {
  if (!text) return 0;
  const base = ctx.measureText(text).width;
  return base + Math.max(0, text.length - 1) * letterSpacingPx;
}

function drawTrackedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  letterSpacingPx: number
) {
  if (Math.abs(letterSpacingPx) < 0.05) {
    ctx.fillText(text, x, y);
    return;
  }
  let cursor = x;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    ctx.fillText(ch, cursor, y);
    cursor += ctx.measureText(ch).width + letterSpacingPx;
  }
}

function fitLines(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  maxWidth: number,
  startSize: number,
  weight: number,
  stretch: CanvasFontStretch,
  letterSpacingRatio: number
): number {
  let size = startSize;
  while (size > 20) {
    setCanvasFont(ctx, weight, stretch, size);
    const tracking = size * letterSpacingRatio;
    const fits = lines.every((line) => measureTracked(ctx, line, tracking) <= maxWidth);
    if (fits) return size;
    size -= 2;
  }
  return size;
}

function drawBrandPill(
  ctx: CanvasRenderingContext2D,
  name: string,
  rightX: number,
  centerY: number,
  size: number,
  inkColor: string,
  cardColor: string
) {
  ctx.save();
  setCanvasFont(ctx, 800, 'condensed', size);
  const tracking = size * -0.02;
  const textW = measureTracked(ctx, name, tracking);
  const outerR = size * 0.36;
  const innerR = outerR * 0.42;
  const gap = size * 0.26;
  const totalW = outerR * 2 + gap + textW;
  const startX = rightX - totalW;

  ctx.fillStyle = inkColor;
  ctx.beginPath();
  ctx.arc(startX + outerR, centerY - size * 0.04, outerR, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = cardColor;
  ctx.beginPath();
  ctx.arc(startX + outerR, centerY - size * 0.04, innerR, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = inkColor;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  drawTrackedText(ctx, name, startX + outerR * 2 + gap, centerY, tracking);
  ctx.restore();
}

function drawSimpleIconScene(
  ctx: CanvasRenderingContext2D,
  tool: ToolSpec,
  x: number,
  y: number,
  w: number,
  h: number
) {
  ctx.save();
  // Clean flat matte canvas — zero noisy gradients or AI-style textures
  ctx.fillStyle = '#141112';
  ctx.fillRect(x, y, w, h);

  const cx = x + w * 0.5;
  const cy = y + h * 0.48;
  const size = Math.min(w, h) * 0.44;
  const strokeMain = '#F4EFEA';
  const accent = tool.color === '#141414' ? '#D01C35' : tool.color;
  const theme = tool.proceduralTheme || tool.id;

  // Quiet subtle inner badge circle/square
  ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 3;
  roundedRectPath(ctx, cx - size * 0.85, cy - size * 0.85, size * 1.7, size * 1.7, 28);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = strokeMain;
  ctx.fillStyle = strokeMain;
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (theme === 'merge-pdf') {
    roundedRectPath(ctx, cx - 72, cy - 66, 92, 114, 12);
    ctx.stroke();
    ctx.fillStyle = '#141112';
    roundedRectPath(ctx, cx - 18, cy - 38, 92, 114, 12);
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx + 28, cy - 4);
    ctx.lineTo(cx + 28, cy + 40);
    ctx.moveTo(cx + 6, cy + 18);
    ctx.lineTo(cx + 50, cy + 18);
    ctx.stroke();
  } else if (theme === 'split-pdf') {
    roundedRectPath(ctx, cx - 74, cy - 66, 62, 132, 10);
    ctx.stroke();
    roundedRectPath(ctx, cx + 12, cy - 66, 62, 132, 10);
    ctx.stroke();
    ctx.strokeStyle = accent;
    ctx.setLineDash([12, 12]);
    ctx.beginPath();
    ctx.moveTo(cx, cy - 86);
    ctx.lineTo(cx, cy + 86);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (theme === 'ai-writer' || theme === 'summarizer') {
    roundedRectPath(ctx, cx - 64, cy - 72, 128, 144, 14);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - 34, cy - 30);
    ctx.lineTo(cx + 34, cy - 30);
    ctx.moveTo(cx - 34, cy + 4);
    ctx.lineTo(cx + 34, cy + 4);
    ctx.moveTo(cx - 34, cy + 38);
    ctx.lineTo(cx + 12, cy + 38);
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(cx + 42, cy - 48, 14, 0, Math.PI * 2);
    ctx.fill();
  } else if (theme === 'img-compress') {
    roundedRectPath(ctx, cx - 76, cy - 64, 152, 128, 14);
    ctx.stroke();
    ctx.strokeStyle = accent;
    ctx.beginPath();
    ctx.moveTo(cx - 34, cy);
    ctx.lineTo(cx - 88, cy);
    ctx.moveTo(cx - 50, cy - 16);
    ctx.lineTo(cx - 34, cy);
    ctx.lineTo(cx - 50, cy + 16);
    ctx.moveTo(cx + 34, cy);
    ctx.lineTo(cx + 88, cy);
    ctx.moveTo(cx + 50, cy - 16);
    ctx.lineTo(cx + 34, cy);
    ctx.lineTo(cx + 50, cy + 16);
    ctx.stroke();
  } else if (theme === 'img-pdf') {
    roundedRectPath(ctx, cx - 64, cy - 72, 128, 144, 14);
    ctx.stroke();
    ctx.strokeStyle = accent;
    ctx.beginPath();
    ctx.arc(cx - 24, cy - 26, 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - 42, cy + 42);
    ctx.lineTo(cx - 8, cy + 4);
    ctx.lineTo(cx + 14, cy + 26);
    ctx.lineTo(cx + 32, cy + 6);
    ctx.lineTo(cx + 44, cy + 42);
    ctx.stroke();
  } else if (theme === 'remove-bg') {
    roundedRectPath(ctx, cx - 68, cy - 68, 136, 136, 14);
    ctx.stroke();
    ctx.fillStyle = 'rgba(244,239,234,0.18)';
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        if ((r + c) % 2 === 0) {
          ctx.fillRect(cx - 50 + c * 34, cy - 50 + r * 34, 34, 34);
        }
      }
    }
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(cx, cy, 26, 0, Math.PI * 2);
    ctx.fill();
  } else if (theme === 'watermark') {
    roundedRectPath(ctx, cx - 66, cy - 74, 132, 148, 14);
    ctx.stroke();
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.45);
    ctx.fillStyle = accent;
    roundedRectPath(ctx, -56, -18, 112, 36, 8);
    ctx.fill();
    ctx.restore();
  } else if (theme === 'qr') {
    const u = 30;
    const ox = cx - u * 2;
    const oy = cy - u * 2;
    ctx.strokeRect(ox, oy, u * 1.6, u * 1.6);
    ctx.strokeRect(ox + u * 2.4, oy, u * 1.6, u * 1.6);
    ctx.strokeRect(ox, oy + u * 2.4, u * 1.6, u * 1.6);
    ctx.fillStyle = accent;
    ctx.fillRect(ox + u * 2.4, oy + u * 2.4, u * 1.6, u * 1.6);
  } else if (theme === 'data') {
    roundedRectPath(ctx, cx - 74, cy - 58, 148, 116, 12);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - 74, cy - 18);
    ctx.lineTo(cx + 74, cy - 18);
    ctx.moveTo(cx - 74, cy + 20);
    ctx.lineTo(cx + 74, cy + 20);
    ctx.moveTo(cx - 18, cy - 58);
    ctx.lineTo(cx - 18, cy + 58);
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.fillRect(cx - 60, cy - 42, 26, 12);
  } else if (theme === 'ocr') {
    const b = 64;
    ctx.beginPath();
    ctx.moveTo(cx - b, cy - b + 28);
    ctx.lineTo(cx - b, cy - b);
    ctx.lineTo(cx - b + 28, cy - b);
    ctx.moveTo(cx + b - 28, cy - b);
    ctx.lineTo(cx + b, cy - b);
    ctx.lineTo(cx + b, cy - b + 28);
    ctx.moveTo(cx - b, cy + b - 28);
    ctx.lineTo(cx - b, cy + b);
    ctx.lineTo(cx - b + 28, cy + b);
    ctx.moveTo(cx + b - 28, cy + b);
    ctx.lineTo(cx + b, cy + b);
    ctx.lineTo(cx + b, cy + b - 28);
    ctx.stroke();
    ctx.strokeStyle = accent;
    ctx.beginPath();
    ctx.moveTo(cx - 34, cy - 28);
    ctx.lineTo(cx + 34, cy - 28);
    ctx.moveTo(cx, cy - 28);
    ctx.lineTo(cx, cy + 32);
    ctx.stroke();
  } else if (theme === 'grade') {
    for (let i = -1; i <= 1; i++) {
      const ly = cy + i * 38;
      ctx.strokeStyle = 'rgba(244,239,234,0.35)';
      ctx.beginPath();
      ctx.moveTo(cx - 68, ly);
      ctx.lineTo(cx + 68, ly);
      ctx.stroke();
      ctx.fillStyle = i === 0 ? accent : strokeMain;
      ctx.beginPath();
      ctx.arc(cx + i * 28, ly, 12, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (theme === 'zip') {
    roundedRectPath(ctx, cx - 64, cy - 70, 128, 140, 14);
    ctx.stroke();
    for (let i = -2; i <= 2; i++) {
      ctx.fillStyle = i % 2 === 0 ? strokeMain : accent;
      ctx.fillRect(cx - 18 + (i % 2) * 18, cy + i * 20 - 6, 18, 10);
    }
  } else {
    roundedRectPath(ctx, cx - 64, cy - 72, 128, 144, 14);
    ctx.stroke();
    ctx.fillStyle = accent;
    setCanvasFont(ctx, 800, 'condensed', 74);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('#', cx, cy + 4);
  }

  ctx.restore();
}

export function drawCardCanvas(
  canvas: HTMLCanvasElement,
  tool: ToolSpec
) {
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const m = 30;
  ctx.fillStyle = tool.color;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  const drawMedia = (px: number, py: number, pw: number, ph: number, radius: number) => {
    ctx.save();
    roundedRectPath(ctx, px, py, pw, ph, radius);
    ctx.clip();
    drawSimpleIconScene(ctx, tool, px, py, pw, ph);
    ctx.restore();
  };

  if (tool.layout === 'band') {
    drawMedia(m, 168, CARD_W - m * 2, CARD_H - 168 - m, 20);

    const size = fitLines(ctx, tool.headline, 610, 68, 800, 'condensed', -0.025);
    const lh = size * 0.94;
    const totalH = tool.headline.length * lh;
    let cy = 84 - totalH / 2 + lh * 0.72;
    ctx.fillStyle = tool.ink;
    setCanvasFont(ctx, 800, 'condensed', size);
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    for (const line of tool.headline) {
      drawTrackedText(ctx, line, 48, cy, size * -0.025);
      cy += lh;
    }

    drawBrandPill(ctx, tool.brand, CARD_W - 40, 64, 38, tool.ink, tool.color);
  } else if (tool.layout === 'side') {
    drawMedia(250, m, CARD_W - 250 - m, CARD_H - m * 2, 20);

    const upperLines = tool.headline.map((l) => l.toUpperCase());
    const size = fitLines(ctx, upperLines, CARD_H - 68, 116, 900, 'extra-condensed', -0.02);
    const lh = size * 0.88;

    ctx.save();
    ctx.translate(38, 606);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = tool.ink;
    setCanvasFont(ctx, 900, 'extra-condensed', size);
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    upperLines.forEach((line, idx) => {
      drawTrackedText(ctx, line, 0, size * 0.75 + idx * lh, size * -0.02);
    });
    ctx.restore();

    drawBrandPill(ctx, tool.brand, CARD_W - 56, 74, 32, '#FFFFFF', tool.color);
  } else {
    // 'full' layout
    const px = 18;
    const py = 18;
    const pw = CARD_W - 36;
    const ph = CARD_H - 36;
    drawMedia(px, py, pw, ph, 22);

    const size = fitLines(ctx, tool.headline, pw - 100, 76, 800, 'condensed', -0.03);
    const lh = size * 0.92;
    const lastBaseline = CARD_H - 62;
    let cy = lastBaseline - (tool.headline.length - 1) * lh;
    ctx.fillStyle = '#FFFFFF';
    setCanvasFont(ctx, 800, 'condensed', size);
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    for (const line of tool.headline) {
      drawTrackedText(ctx, line, 58, cy, size * -0.03);
      cy += lh;
    }

    // Solid pill in campaign color at top right (top 40)
    const pillSize = 30;
    setCanvasFont(ctx, 800, 'condensed', pillSize);
    const nameW = measureTracked(ctx, tool.brand, pillSize * -0.02);
    const pillW = nameW + 70;
    const pillH = 54;
    const pillX = CARD_W - 40 - pillW;
    const pillY = 40;
    ctx.fillStyle = tool.color;
    roundedRectPath(ctx, pillX, pillY, pillW, pillH, 27);
    ctx.fill();

    drawBrandPill(
      ctx,
      tool.brand,
      pillX + pillW - 22,
      pillY + pillH / 2 + 1,
      pillSize,
      tool.ink,
      tool.color
    );
  }
}

export async function loadCardFonts(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  try {
    await Promise.all([
      document.fonts.load('800 64px "Anybody Variable"'),
      document.fonts.load('900 100px "Anybody Variable"'),
    ]);
  } catch {
    // Proceed cleanly if font preload fails
  }
}
