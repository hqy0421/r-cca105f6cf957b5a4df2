import { homography, inverse, map } from "./plane.js";

const length = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);

function angle(a, origin, b) {
  const dot = (a.x - origin.x) * (b.x - origin.x) + (a.y - origin.y) * (b.y - origin.y);
  const magnitude = length(a, origin) * length(b, origin);
  return Math.acos(Math.max(-1, Math.min(1, dot / magnitude))) * 180 / Math.PI;
}

export function footprint(device) {
  const quad = device.quad;
  const sides = quad.map((point, index) => length(point, quad[(index + 1) % 4]));
  const angles = quad.map((point, index) => angle(quad[(index + 3) % 4], point, quad[(index + 1) % 4]));
  const cross = quad.reduce((sum, point, index) => {
    const next = quad[(index + 1) % 4];
    return sum + point.x * next.y - point.y * next.x;
  }, 0) / 2;
  const projector = homography(quad);
  const toDevice = inverse(projector);
  const center = map(projector, 0.5, 0.5);
  const horizontal = length(map(projector, 0.5 - 0.5 / device.width, 0.5),
    map(projector, 0.5 + 0.5 / device.width, 0.5));
  const vertical = length(map(projector, 0.5, 0.5 - 0.5 / device.height),
    map(projector, 0.5, 0.5 + 0.5 / device.height));
  const [x, y] = [map(toDevice, center.x + 1, center.y), map(toDevice, center.x, center.y + 1)];
  return {
    center, corners: quad, sides, angles, area: Math.abs(cross),
    wallPerPixel: { horizontal, vertical },
    deviceShiftPerWallPixel: {
      horizontal: Math.hypot((x.x - 0.5) * device.width, (x.y - 0.5) * device.height),
      vertical: Math.hypot((y.x - 0.5) * device.width, (y.y - 0.5) * device.height),
    },
  };
}

export function compareFootprints(left, right) {
  const before = footprint(left);
  const after = footprint(right);
  return {
    centerMovement: length(before.center, after.center),
    largestCornerMovement: Math.max(...before.corners.map((item, index) => length(item, after.corners[index]))),
    faceChange: after.area - before.area,
    oldArea: before.area,
    newArea: after.area,
    shortestSide: Math.min(...after.sides),
    steepestAngle: Math.min(...after.angles),
  };
}
