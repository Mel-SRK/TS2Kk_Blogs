import sharp from 'sharp';

const WIDTH = 1200;
const HEIGHT = 630;

const FONT_SANS = "'Noto Sans CJK SC', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif";
const FONT_MONO = "'JetBrains Mono', 'Noto Sans CJK SC', ui-monospace, monospace";

const xmlEntities: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};

function escapeXml(value: string): string {
  return value.replace(/[&<>"']/gu, (char) => xmlEntities[char] ?? char);
}

/** Estimate rendered character width in em units for mixed CJK and Latin text. */
function charUnits(char: string): number {
  if (/[\u2e80-\u9fff\uf900-\ufaff\ufe30-\ufe4f\uff00-\uffef\u3000-\u303f]/u.test(char)) return 1.02;
  if (/[ilI1.,:;|!'"`()[\]{} ]/.test(char)) return 0.34;
  if (/[MW@#%&]/.test(char)) return 0.85;
  if (/[A-Z0-9]/.test(char)) return 0.64;
  return 0.54;
}

function wrapText(text: string, maxUnits: number, maxLines: number): string[] {
  const normalized = text.trim().replace(/\s+/g, ' ');
  const lines: string[] = [];
  let current = '';
  let units = 0;

  const chars = [...normalized];
  const noLineStart = /^[,.;:!?，。、；：！？）】》」]/;
  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i]!;
    const w = charUnits(ch);

    if (units + w > maxUnits && current.length > 0 && !noLineStart.test(ch)) {
      // Avoid breaking inside an ASCII word when a nearby space exists.
      const lastSpace = current.lastIndexOf(' ');
      if (/[A-Za-z0-9]/.test(ch) && lastSpace > current.length * 0.45) {
        const overflow = current.slice(lastSpace + 1);
        lines.push(current.slice(0, lastSpace).trimEnd());
        current = `${overflow}${ch}`;
        units = [...current].reduce((sum, c) => sum + charUnits(c), 0);
      } else {
        lines.push(current.trimEnd());
        current = ch === ' ' ? '' : ch;
        units = current ? w : 0;
      }

      if (lines.length === maxLines - 1) {
        const rest = (current + chars.slice(i + 1).join('')).trimStart();
        if (rest) {
          let tail = '';
          let tailUnits = 0;
          for (const rc of [...rest]) {
            const rw = charUnits(rc);
            if (tailUnits + rw > maxUnits - 1.1) {
              tail = `${tail.trimEnd()}…`;
              break;
            }
            tail += rc;
            tailUnits += rw;
          }
          lines.push(tail);
        }
        return lines;
      }
    } else {
      current += ch;
      units += w;
    }
  }

  if (current.trim()) lines.push(current.trim());
  return lines.slice(0, maxLines);
}

function renderLines(lines: string[], x: number, startY: number, lineHeight: number, attrs: string): string {
  return lines
    .map((line, index) => `<text x="${x}" y="${startY + index * lineHeight}" ${attrs}>${escapeXml(line)}</text>`)
    .join('\n  ');
}

function baseFrame(slabLabel: string, slabSub: string): string {
  const labelSize = slabLabel.length >= 6 ? 82 : 104;
  return `<defs>
    <linearGradient id="cobalt" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#364cd8"/>
      <stop offset="55%" stop-color="#273bc4"/>
      <stop offset="100%" stop-color="#1b2b96"/>
    </linearGradient>
    <pattern id="grid" width="48" height="48" patternUnits="userSpaceOnUse">
      <path d="M 48 0 L 0 0 0 48" fill="none" stroke="#1e1d19" stroke-width="1"/>
    </pattern>
    <clipPath id="cobalt-clip">
      <polygon points="870,0 1200,0 1200,630 755,630 812,315"/>
    </clipPath>
  </defs>
  <rect width="${WIDTH}" height="${HEIGHT}" fill="#121210"/>
  <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#grid)" opacity="0.65"/>
  <polygon points="870,0 1200,0 1200,630 755,630 812,315" fill="url(#cobalt)"/>
  <g clip-path="url(#cobalt-clip)">
    <text x="1146" y="344" text-anchor="end" fill="#efeae0" opacity="0.14" font-family="${FONT_SANS}" font-size="${labelSize}" font-weight="800" letter-spacing="-2">${escapeXml(slabLabel)}</text>
  </g>
  <polyline points="870,0 812,315 755,630" fill="none" stroke="#7c8ff5" stroke-width="2" opacity="0.45"/>
  <rect x="28" y="28" width="1144" height="574" fill="none" stroke="#272622" stroke-width="1.5"/>
  <text x="1134" y="564" text-anchor="end" fill="#efeae0" opacity="0.72" font-family="${FONT_MONO}" font-size="18">${escapeXml(slabSub)}</text>`;
}

export interface PostOgInput {
  title: string;
  description: string;
  category: string;
  tags: string[];
  meta: string;
}

export async function renderPostOgPng(input: PostOgInput): Promise<Uint8Array<ArrayBuffer>> {
  const titleUnits = [...input.title].reduce((sum, ch) => sum + charUnits(ch), 0);
  const titleSize = titleUnits > 25 ? 42 : 48;
  const titleLineHeight = Math.round(titleSize * 1.28);
  const titleMaxUnits = Math.floor(660 / titleSize);
  const titleLines = wrapText(input.title, titleMaxUnits, 3);

  const descSize = 22;
  const descMaxUnits = Math.floor(668 / descSize);
  const descMaxLines = titleLines.length >= 3 ? 2 : 3;
  const descLines = wrapText(input.description, descMaxUnits, descMaxLines);

  const titleStartY = 224;
  const descStartY = titleStartY + titleLines.length * titleLineHeight + 28;

  const badgeText = input.category;
  const badgeWidth = Math.max(76, Math.round([...badgeText].reduce((s, c) => s + charUnits(c), 0) * 16 + 32));
  const tagLine = input.tags.slice(0, 3).map((t) => `#${t}`).join(' · ');
  const slabCode =
    input.tags.find((t) => /^(pwn|reverse|crypto|web|linux|elf|rop|seccomp)$/i.test(t))?.toUpperCase() ??
    (input.category === 'Write-ups' ? 'CTF' : 'SYS');

  const svg = `<svg width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" xmlns="http://www.w3.org/2000/svg">
  ${baseFrame(slabCode, '@Mel-SRK')}
  <text x="72" y="88" font-family="${FONT_SANS}"><tspan fill="#efeae0" font-size="24" font-weight="700">TS2Kk</tspan><tspan fill="#7f7a70" font-size="20" font-weight="400"> · Blog</tspan></text>
  <rect x="72" y="116" width="${badgeWidth}" height="32" rx="4" fill="#1b1a18" stroke="#3d3b35" stroke-width="1.2"/>
  <text x="${72 + badgeWidth / 2}" y="138" text-anchor="middle" fill="#bcc7f8" font-family="${FONT_SANS}" font-size="16" font-weight="600">${escapeXml(badgeText)}</text>
  ${tagLine ? `<text x="${72 + badgeWidth + 18}" y="138" fill="#7f7a70" font-family="${FONT_MONO}" font-size="16">${escapeXml(tagLine)}</text>` : ''}
  ${renderLines(titleLines, 72, titleStartY, titleLineHeight, `fill="#efeae0" font-family="${FONT_SANS}" font-size="${titleSize}" font-weight="700"`)}
  ${renderLines(descLines, 72, descStartY, 34, `fill="#a6a095" font-family="${FONT_SANS}" font-size="${descSize}" font-weight="400"`)}
  <line x1="72" y1="518" x2="720" y2="518" stroke="#272622" stroke-width="1.5"/>
  <text x="72" y="562" fill="#a6a095" font-family="${FONT_MONO}" font-size="18">${escapeXml(input.meta)}</text>
</svg>`;

  const png = await sharp(new TextEncoder().encode(svg)).png({ compressionLevel: 9, palette: true }).toBuffer();
  return new Uint8Array(png);
}

export async function renderSiteOgPng(input: {
  title: string;
  bio: string;
  summary: string;
}): Promise<Uint8Array<ArrayBuffer>> {
  const svg = `<svg width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" xmlns="http://www.w3.org/2000/svg">
  ${baseFrame('BLOG', 'github.com/Mel-SRK')}
  <text x="72" y="106" fill="#bcc7f8" font-family="${FONT_MONO}" font-size="18" letter-spacing="1.5">TECHNICAL NOTES &amp; CTF WRITE-UPS</text>
  <text x="72" y="256" fill="#efeae0" font-family="${FONT_SANS}" font-size="96" font-weight="800" letter-spacing="-2">${escapeXml(input.title)}</text>
  <text x="72" y="328" fill="#a6a095" font-family="${FONT_SANS}" font-size="30" font-weight="500">${escapeXml(input.bio)}</text>
  <line x1="72" y1="518" x2="720" y2="518" stroke="#272622" stroke-width="1.5"/>
  <text x="72" y="562" fill="#efeae0" font-family="${FONT_MONO}" font-size="20">${escapeXml(input.summary)}</text>
</svg>`;

  const png = await sharp(new TextEncoder().encode(svg)).png({ compressionLevel: 9, palette: true }).toBuffer();
  return new Uint8Array(png);
}
