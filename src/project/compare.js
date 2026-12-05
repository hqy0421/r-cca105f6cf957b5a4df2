import { compareFootprints } from "../geometry/quality.js";

const count = points => points.length;
const flat = shape => shape.points.map(point => [point.x, point.y]).flat();

function compareMasks(previous, current) {
  const left = new Map(previous.map(shape => [shape.id, shape]));
  const right = new Map(current.map(shape => [shape.id, shape]));
  const results = [];
  for (const id of new Set([...left.keys(), ...right.keys()])) {
    const before = left.get(id);
    const after = right.get(id);
    if (!before || !after) {
      results.push({ id, change: before ? "removed" : "added", previousPoints: count(before?.points ?? []),
        currentPoints: count(after?.points ?? []) });
      continue;
    }
    const old = flat(before);
    const recent = flat(after);
    if (old.length !== recent.length || old.some((value, index) => value !== recent[index])) {
      results.push({ id, change: "moved", previousPoints: count(before.points), currentPoints: count(after.points) });
    }
  }
  return results;
}

export function compareCalibrations(previous, current) {
  const old = new Map(previous.devices.map(device => [device.id, device]));
  const recent = new Map(current.devices.map(device => [device.id, device]));
  const resizing = previous.wall.width !== current.wall.width || previous.wall.height !== current.wall.height;
  const notes = [];
  for (const id of new Set([...old.keys(), ...recent.keys()])) {
    const before = old.get(id);
    const after = recent.get(id);
    const changes = [];
    if (!before || !after) {
      notes.push({ id, label: (before ?? after).name, status: before ? "removed" : "added",
        changes: [], masks: [], numbers: null });
      continue;
    }
    if (before.name !== after.name) changes.push({ label: "Label", before: before.name, after: after.name });
    if (before.enabled !== after.enabled) changes.push({ label: "Power", before: before.enabled, after: after.enabled });
    if (before.width !== after.width || before.height !== after.height) {
      changes.push({ label: "Raster dimensions", before: before.width + " × " + before.height,
        after: after.width + " × " + after.height });
    }
    for (const edge of ["left", "top", "right", "bottom"]) {
      if (before.fade[edge] !== after.fade[edge]) {
        changes.push({ label: edge + " edge fade", before: before.fade[edge], after: after.fade[edge] });
      }
    }
    const masks = compareMasks(before.masks, after.masks);
    const numbers = resizing ? null : compareFootprints(before, after);
    const moved = numbers && numbers.largestCornerMovement > 0;
    notes.push({ id, label: after.name, status: changes.length || masks.length || moved ? "changed" : "retained",
      changes, masks, numbers });
  }
  return { resizing, notes, before: previous.wall, after: current.wall };
}
