import { map } from "../geometry/plane.js";
import { footprint } from "../geometry/quality.js";
import { masked, prepare, weight } from "./pixels.js";

const palette = {
  uncovered: [47, 42, 53],
  blocked: [163, 60, 93],
  low: [180, 100, 51],
  balanced: [37, 123, 121],
  high: [189, 157, 66],
};

function pointInUnit(u, v) {
  return u >= 0 && u <= 1 && v >= 0 && v <= 1;
}

function key(lo, hi, geometric, active, total) {
  if (geometric === 0) return "uncovered";
  if (active === 0) return "blocked";
  if (total < lo) return "low";
  if (total > hi) return "high";
  return "balanced";
}

function measureTile(left, top, width, height) {
  return { left, top, width, height, pixels: 0, overlap: 0, min: Infinity, max: 0, total: 0,
    uncovered: 0, blocked: 0, low: 0, balanced: 0, high: 0 };
}

export function illuminate(project, { lo = 0.8, hi = 1.2, tile = 64 } = {}) {
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || lo < 0 || lo > hi || hi > 6) {
    throw new Error("Choose a brightness range between 0 and 6.");
  }
  if (!Number.isInteger(tile) || tile < 24 || tile > 256) {
    throw new Error("Coverage grid side must be 24–256 wall pixels.");
  }
  const { width, height } = project.wall;
  const columns = Math.ceil(width / tile);
  const rows = Math.ceil(height / tile);
  const mapData = new Uint8ClampedArray(width * height * 4);
  const coverage = new Uint8Array(width * height);
  const intensity = new Float32Array(width * height);
  const geometry = project.devices.map(prepare);
  const observations = project.devices.map(device => ({
    id: device.id, name: device.name, enabled: device.enabled, geometry: footprint(device),
    inside: 0, eligible: 0, masked: 0, zeroBlend: 0, shared: 0, light: 0,
  }));
  const cells = Array.from({ length: rows * columns }, (_, index) => {
    const left = (index % columns) * tile;
    const top = Math.floor(index / columns) * tile;
    return measureTile(left, top, Math.min(width - left, tile), Math.min(height - top, tile));
  });
  const score = { uncovered: 0, blocked: 0, low: 0, balanced: 0, high: 0, overlap: 0, total: 0 };
  const perPoint = new Float32Array(geometry.length);
  for (let row = 0; row < height; row++) {
    const y = row + 0.5;
    for (let col = 0; col < width; col++) {
      const x = col + 0.5;
      let present = 0;
      let usable = 0;
      let total = 0;
      for (let index = 0; index < geometry.length; index++) {
        const layer = geometry[index];
        const { x: u, y: v } = map(layer.toDevice, x, y);
        perPoint[index] = 0;
        if (!pointInUnit(u, v)) continue;
        const seen = observations[index];
        present++;
        seen.inside++;
        if (!seen.enabled) continue;
        const contribution = weight(layer, u, v, x, y);
        perPoint[index] = contribution;
        if (contribution > 0) {
          seen.light += contribution;
          seen.eligible++;
          usable++;
          total += contribution;
        } else if (masked(layer, x, y)) {
          seen.masked++;
        } else {
          seen.zeroBlend++;
        }
      }
      if (usable > 1) {
        for (let index = 0; index < perPoint.length; index++) {
          if (perPoint[index] > 0) observations[index].shared++;
        }
      }
      const category = key(lo, hi, present, usable, total);
      const cell = cells[Math.floor(row / tile) * columns + Math.floor(col / tile)];
      cell.pixels++;
      cell[category]++;
      cell.min = Math.min(cell.min, total);
      cell.max = Math.max(cell.max, total);
      cell.total += total;
      if (usable > 1) cell.overlap++;
      score[category]++;
      if (usable > 1) score.overlap++;
      score.total += total;
      const at = row * width + col;
      coverage[at] = usable;
      intensity[at] = total;
      const offset = at * 4;
      const color = palette[category];
      mapData[offset] = color[0];
      mapData[offset + 1] = color[1];
      mapData[offset + 2] = color[2];
      mapData[offset + 3] = 255;
    }
  }
  return {
    wall: { width, height }, score, projectors: observations,
    cells, thresholds: { lo, hi, tile }, map: { width, height, data: mapData }, coverage, intensity,
  };
}

export function trimCoverage(report, left, top, right, bottom) {
  const { width, height } = report.wall;
  if (![left, top, right, bottom].every(Number.isInteger) ||
      left < 0 || top < 0 || right > width || bottom > height || left >= right || top >= bottom) {
    throw new Error("The selected rectangle must stay within the wall.");
  }
  const summary = { width: right - left, height: bottom - top, dark: 0, overlap: 0, total: 0, min: Infinity, max: 0 };
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) {
      const at = y * width + x;
      const projects = report.coverage[at];
      const visible = report.intensity[at];
      summary.total += visible;
      summary.min = Math.min(summary.min, visible);
      summary.max = Math.max(summary.max, visible);
      if (projects === 0) summary.dark++;
      if (projects > 1) summary.overlap++;
    }
  }
  summary.mean = summary.total / (summary.width * summary.height);
  return summary;
}

export const categoryColors = Object.freeze(palette);
