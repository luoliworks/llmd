import fs from "node:fs";
import path from "node:path";
import { IMAGE_DIR, MAP_SVG_PATH } from "./paths.js";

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

/**
 * Render the 5-line ASCII map with explicit vertical connectors (GDD 6.1 & 7.2).
 * Columns x: -2 (col 0), -1 (col 1), 0 (col 2), 1 (col 3), 2 (col 4)
 * Rows y: -1 (inn at col 2), 0 (temple..well), 1 (dojo..home)
 */
export function renderAsciiMap(worldData, exploredRooms, currentRoomId, lang = "zh") {
  const explored = new Set(exploredRooms || []);
  const grid = new Map();
  for (const room of worldData.rooms) {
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
  for (let x = -2; x <= 2; x += 1) {
    let maxW = 3;
    for (let y = -1; y <= 1; y += 1) {
      const lbl = cellLabel(x, y);
      if (lbl) maxW = Math.max(maxW, displayWidth(lbl));
    }
    colWidths.push(maxW);
  }

  const sep = " - ";
  const blankSep = "   ";

  // Row 0: y = -1 (only col 2 = x=0 inn)
  const line0 = [
    " ".repeat(colWidths[0]),
    blankSep,
    " ".repeat(colWidths[1]),
    blankSep,
    centerPad(cellLabel(0, -1), colWidths[2]),
    blankSep,
    " ".repeat(colWidths[3]),
    blankSep,
    " ".repeat(colWidths[4]),
  ].join("");

  // Row 1: vertical connector between inn (x=0,y=-1) and square (x=0,y=0)
  const line1 = [
    " ".repeat(colWidths[0]),
    blankSep,
    " ".repeat(colWidths[1]),
    blankSep,
    centerPad("|", colWidths[2]),
    blankSep,
    " ".repeat(colWidths[3]),
    blankSep,
    " ".repeat(colWidths[4]),
  ].join("");

  // Row 2: y = 0 (temple - road - square - pharmacy - well)
  const line2 = [
    centerPad(cellLabel(-2, 0), colWidths[0]),
    sep,
    centerPad(cellLabel(-1, 0), colWidths[1]),
    sep,
    centerPad(cellLabel(0, 0), colWidths[2]),
    sep,
    centerPad(cellLabel(1, 0), colWidths[3]),
    sep,
    centerPad(cellLabel(2, 0), colWidths[4]),
  ].join("");

  // Row 3: vertical connectors ONLY at x=0 (square-dojo) and x=1 (pharmacy-alley)
  const line3 = [
    " ".repeat(colWidths[0]),
    blankSep,
    " ".repeat(colWidths[1]),
    blankSep,
    centerPad("|", colWidths[2]),
    blankSep,
    centerPad("|", colWidths[3]),
    blankSep,
    " ".repeat(colWidths[4]),
  ].join("");

  // Row 4: y = 1 (dojo - alley - home)
  const line4 = [
    " ".repeat(colWidths[0]),
    blankSep,
    " ".repeat(colWidths[1]),
    blankSep,
    centerPad(cellLabel(0, 1), colWidths[2]),
    sep,
    centerPad(cellLabel(1, 1), colWidths[3]),
    sep,
    centerPad(cellLabel(2, 1), colWidths[4]),
  ].join("");

  return [line0, line1, line2, line3, line4].join("\n");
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
 * Render Xuan-paper ink-wash SVG map (5x3 grid, vermilion current room, dashed fog).
 */
export function renderSvgMap(worldData, exploredRooms, currentRoomId, lang = "zh") {
  const explored = new Set(exploredRooms || []);
  const boxW = 132;
  const boxH = 62;
  const colStep = 160;
  const rowStep = 112;
  const originX = 40;
  const originY = 74;

  function boxCenter(room) {
    const col = room.coord.x + 2;
    const row = room.coord.y + 1;
    return {
      x: originX + col * colStep + boxW / 2,
      y: originY + row * rowStep + boxH / 2,
      rx: originX + col * colStep,
      ry: originY + row * rowStep,
    };
  }

  const edgeLines = [];
  const seenEdges = new Set();
  for (const room of worldData.rooms) {
    const a = boxCenter(room);
    for (const targetId of Object.values(room.exits)) {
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
  for (const room of worldData.rooms) {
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

  const title = lang === "en" ? "Jianghu Map" : "江湖舆图";
  const legend = lang === "en" ? "Red: Current · Dashed ?: Unexplored" : "朱红：当前所在 · 虚线？：未探迷雾";

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 860 440" width="860" height="440">`,
    `<rect width="860" height="440" fill="#f7f1e3"/>`,
    `<rect x="12" y="12" width="836" height="416" fill="none" stroke="#8c7a65" stroke-width="1.5"/>`,
    `<rect x="18" y="18" width="824" height="404" fill="none" stroke="#c4b59d" stroke-width="1"/>`,
    `<text x="40" y="48" font-size="22" font-weight="bold" font-family="'Noto Serif SC', Georgia, serif" fill="#2b231b">${escapeXml(title)}</text>`,
    `<text x="820" y="46" text-anchor="end" font-size="13" font-family="'Noto Serif SC', Georgia, serif" fill="#6b5d4d">${escapeXml(legend)}</text>`,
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
