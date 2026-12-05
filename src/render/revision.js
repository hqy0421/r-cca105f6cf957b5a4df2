import { illuminate } from "./coverage.js";
import { wallPixels } from "./pixels.js";

const color = { nowDark: [222, 94, 95], nowLit: [65, 196, 145], changed: [218, 172, 57], same: [44, 62, 65] };

export function overlayRevisions(before, after, artwork, threshold = 8) {
  if (!Number.isInteger(threshold) || threshold < 0 || threshold > 254) {
    throw new Error("Pixel difference needs a threshold from 0 to 254.");
  }
  const { width, height } = before.wall;
  if (after.wall.width !== width || after.wall.height !== height) {
    throw new Error("Match wall dimensions to compare pixel changes.");
  }
  const old = wallPixels(before, artwork);
  const next = wallPixels(after, artwork);
  const ground = illuminate(before);
  const current = illuminate(after);
  const data = new Uint8ClampedArray(width * height * 4);
  const counters = { changed: 0, nowDark: 0, nowLit: 0, same: 0 };
  for (let index = 0; index < width * height; index++) {
    const x = index * 4;
    const delta = Math.max(Math.abs(old.data[x] - next.data[x]),
      Math.abs(old.data[x + 1] - next.data[x + 1]), Math.abs(old.data[x + 2] - next.data[x + 2]));
    const shifted = ground.coverage[index] > 0 && current.coverage[index] === 0 ? "nowDark"
      : current.coverage[index] > 0 && ground.coverage[index] === 0 ? "nowLit"
        : delta > threshold ? "changed" : "same";
    counters[shifted]++;
    const pigment = color[shifted];
    data[x] = pigment[0];
    data[x + 1] = pigment[1];
    data[x + 2] = pigment[2];
    data[x + 3] = 255;
  }
  return { threshold, counters, before: old, current: next, difference: { width, height, data } };
}

export const revisionColors = Object.freeze(color);
