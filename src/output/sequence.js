import { devicePixels, wallPixels } from "../render/pixels.js";

function blackRaster({ width, height }) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let index = 3; index < data.length; index += 4) data[index] = 255;
  return { width, height, data };
}

export function cueImage(project, source, cue) {
  switch (cue.mode) {
    case "wall":
      return wallPixels(project, source);
    case "solo":
      return wallPixels(project, source, cue.device);
    case "native":
      return devicePixels(project, source, project.devices.find(device => device.id === cue.device));
    case "black":
      return blackRaster(project.wall);
    default:
      throw new Error("Unknown cue image mode.");
  }
}

export function planRows(sequence, project) {
  const header = ["Cue", "Start s", "End s", "Duration s", "Mode", "Projector", "Image width", "Image height"];
  const data = sequence.steps.map(cue => {
    const item = project.devices.find(device => device.id === cue.device);
    const screen = cue.mode === "native" ? item : project.wall;
    return [cue.label, cue.start / 1000, cue.end / 1000, cue.seconds, cue.mode, item?.name ?? "",
      screen.width, screen.height];
  });
  return [header, ...data];
}
