import fs from "node:fs";
import path from "node:path";
import { IMAGE_DIR, MAP_SVG_PATH, WORLD_MAP_SVG_PATH } from "./paths.js";

function displayWidth(str) {
  let width = 0;
  for (const ch of str) {
    const code = ch.codePointAt(0);
    if (
      (code >= 0x4e00 && code <= 0x9fff) ||
      (code >= 0x3000 && code <= 0x303f) ||
      (code >= 0xff00 && code <= 0xffef)
    ) {
      width += 2;
    } else {
      width += 1;
    }
  }
  return width;
}

function centerPad(str, targetWidth) {
  const w = displayWidth(str);
  if (w >= targetWidth) return str;
  const left = Math.floor((targetWidth - w) / 2);
  const right = targetWidth - w - left;
  return `${" ".repeat(left)}${str}${" ".repeat(right)}`;
}

function getRegionBounds(regionRooms) {
  if (!regionRooms || regionRooms.length === 0) {
    return { minX: -2, maxX: 2, minY: -1, maxY: 1 };
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const r of regionRooms) {
    if (r.coord.x < minX) minX = r.coord.x;
    if (r.coord.x > maxX) maxX = r.coord.x;
    if (r.coord.y < minY) minY = r.coord.y;
    if (r.coord.y > maxY) maxY = r.coord.y;
  }
  return { minX, maxX, minY, maxY };
}

/**
 * Render the dynamic data-driven ASCII map for the current region.
 */
export function renderAsciiMap(worldData, exploredRooms, currentRoomId, lang = "zh") {
  const explored = new Set(exploredRooms || []);
  const currentRegionId = worldData.roomsById[currentRoomId]?.region_id ?? "pingan";
  const regionRooms = worldData.rooms.filter((r) => (r.region_id ?? "pingan") === currentRegionId);
  const { minX, maxX, minY, maxY } = getRegionBounds(regionRooms);
  const cols = maxX - minX + 1;

  const grid = new Map();
  for (const room of regionRooms) {
    grid.set(`${room.coord.x},${room.coord.y}`, room);
  }

  function cellLabel(x, y) {
    const room = grid.get(`${x},${y}`);
    if (!room) return "";
    if (!explored.has(room.id)) return "[?]";
    const name = room.name[lang] ?? room.name.zh;
    return room.id === currentRoomId ? `[*${name}*]` : `[${name}]`;
  }

  const colWidths = [];
  for (let x = minX; x <= maxX; x += 1) {
    let maxW = 3;
    for (let y = minY; y <= maxY; y += 1) {
      const lbl = cellLabel(x, y);
      if (lbl) maxW = Math.max(maxW, displayWidth(lbl));
    }
    colWidths.push(maxW);
  }

  function renderRoomRow(y) {
    const parts = [];
    for (let col = 0; col < cols; col += 1) {
      const x = minX + col;
      const lbl = cellLabel(x, y);
      parts.push(lbl ? centerPad(lbl, colWidths[col]) : " ".repeat(colWidths[col]));
      if (col < cols - 1) {
        const left = grid.get(`${x},${y}`);
        const right = grid.get(`${x + 1},${y}`);
        const connected = Boolean(left && right && left.exits?.east === right.id);
        parts.push(connected ? " - " : "   ");
      }
    }
    return parts.join("");
  }

  function renderVerticalRow(yTop) {
    const parts = [];
    for (let col = 0; col < cols; col += 1) {
      const x = minX + col;
      const top = grid.get(`${x},${yTop}`);
      const bottom = grid.get(`${x},${yTop + 1}`);
      const connected = Boolean(top && bottom && top.exits?.south === bottom.id);
      parts.push(connected ? centerPad("|", colWidths[col]) : " ".repeat(colWidths[col]));
      if (col < cols - 1) parts.push("   ");
    }
    return parts.join("");
  }

  const lines = [];
  for (let y = minY; y <= maxY; y += 1) {
    lines.push(renderRoomRow(y));
    if (y < maxY) {
      lines.push(renderVerticalRow(y));
    }
  }
  return lines.join("\n");
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function wrapLabel(text, maxLen = 11) {
  if (text.length <= maxLen || !text.includes(" ")) {
    return [text];
  }
  const words = text.split(" ");
  const lines = [];
  let current = "";
  for (const w of words) {
    if (!current) {
      current = w;
    } else if (`${current} ${w}`.length <= maxLen) {
      current = `${current} ${w}`;
    } else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 2);
}

/**
 * Render Xuan-paper ink-wash SVG map for the current region (dynamic grid, vermilion current room, dashed fog).
 */
export function renderSvgMap(worldData, exploredRooms, currentRoomId, lang = "zh") {
  const explored = new Set(exploredRooms || []);
  const currentRegionId = worldData.roomsById[currentRoomId]?.region_id ?? "pingan";
  const region = worldData.regionsById?.[currentRegionId];
  const regionRooms = worldData.rooms.filter((r) => (r.region_id ?? "pingan") === currentRegionId);
  const regionRoomIds = new Set(regionRooms.map((r) => r.id));
  const { minX, maxX, minY, maxY } = getRegionBounds(regionRooms);
  const cols = maxX - minX + 1;
  const rows = maxY - minY + 1;

  const boxW = 132;
  const boxH = 62;
  const colStep = 160;
  const rowStep = 112;
  const originX = 40;
  const originY = 74;
  const svgW = Math.max(860, originX * 2 + (cols - 1) * colStep + boxW);
  const svgH = originY + (rows - 1) * rowStep + boxH + 40;

  function boxCenter(room) {
    const col = room.coord.x - minX;
    const row = room.coord.y - minY;
    return {
      x: originX + col * colStep + boxW / 2,
      y: originY + row * rowStep + boxH / 2,
      rx: originX + col * colStep,
      ry: originY + row * rowStep,
    };
  }

  const edgeLines = [];
  const seenEdges = new Set();
  for (const room of regionRooms) {
    const a = boxCenter(room);
    for (const targetId of Object.values(room.exits)) {
      if (!regionRoomIds.has(targetId)) continue;
      const pairKey = [room.id, targetId].sort().join("--");
      if (seenEdges.has(pairKey)) continue;
      seenEdges.add(pairKey);
      const target = worldData.roomsById[targetId];
      if (!target) continue;
      const b = boxCenter(target);
      const bothExplored = explored.has(room.id) && explored.has(target.id);
      const stroke = bothExplored ? "#4a3f35" : "#b5a898";
      const dash = bothExplored ? "" : ' stroke-dasharray="5,4"';
      edgeLines.push(
        `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${stroke}" stroke-width="2.5"${dash}/>`
      );
    }
  }

  const nodes = [];
  for (const room of regionRooms) {
    const pos = boxCenter(room);
    const isExplored = explored.has(room.id);
    const isCurrent = room.id === currentRoomId;

    if (!isExplored) {
      nodes.push(
        `<g>` +
          `<rect x="${pos.rx}" y="${pos.ry}" width="${boxW}" height="${boxH}" rx="6" fill="#efe6d5" stroke="#9a8b7a" stroke-width="1.5" stroke-dasharray="5,4"/>` +
          `<text x="${pos.x}" y="${pos.y + 6}" text-anchor="middle" font-size="18" font-family="serif" fill="#8b7d6b">?</text>` +
          `</g>`
      );
      continue;
    }

    const fill = isCurrent ? "#fdf2ee" : "#fbf7ee";
    const stroke = isCurrent ? "#b83b2a" : "#3c3228";
    const strokeW = isCurrent ? "3" : "1.8";
    const textFill = isCurrent ? "#a32919" : "#2b231b";
    const rawName = room.name[lang] ?? room.name.zh;
    const lines = lang === "en" ? wrapLabel(rawName, 13) : [rawName];
    const fontSize = lang === "en" ? (lines.length > 1 ? 12 : 13) : 15;

    let textSvg;
    if (lines.length === 1) {
      textSvg = `<text x="${pos.x}" y="${pos.y + 5}" text-anchor="middle" font-size="${fontSize}" font-weight="${isCurrent ? "bold" : "normal"}" font-family="'Noto Serif SC', Georgia, serif" fill="${textFill}">${escapeXml(lines[0])}</text>`;
    } else {
      textSvg =
        `<text x="${pos.x}" y="${pos.y - 3}" text-anchor="middle" font-size="${fontSize}" font-weight="${isCurrent ? "bold" : "normal"}" font-family="'Noto Serif SC', Georgia, serif" fill="${textFill}">${escapeXml(lines[0])}</text>` +
        `<text x="${pos.x}" y="${pos.y + 14}" text-anchor="middle" font-size="${fontSize}" font-weight="${isCurrent ? "bold" : "normal"}" font-family="'Noto Serif SC', Georgia, serif" fill="${textFill}">${escapeXml(lines[1])}</text>`;
    }

    const badge = isCurrent
      ? `<circle cx="${pos.rx + boxW - 12}" cy="${pos.ry + 12}" r="4.5" fill="#b83b2a"/>`
      : "";

    nodes.push(
      `<g>` +
        `<rect x="${pos.rx}" y="${pos.ry}" width="${boxW}" height="${boxH}" rx="6" fill="${fill}" stroke="${stroke}" stroke-width="${strokeW}"/>` +
        badge +
        textSvg +
        `</g>`
    );
  }

  const regionLabel = region ? (region.name[lang] ?? region.name.zh) : "";
  const title = lang === "en"
    ? (regionLabel ? `Jianghu Map · ${regionLabel}` : "Jianghu Map")
    : (regionLabel ? `江湖舆图 · ${regionLabel}` : "江湖舆图");
  const legend = lang === "en" ? "Red: Current · Dashed ?: Unexplored" : "朱红：当前所在 · 虚线？：未探迷雾";

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgW} ${svgH}" width="${svgW}" height="${svgH}">`,
    `<rect width="${svgW}" height="${svgH}" fill="#f7f1e3"/>`,
    `<rect x="12" y="12" width="${svgW - 24}" height="${svgH - 24}" fill="none" stroke="#8c7a65" stroke-width="1.5"/>`,
    `<rect x="18" y="18" width="${svgW - 36}" height="${svgH - 36}" fill="none" stroke="#c4b59d" stroke-width="1"/>`,
    `<text x="40" y="48" font-size="22" font-weight="bold" font-family="'Noto Serif SC', Georgia, serif" fill="#2b231b">${escapeXml(title)}</text>`,
    `<text x="${svgW - 40}" y="46" text-anchor="end" font-size="13" font-family="'Noto Serif SC', Georgia, serif" fill="#6b5d4d">${escapeXml(legend)}</text>`,
    ...edgeLines,
    ...nodes,
    `</svg>`,
  ].join("\n");
}

export function writeMapSvg(worldData, exploredRooms, currentRoomId, lang = "zh") {
  fs.mkdirSync(IMAGE_DIR, { recursive: true });
  const svg = renderSvgMap(worldData, exploredRooms, currentRoomId, lang);
  const tmpPath = path.join(IMAGE_DIR, `map.svg.tmp.${process.pid}.${Date.now()}`);
  fs.writeFileSync(tmpPath, svg, "utf8");
  fs.renameSync(tmpPath, MAP_SVG_PATH);
}

export function removeMapSvg() {
  if (fs.existsSync(MAP_SVG_PATH)) {
    fs.unlinkSync(MAP_SVG_PATH);
  }
}

export function getVisibleRegionIds(worldData, exploredRegions) {
  const explored = new Set(exploredRegions || ["pingan"]);
  const visible = new Set(explored);
  for (const regId of explored) {
    const neighbors = worldData.adjacentRegionsById?.[regId] || [];
    for (const n of neighbors) {
      visible.add(n);
    }
  }
  return visible;
}

export function renderWorldAsciiMap(worldData, exploredRegions, currentRegionId, lang = "zh") {
  const visible = getVisibleRegionIds(worldData, exploredRegions);
  const sorted = [...(worldData.regions || [])].sort((a, b) => a.world_coord.x - b.world_coord.x);
  return sorted
    .map((reg) => {
      if (!visible.has(reg.id)) return "[?]";
      const name = reg.name[lang] ?? reg.name.zh;
      return reg.id === currentRegionId ? `[*${name}*]` : `[${name}]`;
    })
    .join(" === ");
}

export function renderWorldSvgMap(worldData, exploredRegions, currentRegionId, lang = "zh") {
  const visible = getVisibleRegionIds(worldData, exploredRegions);
  const sorted = [...(worldData.regions || [])].sort((a, b) => a.world_coord.x - b.world_coord.x);

  const boxW = 136;
  const boxH = 66;
  const colStep = 160;
  const originX = 40;
  const boxY = 120;

  const edges = [];
  for (let i = 0; i < sorted.length - 1; i += 1) {
    const a = sorted[i];
    const b = sorted[i + 1];
    const x1 = originX + i * colStep + boxW;
    const x2 = originX + (i + 1) * colStep;
    const y = boxY + boxH / 2;
    const bothVisible = visible.has(a.id) && visible.has(b.id);
    const stroke = bothVisible ? "#4a3f35" : "#b5a898";
    const dash = bothVisible ? "" : ' stroke-dasharray="5,4"';
    edges.push(`<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="${stroke}" stroke-width="3"${dash}/>`);
  }

  const nodes = sorted.map((reg, idx) => {
    const rx = originX + idx * colStep;
    const cx = rx + boxW / 2;
    const cy = boxY + boxH / 2;
    if (!visible.has(reg.id)) {
      return (
        `<g>` +
        `<rect x="${rx}" y="${boxY}" width="${boxW}" height="${boxH}" rx="8" fill="#efe6d5" stroke="#9a8b7a" stroke-width="1.5" stroke-dasharray="5,4"/>` +
        `<text x="${cx}" y="${cy + 6}" text-anchor="middle" font-size="18" font-family="serif" fill="#8b7d6b">?</text>` +
        `</g>`
      );
    }
    const isCurrent = reg.id === currentRegionId;
    const fill = isCurrent ? "#fdf2ee" : "#fbf7ee";
    const stroke = isCurrent ? "#b83b2a" : "#3c3228";
    const strokeW = isCurrent ? "3" : "1.8";
    const textFill = isCurrent ? "#a32919" : "#2b231b";
    const rawName = reg.name[lang] ?? reg.name.zh;
    const badge = isCurrent ? `<circle cx="${rx + boxW - 12}" cy="${boxY + 12}" r="4.5" fill="#b83b2a"/>` : "";
    return (
      `<g>` +
      `<rect x="${rx}" y="${boxY}" width="${boxW}" height="${boxH}" rx="8" fill="${fill}" stroke="${stroke}" stroke-width="${strokeW}"/>` +
      badge +
      `<text x="${cx}" y="${cy + 5}" text-anchor="middle" font-size="15" font-weight="${isCurrent ? "bold" : "normal"}" font-family="'Noto Serif SC', Georgia, serif" fill="${textFill}">${escapeXml(rawName)}</text>` +
      `</g>`
    );
  });

  const title = lang === "en" ? "Silk Road World Map" : "九州丝路舆图";
  const legend = lang === "en" ? "Red: Current · Dashed ?: Unexplored" : "朱红：当前所在 · 虚线？：未探迷雾";

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 860 260" width="860" height="260">`,
    `<rect width="860" height="260" fill="#f7f1e3"/>`,
    `<rect x="12" y="12" width="836" height="236" fill="none" stroke="#8c7a65" stroke-width="1.5"/>`,
    `<rect x="18" y="18" width="824" height="224" fill="none" stroke="#c4b59d" stroke-width="1"/>`,
    `<text x="40" y="48" font-size="22" font-weight="bold" font-family="'Noto Serif SC', Georgia, serif" fill="#2b231b">${escapeXml(title)}</text>`,
    `<text x="820" y="46" text-anchor="end" font-size="13" font-family="'Noto Serif SC', Georgia, serif" fill="#6b5d4d">${escapeXml(legend)}</text>`,
    ...edges,
    ...nodes,
    `</svg>`,
  ].join("\n");
}

export function writeWorldMapSvg(worldData, exploredRegions, currentRegionId, lang = "zh") {
  fs.mkdirSync(IMAGE_DIR, { recursive: true });
  const svg = renderWorldSvgMap(worldData, exploredRegions, currentRegionId, lang);
  const tmpPath = path.join(IMAGE_DIR, `world_map.svg.tmp.${process.pid}.${Date.now()}`);
  fs.writeFileSync(tmpPath, svg, "utf8");
  fs.renameSync(tmpPath, WORLD_MAP_SVG_PATH);
}

export function removeWorldMapSvg() {
  if (fs.existsSync(WORLD_MAP_SVG_PATH)) {
    fs.unlinkSync(WORLD_MAP_SVG_PATH);
  }
}
