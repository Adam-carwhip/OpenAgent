export type CadEntityType = 'line' | 'rect' | 'circle' | 'polygon' | 'polyline' | 'text' | 'dimension';

export interface CadEntity {
  id: string;
  type: CadEntityType;
  layer: string;
  color: string;
  label?: string;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  cx?: number;
  cy?: number;
  r?: number;
  w?: number;
  h?: number;
  points?: Array<{ x: number; y: number }>;
  text?: string;
  height?: number;
  extrudeMm?: number;
}

export interface CadDocument {
  title: string;
  summary: string;
  units: 'mm';
  widthMm: number;
  heightMm: number;
  extrudeHeightMm: number;
  entities: CadEntity[];
}

function num(n: number): string {
  return Number.isFinite(n) ? n.toFixed(3) : '0.000';
}

function dxfLayer(layer: string): string {
  return String(layer || 'OUTLINE').replace(/[^a-zA-Z0-9_-]/g, '_').toUpperCase().slice(0, 30) || 'OUTLINE';
}

function hexToAci(hex: string): number {
  const h = (hex || '').toLowerCase();
  if (h.includes('ef44') || h.includes('dc26') || h.includes('ff0000')) return 1; // Red
  if (h.includes('facc') || h.includes('eab3') || h.includes('f59e')) return 2; // Yellow
  if (h.includes('22c5') || h.includes('10b9') || h.includes('16a3') || h.includes('84cc')) return 3; // Green
  if (h.includes('06b6') || h.includes('22d3') || h.includes('38bd')) return 4; // Cyan
  if (h.includes('2563') || h.includes('3b82') || h.includes('1d4e')) return 5; // Blue
  if (h.includes('ec48') || h.includes('a855') || h.includes('8b5c')) return 6; // Magenta
  return 7; // White/Black
}

export function buildDxfFile(doc: CadDocument): string {
  const out: string[] = [
    '0', 'SECTION',
    '2', 'HEADER',
    '9', '$ACADVER', '1', 'AC1009',
    '9', '$INSUNITS', '70', '4',
    '0', 'ENDSEC',
    '0', 'SECTION',
    '2', 'ENTITIES',
  ];

  const pushLine = (x1: number, y1: number, x2: number, y2: number, layer: string, color: number) => {
    out.push(
      '0', 'LINE',
      '8', layer,
      '62', String(color),
      '10', num(x1), '20', num(y1), '30', '0.0',
      '11', num(x2), '21', num(y2), '31', '0.0'
    );
  };

  for (const e of doc.entities) {
    const layer = dxfLayer(e.layer);
    const color = hexToAci(e.color);

    if (e.type === 'line' || e.type === 'dimension') {
      const x1 = e.x1 ?? 0;
      const y1 = e.y1 ?? 0;
      const x2 = e.x2 ?? 0;
      const y2 = e.y2 ?? 0;
      pushLine(x1, y1, x2, y2, layer, color);
      if (e.type === 'dimension' && e.text) {
        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2 + 3;
        out.push(
          '0', 'TEXT',
          '8', 'DIMENSIONS',
          '62', '2',
          '10', num(mx), '20', num(my), '30', '0.0',
          '40', num(Math.max(3, Math.min(doc.widthMm, doc.heightMm) * 0.032)),
          '1', e.text.replace(/[\r\n]/g, ' ').slice(0, 80)
        );
      }
    } else if (e.type === 'rect') {
      const x = e.x1 ?? 0;
      const y = e.y1 ?? 0;
      const w = e.w ?? 0;
      const h = e.h ?? 0;
      pushLine(x, y, x + w, y, layer, color);
      pushLine(x + w, y, x + w, y + h, layer, color);
      pushLine(x + w, y + h, x, y + h, layer, color);
      pushLine(x, y + h, x, y, layer, color);
    } else if (e.type === 'circle') {
      out.push(
        '0', 'CIRCLE',
        '8', layer,
        '62', String(color),
        '10', num(e.cx ?? 0), '20', num(e.cy ?? 0), '30', '0.0',
        '40', num(Math.max(0.1, e.r ?? 1))
      );
    } else if ((e.type === 'polygon' || e.type === 'polyline') && Array.isArray(e.points) && e.points.length >= 2) {
      const pts = e.points;
      for (let i = 0; i < pts.length - 1; i++) {
        pushLine(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, layer, color);
      }
      if (e.type === 'polygon' && pts.length >= 3) {
        pushLine(pts[pts.length - 1].x, pts[pts.length - 1].y, pts[0].x, pts[0].y, layer, color);
      }
    } else if (e.type === 'text' && e.text) {
      out.push(
        '0', 'TEXT',
        '8', layer,
        '62', String(color),
        '10', num(e.x1 ?? 0), '20', num(e.y1 ?? 0), '30', '0.0',
        '40', num(e.height ?? Math.max(3, Math.min(doc.widthMm, doc.heightMm) * 0.035)),
        '1', e.text.replace(/[\r\n]/g, ' ').slice(0, 80)
      );
    }
  }

  out.push('0', 'ENDSEC', '0', 'EOF', '');
  return out.join('\n');
}

function escapeXml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildCadSvgFile(doc: CadDocument): string {
  const pad = Math.max(18, Math.max(doc.widthMm, doc.heightMm) * 0.14);
  const vbW = doc.widthMm + pad * 2;
  const vbH = doc.heightMm + pad * 2;
  const sw = Math.max(0.4, Math.max(doc.widthMm, doc.heightMm) * 0.004);
  const fs = Math.max(3.5, Math.max(doc.widthMm, doc.heightMm) * 0.032);

  const flipY = (y: number) => doc.heightMm - y;
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${num(-pad)} ${num(-pad)} ${num(vbW)} ${num(vbH)}" width="1200" height="800" style="background:#0b1120;font-family:JetBrains Mono,monospace">`,
    `<rect x="${num(-pad)}" y="${num(-pad)}" width="${num(vbW)}" height="${num(vbH)}" fill="#0b1120" />`,
    `<rect x="${num(-pad * 0.5)}" y="${num(-pad * 0.5)}" width="${num(doc.widthMm + pad)}" height="${num(doc.heightMm + pad)}" fill="none" stroke="#1e293b" stroke-width="${num(sw * 1.2)}" />`,
  ];

  // Subtle millimeter grid
  const step = Math.max(10, Math.round(Math.max(doc.widthMm, doc.heightMm) / 14 / 5) * 5 || 10);
  for (let gx = 0; gx <= doc.widthMm; gx += step) {
    parts.push(`<line x1="${num(gx)}" y1="0" x2="${num(gx)}" y2="${num(doc.heightMm)}" stroke="#172033" stroke-width="${num(sw * 0.45)}" />`);
  }
  for (let gy = 0; gy <= doc.heightMm; gy += step) {
    parts.push(`<line x1="0" y1="${num(flipY(gy))}" x2="${num(doc.widthMm)}" y2="${num(flipY(gy))}" stroke="#172033" stroke-width="${num(sw * 0.45)}" />`);
  }

  for (const e of doc.entities) {
    const stroke = /^#[0-9a-fA-F]{3,8}$/.test(e.color) ? e.color : '#38bdf8';
    if (e.type === 'line') {
      parts.push(`<line x1="${num(e.x1 ?? 0)}" y1="${num(flipY(e.y1 ?? 0))}" x2="${num(e.x2 ?? 0)}" y2="${num(flipY(e.y2 ?? 0))}" stroke="${stroke}" stroke-width="${num(sw)}" stroke-linecap="round" />`);
    } else if (e.type === 'dimension') {
      const x1 = e.x1 ?? 0;
      const y1 = flipY(e.y1 ?? 0);
      const x2 = e.x2 ?? 0;
      const y2 = flipY(e.y2 ?? 0);
      parts.push(`<line x1="${num(x1)}" y1="${num(y1)}" x2="${num(x2)}" y2="${num(y2)}" stroke="#facc15" stroke-width="${num(sw * 0.7)}" stroke-dasharray="${num(sw * 3)} ${num(sw * 2)}" />`);
      if (e.text) {
        parts.push(`<text x="${num((x1 + x2) / 2)}" y="${num((y1 + y2) / 2 - sw * 2)}" fill="#facc15" font-size="${num(fs * 0.85)}" text-anchor="middle">${escapeXml(e.text)}</text>`);
      }
    } else if (e.type === 'rect') {
      const x = e.x1 ?? 0;
      const h = e.h ?? 0;
      const y = flipY((e.y1 ?? 0) + h);
      parts.push(`<rect x="${num(x)}" y="${num(y)}" width="${num(e.w ?? 0)}" height="${num(h)}" fill="${stroke}" fill-opacity="0.08" stroke="${stroke}" stroke-width="${num(sw)}" />`);
    } else if (e.type === 'circle') {
      parts.push(`<circle cx="${num(e.cx ?? 0)}" cy="${num(flipY(e.cy ?? 0))}" r="${num(Math.max(0.2, e.r ?? 1))}" fill="${stroke}" fill-opacity="0.08" stroke="${stroke}" stroke-width="${num(sw)}" />`);
    } else if ((e.type === 'polygon' || e.type === 'polyline') && Array.isArray(e.points) && e.points.length >= 2) {
      const pts = e.points.map((p) => `${num(p.x)},${num(flipY(p.y))}`).join(' ');
      if (e.type === 'polygon') {
        parts.push(`<polygon points="${pts}" fill="${stroke}" fill-opacity="0.08" stroke="${stroke}" stroke-width="${num(sw)}" stroke-linejoin="round" />`);
      } else {
        parts.push(`<polyline points="${pts}" fill="none" stroke="${stroke}" stroke-width="${num(sw)}" stroke-linejoin="round" stroke-linecap="round" />`);
      }
    } else if (e.type === 'text' && e.text) {
      parts.push(`<text x="${num(e.x1 ?? 0)}" y="${num(flipY(e.y1 ?? 0))}" fill="#e2e8f0" font-size="${num(e.height ?? fs)}">${escapeXml(e.text)}</text>`);
    }
  }

  // Title block
  parts.push(`<text x="0" y="${num(doc.heightMm + pad * 0.35)}" fill="#94a3b8" font-size="${num(fs * 0.9)}">${escapeXml(doc.title)} · ${doc.widthMm}×${doc.heightMm}×${doc.extrudeHeightMm} mm</text>`);
  parts.push('</svg>');
  return parts.join('\n');
}

function triangleNormal(a: [number, number, number], b: [number, number, number], c: [number, number, number]): [number, number, number] {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

export function buildStlFile(doc: CadDocument): string {
  const name = doc.title.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40) || 'openagent_cad';
  const lines: string[] = [`solid ${name}`];
  const addTri = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => {
    const n = triangleNormal(a, b, c);
    lines.push(
      `  facet normal ${num(n[0])} ${num(n[1])} ${num(n[2])}`,
      '    outer loop',
      `      vertex ${num(a[0])} ${num(a[1])} ${num(a[2])}`,
      `      vertex ${num(b[0])} ${num(b[1])} ${num(b[2])}`,
      `      vertex ${num(c[0])} ${num(c[1])} ${num(c[2])}`,
      '    endloop',
      '  endfacet'
    );
  };

  const extrudePrism = (pts: Array<{ x: number; y: number }>, z0: number, z1: number) => {
    if (pts.length < 3) return;
    let cx = 0, cy = 0;
    for (const p of pts) { cx += p.x; cy += p.y; }
    cx /= pts.length;
    cy /= pts.length;

    for (let i = 0; i < pts.length; i++) {
      const p1 = pts[i];
      const p2 = pts[(i + 1) % pts.length];
      // Side wall
      addTri([p1.x, p1.y, z0], [p2.x, p2.y, z0], [p2.x, p2.y, z1]);
      addTri([p1.x, p1.y, z0], [p2.x, p2.y, z1], [p1.x, p1.y, z1]);
      // Top & bottom cap fans
      addTri([cx, cy, z1], [p1.x, p1.y, z1], [p2.x, p2.y, z1]);
      addTri([cx, cy, z0], [p2.x, p2.y, z0], [p1.x, p1.y, z0]);
    }
  };

  for (const e of doc.entities) {
    const h = Math.max(1, e.extrudeMm ?? doc.extrudeHeightMm ?? 8);
    if (e.type === 'rect') {
      const x = e.x1 ?? 0, y = e.y1 ?? 0, w = e.w ?? 0, hh = e.h ?? 0;
      if (w > 0 && hh > 0) {
        extrudePrism([{ x, y }, { x: x + w, y }, { x: x + w, y: y + hh }, { x, y: y + hh }], 0, h);
      }
    } else if (e.type === 'circle') {
      const cx = e.cx ?? 0, cy = e.cy ?? 0, r = Math.max(0.5, e.r ?? 1);
      const segs = 24;
      const pts: Array<{ x: number; y: number }> = [];
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
      }
      extrudePrism(pts, 0, h);
    } else if (e.type === 'polygon' && Array.isArray(e.points) && e.points.length >= 3) {
      extrudePrism(e.points, 0, h);
    }
  }

  // Ensure valid STL even if model only drew lines
  if (lines.length === 1) {
    extrudePrism(
      [
        { x: 0, y: 0 },
        { x: Math.max(10, doc.widthMm), y: 0 },
        { x: Math.max(10, doc.widthMm), y: Math.max(10, doc.heightMm) },
        { x: 0, y: Math.max(10, doc.heightMm) },
      ],
      0,
      Math.max(4, doc.extrudeHeightMm)
    );
  }

  lines.push(`endsolid ${name}`, '');
  return lines.join('\n');
}

export function downloadCadArtifact(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
