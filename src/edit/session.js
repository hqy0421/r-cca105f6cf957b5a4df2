import { validate } from "../project/project.js";

const HISTORY_LIMIT = 50;

export function createEditor(initial) {
  let current = structuredClone(validate(initial));
  let pending = null;
  const past = [];
  const future = [];

  function begin() {
    if (pending) throw new Error("Finish the current edit first.");
    pending = { before: current, error: null };
  }

  function propose(change) {
    if (!pending) throw new Error("Start an edit first.");
    const candidate = structuredClone(pending.before);
    try {
      change(candidate);
      current = validate(candidate);
      pending.error = null;
    } catch (error) {
      pending.error = error;
    }
    return pending.error;
  }

  function cancel() {
    if (!pending) return;
    current = pending.before;
    pending = null;
  }

  function commit() {
    if (!pending) return;
    const { before, error } = pending;
    if (error) {
      cancel();
      throw error;
    }
    pending = null;
    if (JSON.stringify(before) === JSON.stringify(current)) return;
    past.push(before);
    if (past.length > HISTORY_LIMIT) past.shift();
    future.length = 0;
  }

  return {
    get project() { return current; },
    get canUndo() { return past.length > 0 && !pending; },
    get canRedo() { return future.length > 0 && !pending; },
    begin, propose, commit, cancel,
    change(change) {
      begin();
      propose(change);
      commit();
    },
    replace(next) {
      const checked = structuredClone(validate(next));
      this.change((candidate) => {
        for (const key of Object.keys(candidate)) delete candidate[key];
        Object.assign(candidate, checked);
      });
    },
    undo() {
      if (!this.canUndo) return;
      future.push(current);
      current = past.pop();
    },
    redo() {
      if (!this.canRedo) return;
      past.push(current);
      current = future.pop();
    },
  };
}

export function pointList(project, deviceId, maskId) {
  const device = project.devices.find((item) => item.id === deviceId);
  return maskId ? device.masks.find((mask) => mask.id === maskId).points : device.quad;
}

export function makeMask(project, deviceId) {
  const device = project.devices.find((item) => item.id === deviceId);
  const index = device.masks.length;
  let number = index + 1;
  while (device.masks.some((mask) => mask.id === "mask-" + number)) number++;
  const center = device.quad.reduce((sum, point) => ({
    x: sum.x + point.x / 4, y: sum.y + point.y / 4,
  }), { x: 0, y: 0 });
  const { width, height } = project.wall;
  const spanX = Math.min(width * 0.055, center.x, width - center.x) * 0.7;
  const spanY = Math.min(height * 0.095, center.y, height - center.y) * 0.7;
  const mask = {
    id: "mask-" + number,
    points: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => ({
      x: center.x + x * spanX, y: center.y + y * spanY,
    })),
  };
  device.masks.push(mask);
  return mask.id;
}
