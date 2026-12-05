import { EDGE_NAMES } from "../project/project.js";

const MAX_MASKS = 16;

function uniqueMaskId(existing, base) {
  const used = new Set(existing.map((mask) => mask.id));
  if (!used.has(base)) return base;
  let number = 1;
  let id = base + "-" + number;
  while (used.has(id)) id = base + "-" + (++number);
  return id;
}

// One atomic failover: the failed projector goes dark but stays in the calibration,
// while the spare keeps its own corners and native raster and takes over its edge
// fades and wall-space occlusions. The spare's own occlusion stays in place, so both
// masks block light where they apply.
export function takeOver(project, failedId, spareId) {
  const failed = project.devices.find((device) => device.id === failedId);
  const spare = project.devices.find((device) => device.id === spareId);
  if (!failed || !spare) throw new Error("Choose two projectors for the failover.");
  if (failedId === spareId) throw new Error("The standby projector must differ from the failed projector.");
  if (spare.masks.length + failed.masks.length > MAX_MASKS) {
    throw new Error("A projector can keep at most 16 occlusions after a failover.");
  }
  spare.fade = Object.fromEntries(EDGE_NAMES.map((edge) => [edge, failed.fade[edge]]));
  for (const mask of failed.masks) {
    const id = uniqueMaskId(spare.masks, mask.id);
    spare.masks.push({ id, points: structuredClone(mask.points) });
  }
  spare.enabled = true;
  failed.enabled = false;
}
