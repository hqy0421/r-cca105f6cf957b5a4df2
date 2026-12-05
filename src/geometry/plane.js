const EPSILON = 1e-8;

const cross = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

export function inWall(point, wall) {
  return point && Number.isFinite(point.x) && Number.isFinite(point.y)
    && point.x >= 0 && point.x <= wall.width && point.y >= 0 && point.y <= wall.height;
}

export function isQuad(points) {
  return points.length === 4 && points.every((point, index) =>
    cross(point, points[(index + 1) % 4], points[(index + 2) % 4]) > EPSILON);
}

function onSegment(a, b, point) {
  return Math.abs(cross(a, b, point)) <= EPSILON
    && point.x >= Math.min(a.x, b.x) - EPSILON && point.x <= Math.max(a.x, b.x) + EPSILON
    && point.y >= Math.min(a.y, b.y) - EPSILON && point.y <= Math.max(a.y, b.y) + EPSILON;
}

function intersects(a, b, c, d) {
  if (onSegment(a, b, c) || onSegment(a, b, d) || onSegment(c, d, a) || onSegment(c, d, b)) {
    return true;
  }
  return cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0;
}

export function isPolygon(points) {
  if (points.length < 3) return false;
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const previous = points[(i + points.length - 1) % points.length];
    if (Math.hypot(a.x - b.x, a.y - b.y) <= EPSILON) return false;
    if (onSegment(a, previous, b) || onSegment(a, b, previous)) return false;
    area += a.x * b.y - a.y * b.x;
    for (let j = i + 2; j < points.length; j++) {
      if (i === 0 && j === points.length - 1) continue;
      if (intersects(a, b, points[j], points[(j + 1) % points.length])) return false;
    }
  }
  return Math.abs(area) > EPSILON;
}

export function contains(points, x, y) {
  let inside = false;
  for (let i = 0, last = points.length - 1; i < points.length; last = i, i++) {
    const a = points[last];
    const b = points[i];
    if (onSegment(a, b, { x, y })) return true;
    if ((a.y > y) !== (b.y > y) && x < a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y)) {
      inside = !inside;
    }
  }
  return inside;
}

// Unit device rectangle to the four wall corners, in clockwise order from top left.
export function homography([a, b, c, d]) {
  const dx1 = b.x - c.x;
  const dx2 = d.x - c.x;
  const dx3 = a.x - b.x + c.x - d.x;
  const dy1 = b.y - c.y;
  const dy2 = d.y - c.y;
  const dy3 = a.y - b.y + c.y - d.y;
  const denominator = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / denominator;
  const h = (dx1 * dy3 - dx3 * dy1) / denominator;
  return [
    b.x - a.x + g * b.x, d.x - a.x + h * d.x, a.x,
    b.y - a.y + g * b.y, d.y - a.y + h * d.y, a.y,
    g, h, 1,
  ];
}

export function inverse([a, b, c, d, e, f, g, h, i]) {
  // The homogeneous scale cancels when evaluating the map.
  return [
    e * i - f * h, c * h - b * i, b * f - c * e,
    f * g - d * i, a * i - c * g, c * d - a * f,
    d * h - e * g, b * g - a * h, a * e - b * d,
  ];
}

export function map(matrix, x, y) {
  const w = matrix[6] * x + matrix[7] * y + matrix[8];
  return {
    x: (matrix[0] * x + matrix[1] * y + matrix[2]) / w,
    y: (matrix[3] * x + matrix[4] * y + matrix[5]) / w,
  };
}
