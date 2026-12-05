import { contains, homography, inverse, map } from "./plane.js";

const finite = value => Number.isFinite(value);

export function targetGrid(wall, columns, rows, inset) {
  if (![columns, rows].every(n => Number.isInteger(n) && n >= 2 && n <= 10)) {
    throw new Error("Use two to ten marks along each dimension.");
  }
  if (!finite(inset) || inset < 0 || inset >= 0.4) {
    throw new Error("Mark inset must be between zero and 40 percent.");
  }
  const spread = 1 - 2 * inset;
  const result = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const u = inset + spread * x / (columns - 1);
      const v = inset + spread * y / (rows - 1);
      result.push({ code: String.fromCharCode(65 + y) + (x + 1), x: wall.width * u, y: wall.height * v, u, v });
    }
  }
  return result;
}

function classify(device, matrix, target) {
  const { x, y } = target;
  const mapped = map(matrix, x, y);
  if (![mapped.x, mapped.y].every(finite) || mapped.x < 0 || mapped.y < 0 || mapped.x > 1 || mapped.y > 1) {
    return { id: device.id, name: device.name, state: "Outside" };
  }
  if (!device.enabled) return { id: device.id, name: device.name, state: "Off" };
  const masks = device.masks.filter(item => contains(item.points, x, y));
  if (masks.length) {
    return { id: device.id, name: device.name, state: "Obscured", masks: masks.map(mask => mask.id) };
  }
  return { id: device.id, name: device.name, state: "Visible" };
}

export function locationMarks(project, config) {
  if (!finite(config.width) || !finite(config.height) || config.width <= 0 || config.height <= 0) {
    throw new Error("Enter positive physical wall dimensions.");
  }
  if (!["mm", "cm", "m"].includes(config.unit)) throw new Error("Choose a wall dimension unit.");
  const maps = project.devices.map(device => ({ device, matrix: inverse(homography(device.quad)) }));
  const sites = targetGrid(project.wall, config.columns, config.rows, config.inset);
  return sites.map(mark => {
    const devices = maps.map(item => classify(item.device, item.matrix, mark));
    return { ...mark, across: mark.u * config.width, down: mark.v * config.height,
      devices, visible: devices.filter(device => device.state === "Visible").length };
  });
}

export function markerSummary(marks) {
  return marks.reduce((info, mark) => {
    if (!mark.visible) info.unlit++;
    else if (mark.visible === 1) info.single++;
    else info.shared++;
    return info;
  }, { unlit: 0, single: 0, shared: 0 });
}
