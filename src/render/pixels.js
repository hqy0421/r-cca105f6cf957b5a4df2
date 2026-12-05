import { contains, homography, inverse, map } from "../geometry/plane.js";

export function prepare(device) {
  const toWall = homography(device.quad);
  return {
    toWall, toDevice: inverse(toWall), device,
    masks: device.masks.map(({ points }) => ({
      points,
      left: Math.min(...points.map((point) => point.x)),
      right: Math.max(...points.map((point) => point.x)),
      top: Math.min(...points.map((point) => point.y)),
      bottom: Math.max(...points.map((point) => point.y)),
    })),
  };
}

export function masked(layer, x, y) {
  return layer.masks.some((mask) => x >= mask.left && x <= mask.right
    && y >= mask.top && y <= mask.bottom && contains(mask.points, x, y));
}

export function weight(layer, u, v, x, y) {
  if (!layer.device.enabled || !(u >= 0 && u <= 1 && v >= 0 && v <= 1)) return 0;
  if (masked(layer, x, y)) return 0;
  const { left, right, top, bottom } = layer.device.fade;
  return Math.min(1, left ? u / left : 1, right ? (1 - u) / right : 1,
    top ? v / top : 1, bottom ? (1 - v) / bottom : 1);
}

function sample(out, offset, source, wall, x, y, amount) {
  if (amount > 0 && x >= 0 && x <= wall.width && y >= 0 && y <= wall.height) {
    const sx = Math.min(source.width - 1, Math.floor(x / wall.width * source.width));
    const sy = Math.min(source.height - 1, Math.floor(y / wall.height * source.height));
    const at = (sy * source.width + sx) * 4;
    const factor = amount * source.data[at + 3] / 255;
    for (let channel = 0; channel < 3; channel++) {
      out[offset + channel] = source.data[at + channel] * factor;
    }
  }
  out[offset + 3] = 255;
}

export function wallPixels(project, source, deviceId = null) {
  const { width, height } = project.wall;
  const layers = project.devices.filter((device) => device.enabled && (!deviceId || device.id === deviceId))
    .map(prepare);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let row = 0; row < height; row++) {
    const y = row + 0.5;
    for (let col = 0; col < width; col++) {
      const x = col + 0.5;
      let total = 0;
      for (const layer of layers) {
        const { x: u, y: v } = map(layer.toDevice, x, y);
        total += weight(layer, u, v, x, y);
      }
      sample(data, (row * width + col) * 4, source, project.wall, x, y, total);
    }
  }
  return { width, height, data };
}

export function devicePixels(project, source, device) {
  const { width, height } = device;
  const layer = prepare(device);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let row = 0; row < height; row++) {
    const v = (row + 0.5) / height;
    for (let col = 0; col < width; col++) {
      const u = (col + 0.5) / width;
      const { x, y } = map(layer.toWall, u, v);
      sample(data, (row * width + col) * 4, source, project.wall, x, y, weight(layer, u, v, x, y));
    }
  }
  return { width, height, data };
}

export function paint(canvas, { width, height, data }) {
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  canvas.getContext("2d").putImageData(new ImageData(data, width, height), 0, 0);
}
