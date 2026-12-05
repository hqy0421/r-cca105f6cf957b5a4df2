import { writeCalibration } from "../project/project.js";
import { devicePixels, paint } from "../render/pixels.js";

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function saveCalibration(project) {
  download(new Blob([writeCalibration(project)], { type: "application/json" }), "exhibitbeam-calibration.json");
}

export async function exportDevice(project, source, device) {
  const canvas = document.createElement("canvas");
  paint(canvas, devicePixels(project, source, device));
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((result) => {
      if (result) resolve(result);
      else reject(new Error("The browser could not encode the device PNG."));
    }, "image/png");
  });
  download(blob, device.id + "-corrected.png");
}
