export function demoImage() {
  const canvas = document.createElement("canvas");
  canvas.width = 720;
  canvas.height = 416;
  const ctx = canvas.getContext("2d");
  const wash = ctx.createLinearGradient(0, 0, 720, 416);
  wash.addColorStop(0, "#151537");
  wash.addColorStop(0.55, "#302a57");
  wash.addColorStop(1, "#50344c");
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, 720, 416);
  ctx.strokeStyle = "#bbb2dc28";
  for (let x = 0; x < 720; x += 24) {
    ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, 416); ctx.stroke();
  }
  for (let y = 0; y < 416; y += 24) {
    ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(720, y + 0.5); ctx.stroke();
  }
  ctx.save();
  ctx.translate(375, 197);
  ctx.rotate(-0.49);
  for (let i = 0; i < 9; i++) {
    ctx.beginPath();
    ctx.strokeStyle = i % 3 === 0 ? "#fef0d7" : i % 3 === 1 ? "#ac9efa" : "#eaa8a7";
    ctx.lineWidth = i % 3 === 0 ? 2 : 1.1;
    ctx.ellipse(0, 0, 118 + 13 * i, 24 + 8 * i, 0, 0, 2 * Math.PI);
    ctx.stroke();
  }
  ctx.beginPath(); ctx.arc(0, 0, 12, 0, 2 * Math.PI);
  ctx.fillStyle = "#ffe4bc"; ctx.fill();
  ctx.restore();
  ctx.fillStyle = "#f2edff";
  ctx.font = "700 25px system-ui, sans-serif";
  ctx.fillText("ORBITS", 78, 106);
  ctx.font = "11px monospace";
  ctx.fillText("AN EXHIBITION IN MOTION", 79, 127);
  ctx.fillStyle = "#e4d9f3";
  ctx.fillRect(79, 328, 90, 1);
  ctx.fillText("PLANETARY GALLERY", 79, 351);
  return ctx.getImageData(0, 0, 720, 416);
}

export async function openImage(file) {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
    throw new Error("Choose a PNG, JPEG or WebP image.");
  }
  const image = await createImageBitmap(file);
  try {
    if (image.width > 4096 || image.height > 4096) throw new Error("Image exceeds 4096 pixels per side.");
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(image, 0, 0);
    return ctx.getImageData(0, 0, image.width, image.height);
  } finally {
    image.close();
  }
}
