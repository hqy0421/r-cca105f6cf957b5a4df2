import { inWall, isPolygon, isQuad } from "../geometry/plane.js";

export const EDGE_NAMES = ["left", "right", "top", "bottom"];
const dimension = (value, max) => Number.isInteger(value) && value >= 1 && value <= max;
const validId = (value) => typeof value === "string" && /^[a-zA-Z0-9_-]{1,40}$/.test(value);
const validName = (value) => typeof value === "string" && value.trim().length > 0 && value.length <= 60;

function require(condition, message) {
  if (!condition) throw new Error(message);
}

export function validate(project) {
  require(project?.version === 1, "Choose an ExhibitBeam version 1 calibration.");
  const { wall, devices } = project;
  require(dimension(wall?.width, 1440) && dimension(wall?.height, 1000), "Invalid wall dimensions.");
  require(Array.isArray(devices) && devices.length >= 1 && devices.length <= 6, "Use one to six projectors.");
  const ids = new Set();
  for (const device of devices) {
    require(validId(device?.id) && !ids.has(device.id) && validName(device.name), "Invalid projector identity.");
    ids.add(device.id);
    require(typeof device.enabled === "boolean", "Invalid projector visibility.");
    require(dimension(device.width, 1920) && dimension(device.height, 1200), "Invalid projector dimensions.");
    require(Array.isArray(device.quad) && [...device.quad].every((point) => inWall(point, wall))
      && isQuad(device.quad), "Corners must form a clockwise convex quadrilateral inside the wall.");
    require(EDGE_NAMES.every((edge) => Number.isFinite(device.fade?.[edge])
      && device.fade[edge] >= 0 && device.fade[edge] <= 0.5), "Edge blends must be between 0 and 50%.");
    require(Array.isArray(device.masks) && device.masks.length <= 16, "Use up to 16 occlusions per projector.");
    const masks = new Set();
    for (const mask of device.masks) {
      require(validId(mask?.id) && !masks.has(mask.id), "Invalid occlusion identity.");
      masks.add(mask.id);
      require(Array.isArray(mask.points) && mask.points.length <= 32
        && [...mask.points].every((point) => inWall(point, wall)) && isPolygon(mask.points),
      "Occlusions must be simple polygons inside the wall.");
    }
  }
  return project;
}

export function readCalibration(text) {
  return validate(JSON.parse(text));
}

export function writeCalibration(project) {
  return JSON.stringify(validate(project), null, 2) + "\n";
}

const points = (pairs) => pairs.map(([x, y]) => ({ x, y }));

export function demoProject() {
  return {
    version: 1,
    wall: { width: 720, height: 416 },
    devices: [
      {
        id: "west", name: "West projector", width: 480, height: 270, enabled: true,
        quad: points([[22, 36], [439, 20], [453, 394], [49, 380]]),
        fade: { left: 0, top: 0, right: 0.29, bottom: 0 },
        masks: [{ id: "stand", points: points([[365, 250], [413, 238], [428, 331], [381, 345]]) }],
      },
      {
        id: "east", name: "East projector", width: 480, height: 270, enabled: true,
        quad: points([[311, 20], [698, 39], [672, 379], [298, 397]]),
        fade: { left: 0.29, top: 0, right: 0, bottom: 0 },
        masks: [],
      },
    ],
  };
}
