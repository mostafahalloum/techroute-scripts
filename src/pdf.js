// Scripts as a PDF in TechRoute's look. Each page is drawn on a canvas, because the browser
// shapes Arabic correctly there, and then stored as one image per A4 page.
import logo from './logo.svg?raw';
import { STEPS, stepIndexOf, describeTime, TIMES } from './lib.js';
const PAGE_WIDTH = 1240;
const PAGE_HEIGHT = 1754;
const SCALE = 1.5;
const MARGIN = 110;
const COLORS = {
  navy: '#00071D',
  line: '#12414E',
  green: '#00A86B',
  neon: '#00FF88',
  grey: '#AABEC8',
  deep: '#007A4D',
  soft: '#4d5f6d',
};
const waveHeight = (progress) => Math.sin(6.6 * progress + 0.7) * (1 - 0.3 * progress);
const STOPS = [0.1, 0.3, 0.5, 0.7, 0.9];
const font = (sizePx, weight = 400) => `${weight} ${sizePx}px Inter, Readex, sans-serif`;
const formatDay = (timestamp) =>
  new Date(timestamp).toLocaleDateString('ar-SY-u-nu-latn', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
const loadImage = (svg) =>
  new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src =
      'data:image/svg+xml,' + encodeURIComponent(svg.replace('<svg ', '<svg width="1240" height="205" '));
  });

// The logo wave with its five stops, lit up to `litUntil`.
function drawRoute(ctx, centerY, amplitude, litUntil, radiusOf, lineWidth) {
  const pointAt = (progress) => [
    PAGE_WIDTH - progress * PAGE_WIDTH,
    centerY - amplitude * waveHeight(progress),
  ];
  const drawSegment = (from, to, color) => {
    ctx.beginPath();
    for (let step = 0; step <= 200; step++) {
      const [x, y] = pointAt(from + ((to - from) * step) / 200);
      if (step) {
        ctx.lineTo(x, y);
      } else {
        ctx.moveTo(x, y);
      }
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    ctx.stroke();
  };
  drawSegment(0, 1, COLORS.line);
  if (litUntil > 0) drawSegment(0, litUntil, COLORS.green);
  STOPS.forEach((stop, index) => {
    const [x, y] = pointAt(stop);
    ctx.beginPath();
    ctx.arc(x, y, radiusOf(index), 0, 7);
    ctx.fillStyle = COLORS.navy;
    ctx.fill();
    ctx.strokeStyle = stop <= litUntil + 0.01 ? COLORS.green : COLORS.line;
    ctx.lineWidth = lineWidth * 0.9;
    ctx.stroke();
  });
  return pointAt;
}

function drawDot(ctx, x, y, radius, color) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 7);
  ctx.fillStyle = color;
  ctx.fill();
}

// Breaks a text into lines that fit the width.
function wrapText(ctx, text, maxWidth) {
  const lines = [];
  let line = '';
  for (let word of text.split(/\s+/)) {
    if (ctx.measureText(line ? line + ' ' + word : word).width <= maxWidth) {
      line = line ? line + ' ' + word : word;
      continue;
    }
    if (line) lines.push(line);
    while (ctx.measureText(word).width > maxWidth) {
      let cut = word.length - 1;
      while (cut > 1 && ctx.measureText(word.slice(0, cut)).width > maxWidth) cut--;
      lines.push(word.slice(0, cut));
      word = word.slice(cut);
    }
    line = word;
  }
  lines.push(line);
  return lines;
}

export async function makePdf(scripts, { cover, onpage }) {
  await Promise.all(
    [
      ['400', 'ا'],
      ['600', 'ا'],
      ['400', 'A1'],
      ['600', 'A1'],
    ].map(([weight, sample]) => document.fonts.load(`${weight} 30px Inter, Readex`, sample)),
  );
  const lightLogo = await loadImage(logo);
  const darkLogo = await loadImage(
    logo
      .replaceAll('#FFFFFF', COLORS.navy)
      .replaceAll('#00A86B', COLORS.deep)
      .replaceAll('#00FF88', COLORS.green),
  );
  const canvas = document.createElement('canvas');
  canvas.width = PAGE_WIDTH * SCALE;
  canvas.height = PAGE_HEIGHT * SCALE;
  const ctx = canvas.getContext('2d');
  const pages = [];
  const startPage = (color) => {
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
  };
  const finishPage = async () => {
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
    pages.push(new Uint8Array(await blob.arrayBuffer()));
    onpage?.(pages.length);
  };
  const drawText = (text, x, y, sizePx, color, weight, align = 'right') => {
    ctx.font = font(sizePx, weight);
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(text, x, y);
    ctx.textAlign = 'right';
  };

  if (cover) {
    startPage(COLORS.navy);
    const centerY = 960;
    const counts = STEPS.map(
      (_, stepIndex) => scripts.filter((script) => stepIndexOf(script) === stepIndex).length,
    );
    for (let index = 0; index < 16; index++) {
      const progress = 0.04 + index * 0.061;
      const direction = index % 2 ? 1 : -1;
      const x = PAGE_WIDTH - progress * PAGE_WIDTH;
      const joinY = centerY - 130 * waveHeight(progress);
      ctx.beginPath();
      ctx.moveTo(
        x + 230 + (index % 5) * 34,
        centerY + (direction > 0 ? 560 + (index % 4) * 70 : -400 - (index % 4) * 20),
      );
      ctx.bezierCurveTo(x + 200, centerY + direction * 260, x + 90, joinY + direction * 30, x, joinY);
      ctx.strokeStyle = COLORS.line;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.drawImage(lightLogo, PAGE_WIDTH - MARGIN - 520, 150, 520, (520 * 205) / 1240);
    drawText('سكريبتات الفريق', PAGE_WIDTH - MARGIN, 390, 68, '#fff', 600);
    drawText(formatDay(Date.now()), PAGE_WIDTH - MARGIN, 450, 30, COLORS.grey);
    const radiusOf = (stepIndex) => 26 + Math.min(34, Math.sqrt(counts[stepIndex]) * 10);
    const pointAt = drawRoute(ctx, centerY, 130, 1, radiusOf, 9);
    STOPS.forEach((stop, stepIndex) => {
      const [x, y] = pointAt(stop);
      for (let bead = 0; bead < Math.min(counts[stepIndex], 19); bead++) {
        const distance = bead ? 2.1 * Math.sqrt(bead) * 5.5 : 0;
        if (distance < radiusOf(stepIndex) - 8)
          drawDot(
            ctx,
            x + Math.cos(bead * 2.4) * distance,
            y + Math.sin(bead * 2.4) * distance,
            5.5,
            stepIndex === 4 ? COLORS.neon : '#fff',
          );
      }
      ctx.beginPath();
      ctx.moveTo(x, y + radiusOf(stepIndex) + 8);
      ctx.lineTo(x, 1270);
      ctx.strokeStyle = COLORS.line;
      ctx.lineWidth = 2;
      ctx.stroke();
      drawText(String(counts[stepIndex]), x, 1330, 50, '#fff', 600, 'center');
      drawText(STEPS[stepIndex][1], x, 1376, 28, COLORS.grey, 400, 'center');
    });
    await finishPage();
  }
  for (const script of scripts) {
    const stepIndex = stepIndexOf(script);
    const footerY = PAGE_HEIGHT - 74;
    const textWidth = PAGE_WIDTH - MARGIN * 2;
    let y;
    let pageNumber = 0;
    const newPage = async (isFirst) => {
      if (!isFirst) {
        drawFooter();
        await finishPage();
      }
      pageNumber++;
      startPage('#ffffff');
      if (isFirst) {
        ctx.fillStyle = COLORS.navy;
        ctx.fillRect(0, 0, PAGE_WIDTH, 330);
        const pointAt = drawRoute(ctx, 128, 46, STOPS[stepIndex], () => 17, 7);
        const [beadX, beadY] = pointAt(STOPS[stepIndex]);
        drawDot(ctx, beadX, beadY, 11, COLORS.neon);
        STEPS.forEach(([, stepName], index) => {
          const centerX = PAGE_WIDTH - STOPS[index] * PAGE_WIDTH;
          ctx.beginPath();
          ctx.roundRect(centerX - 88, 216, 176, 58, 14);
          if (index === stepIndex) {
            ctx.fillStyle = COLORS.green;
            ctx.fill();
          } else {
            ctx.strokeStyle = COLORS.line;
            ctx.lineWidth = 2;
            ctx.stroke();
          }
          drawText(
            stepName,
            centerX,
            255,
            27,
            index === stepIndex ? COLORS.navy : COLORS.grey,
            index === stepIndex ? 600 : 400,
            'center',
          );
        });
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.roundRect(0, 296, PAGE_WIDTH, 120, [44, 44, 0, 0]);
        ctx.fill();
        y = 440;
        ctx.font = font(50, 600);
        for (const line of wrapText(ctx, script.title || 'بدون عنوان', textWidth)) {
          drawText(line, PAGE_WIDTH - MARGIN, y, 50, COLORS.navy, 600);
          y += 74;
        }
        drawText(
          [script.by && 'آخر تعديل من ' + script.by, script.updatedAt && formatDay(script.updatedAt)]
            .filter(Boolean)
            .join('، '),
          PAGE_WIDTH - MARGIN,
          y - 14,
          25,
          COLORS.soft,
        );
        y += 62;
        for (const field of ['shoot', 'due']) {
          const time = describeTime(script, field);
          if (!time) continue;
          ctx.font = font(28, 600);
          const label = TIMES[field] + ': ' + time.full;
          const boxWidth = ctx.measureText(label).width + 56;
          ctx.fillStyle = '#e6f5ef';
          ctx.beginPath();
          ctx.roundRect(PAGE_WIDTH - MARGIN - boxWidth, y - 44, boxWidth, 64, 16);
          ctx.fill();
          drawText(label, PAGE_WIDTH - MARGIN - 28, y - 2, 28, COLORS.deep, 600);
          y += 76;
        }
        if (script.shoot || script.due) y += 16;
      } else {
        ctx.fillStyle = COLORS.navy;
        ctx.fillRect(0, 0, PAGE_WIDTH, 92);
        ctx.fillStyle = COLORS.green;
        ctx.fillRect(0, 92, PAGE_WIDTH, 7);
        ctx.font = font(27, 500);
        drawText(
          wrapText(ctx, script.title || 'بدون عنوان', textWidth)[0],
          PAGE_WIDTH - MARGIN,
          58,
          27,
          '#fff',
          500,
        );
        y = 190;
      }
    };
    const drawFooter = () => {
      ctx.drawImage(darkLogo, MARGIN, footerY - 24, 190, (190 * 205) / 1240);
      ctx.fillStyle = '#d3dde4';
      ctx.fillRect(MARGIN, footerY - 56, textWidth, 2);
      if (pageNumber > 1) drawText('صفحة ' + pageNumber, PAGE_WIDTH - MARGIN, footerY, 23, COLORS.soft);
    };
    await newPage(true);
    for (const rawLine of (script.body || '').trim().split('\n')) {
      const heading = /^\s*\[(.{1,40})\]\s*$/.exec(rawLine);
      const sizePx = heading ? 29 : 32;
      const lineHeight = 60;
      if (!rawLine.trim()) {
        y += 34;
        continue;
      }
      ctx.font = font(sizePx, heading ? 600 : 400);
      for (const line of wrapText(ctx, heading ? heading[1] : rawLine.trim(), textWidth)) {
        if (y > footerY - 90) await newPage(false);
        drawText(
          line,
          PAGE_WIDTH - MARGIN,
          y,
          sizePx,
          heading ? COLORS.deep : COLORS.navy,
          heading ? 600 : 400,
        );
        y += lineHeight;
        ctx.font = font(sizePx, heading ? 600 : 400);
      }
    }
    drawFooter();
    await finishPage();
  }
  // The file itself: a catalogue, and for every page its image and the one line that places it.
  const encoder = new TextEncoder();
  const parts = [];
  const offsets = [];
  let fileSize = 0;
  const write = (content) => {
    const bytes = typeof content === 'string' ? encoder.encode(content) : content;
    parts.push(bytes);
    fileSize += bytes.length;
  };
  const writeObject = (number, ...contents) => {
    offsets[number] = fileSize;
    write(number + ' 0 obj\n');
    contents.forEach(write);
    write('\nendobj\n');
  };
  write('%PDF-1.4\n%\xe2\xe3\n');
  writeObject(1, '<</Type/Catalog/Pages 2 0 R>>');
  writeObject(
    2,
    `<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, index) => `${3 + index * 3} 0 R`).join(' ')}]>>`,
  );
  const placeImage = 'q 595.28 0 0 841.89 0 0 cm /I Do Q';
  pages.forEach((pageImage, index) => {
    const objectNumber = 3 + index * 3;
    writeObject(
      objectNumber,
      `<</Type/Page/Parent 2 0 R/MediaBox[0 0 595.28 841.89]/Resources<</XObject<</I ${objectNumber + 2} 0 R>>>>/Contents ${objectNumber + 1} 0 R>>`,
    );
    writeObject(objectNumber + 1, `<</Length ${placeImage.length}>>stream\n${placeImage}\nendstream`);
    writeObject(
      objectNumber + 2,
      `<</Type/XObject/Subtype/Image/Width ${PAGE_WIDTH * SCALE}/Height ${PAGE_HEIGHT * SCALE}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${pageImage.length}>>stream\n`,
      pageImage,
      '\nendstream',
    );
  });
  const tableStart = fileSize;
  const objectCount = 3 + pages.length * 3;
  write(
    `xref\n0 ${objectCount}\n0000000000 65535 f \n${offsets
      .slice(1)
      .map((offset) => String(offset).padStart(10, '0') + ' 00000 n \n')
      .join('')}trailer<</Size ${objectCount}/Root 1 0 R>>\nstartxref\n${tableStart}\n%%EOF`,
  );
  return new Blob(parts, { type: 'application/pdf' });
}
