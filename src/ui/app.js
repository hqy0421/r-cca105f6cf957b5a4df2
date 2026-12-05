import { createEditor, makeMask, pointList } from "../edit/session.js";
import { takeOver } from "../edit/takeover.js";
import { demoImage, openImage } from "../media/images.js";
import { exportDevice, saveCalibration } from "../output/download.js";
import { demoProject, EDGE_NAMES, readCalibration } from "../project/project.js";
import { devicePixels, paint, wallPixels } from "../render/pixels.js";
import { Diagnostic } from "./diagnostic.js";
import { PatternLab } from "./patterns.js";
import { RevisionDesk } from "./revisions.js";
import { CommissionDesk } from "./commission.js";
import { TargetDesk } from "./targets.js";
import { SequenceDesk } from "./sequence.js";

const byId = (id) => document.getElementById(id);
const wall = byId("wall");
const guides = byId("guides");
const context = guides.getContext("2d");
const tones = ["#c5b5ff", "#6de5c1", "#f3ad8c", "#f0db85", "#9bc8ff", "#f8abd2"];
const sampleName = "Orbits · exhibition sample";

const editor = createEditor(demoProject());
let source = demoImage();
let sourceName = sampleName;
let sourceRequest = 0;
let calibrationRequest = 0;
let deviceId = editor.project.devices[0].id;
let maskId = null;
let pointIndex = 0;
let pointer = null;
let renderFrame = 0;

function selected(project = editor.project) {
  return project.devices.find((device) => device.id === deviceId);
}

function notify(message = "", error = false) {
  const element = byId("message");
  element.textContent = message;
  element.dataset.error = error;
}

function drawShape(points, color, fill, handles, active) {
  context.beginPath();
  points.forEach(({ x, y }, index) => index ? context.lineTo(x, y) : context.moveTo(x, y));
  context.closePath();
  if (fill) {
    context.fillStyle = fill;
    context.fill();
  }
  context.strokeStyle = color;
  context.lineWidth = handles ? 1.7 : 1.05;
  context.stroke();
  if (!handles) return;
  points.forEach(({ x, y }, index) => {
    context.beginPath();
    context.arc(x, y, index === active ? 5.4 : 3.6, 0, 2 * Math.PI);
    context.fillStyle = color;
    context.fill();
    context.strokeStyle = "#111118";
    context.lineWidth = 1.4;
    context.stroke();
  });
}

function paintGuides() {
  const { width, height } = editor.project.wall;
  if (guides.width !== width) guides.width = width;
  if (guides.height !== height) guides.height = height;
  context.clearRect(0, 0, width, height);
  if (!byId("show-guides").checked) return;
  editor.project.devices.forEach((device, index) => {
    const active = deviceId === device.id;
    const tone = tones[index];
    if (!active && byId("view").value === "solo") return;
    context.setLineDash(device.enabled ? [] : [4, 3]);
    drawShape(device.quad, tone, null, active && !maskId, pointIndex);
    for (const mask of device.masks) {
      drawShape(mask.points, "#ffaeae", "#ba667b51", active && maskId === mask.id, pointIndex);
    }
    context.setLineDash([]);
  });
}

function schedulePaint() {
  if (renderFrame) return;
  renderFrame = requestAnimationFrame(() => {
    renderFrame = 0;
    const project = editor.project;
    const device = selected();
    paint(wall, wallPixels(project, source, byId("view").value === "solo" ? deviceId : null));
    paint(byId("device"), devicePixels(project, source, device));
    paintGuides();
  });
}

function options(element, entries, value) {
  element.replaceChildren(...entries.map(([key, name]) => new Option(name, key)));
  element.value = value;
}

function refresh() {
  const project = editor.project;
  if (!selected()) deviceId = project.devices[0].id;
  const device = selected();
  if (!device.masks.some((mask) => mask.id === maskId)) maskId = null;
  const geometry = pointList(project, deviceId, maskId);
  if (pointIndex >= geometry.length) pointIndex = 0;
  byId("projectors").replaceChildren(...project.devices.map((item, index) => {
    const button = document.createElement("button");
    const dot = document.createElement("span");
    dot.className = "dot";
    dot.style.background = tones[index];
    button.setAttribute("aria-pressed", item.id === deviceId);
    button.append(dot, item.name + (item.enabled ? "" : " (disabled)"));
    button.addEventListener("click", () => {
      abortDrag();
      deviceId = item.id;
      maskId = null;
      pointIndex = 0;
      refresh();
      byId("projectors").children[index].focus();
    });
    return button;
  }));
  byId("wall-size").textContent = project.wall.width + " × " + project.wall.height + " px";
  byId("device-size").textContent = device.width + " × " + device.height + " px";
  byId("source-name").textContent = sourceName;
  byId("source-size").textContent = source.width + " × " + source.height + " px";
  byId("device-name").value = device.name;
  byId("device-width").value = device.width;
  byId("device-height").value = device.height;
  byId("device-enabled").checked = device.enabled;
  for (const edge of EDGE_NAMES) byId(edge).value = +((device.fade[edge] * 100).toFixed(8));
  options(byId("shape"), [["", "Projector corners"], ...device.masks.map((mask) => [mask.id, mask.id])], maskId ?? "");
  options(byId("point"), geometry.map((_, index) => [String(index), maskId ? "Vertex " + (index + 1) :
    ["Top left", "Top right", "Bottom right", "Bottom left"][index]]), String(pointIndex));
  byId("point-x").max = project.wall.width;
  byId("point-y").max = project.wall.height;
  byId("point-x").value = +geometry[pointIndex].x.toFixed(3);
  byId("point-y").value = +geometry[pointIndex].y.toFixed(3);
  byId("undo").disabled = !editor.canUndo;
  byId("redo").disabled = !editor.canRedo;
  byId("add-device").disabled = project.devices.length >= 6;
  byId("remove-device").disabled = project.devices.length <= 1;
  const spareSelect = byId("takeover-spare");
  const others = project.devices.filter((item) => item.id !== deviceId);
  options(spareSelect, others.map((item) => [item.id, item.name]),
    others.some((item) => item.id === spareSelect.value) ? spareSelect.value : others[0]?.id ?? "");
  const chosenSpare = others.find((item) => item.id === spareSelect.value);
  const wouldOverflow = Boolean(chosenSpare)
    && device.masks.length + chosenSpare.masks.length > 16;
  byId("takeover").disabled = others.length === 0 || wouldOverflow;
  spareSelect.disabled = others.length === 0;
  byId("add-mask").disabled = device.masks.length >= 16;
  byId("remove-mask").disabled = !maskId;
  schedulePaint();
}

function change(update) {
  abortDrag();
  try {
    editor.change(update);
    notify();
    refresh();
    return true;
  } catch (error) {
    notify(error.message, true);
    refresh();
    return false;
  }
}

function pointerPoint(event) {
  const bounds = guides.getBoundingClientRect();
  return {
    x: (event.clientX - bounds.left) * guides.width / bounds.width,
    y: (event.clientY - bounds.top) * guides.height / bounds.height,
  };
}

function abortDrag(repaint = true) {
  if (!pointer) return;
  const { id } = pointer;
  pointer = null;
  editor.cancel();
  if (guides.hasPointerCapture(id)) guides.releasePointerCapture(id);
  if (repaint) refresh();
}

guides.addEventListener("pointerdown", (event) => {
  if (pointer || event.button !== 0 || !byId("show-guides").checked) return;
  const start = pointerPoint(event);
  const points = pointList(editor.project, deviceId, maskId);
  const rect = guides.getBoundingClientRect();
  const distances = points.map(({ x, y }) => Math.hypot((start.x - x) * rect.width / guides.width,
    (start.y - y) * rect.height / guides.height));
  const nearest = Math.min(...distances);
  if (nearest > 14) return;
  pointIndex = distances.indexOf(nearest);
  editor.begin();
  pointer = { id: event.pointerId, start, origin: points[pointIndex], moved: false };
  guides.setPointerCapture(event.pointerId);
  notify();
  refresh();
});

function proposePointer(event) {
  const p = pointerPoint(event);
  const { origin, start } = pointer;
  const dx = p.x - start.x;
  const dy = p.y - start.y;
  if (!pointer.moved && dx === 0 && dy === 0) return;
  pointer.moved = true;
  const error = editor.propose((project) => {
    pointList(project, deviceId, maskId)[pointIndex] = { x: origin.x + dx, y: origin.y + dy };
  });
  notify(error?.message, Boolean(error));
  schedulePaint();
}

guides.addEventListener("pointermove", (event) => {
  if (pointer?.id === event.pointerId) proposePointer(event);
});
guides.addEventListener("pointerup", (event) => {
  if (pointer?.id !== event.pointerId) return;
  proposePointer(event);
  pointer = null;
  try {
    editor.commit();
  } catch (error) {
    notify(error.message, true);
  }
  refresh();
});
for (const name of ["pointercancel", "lostpointercapture"]) {
  guides.addEventListener(name, (event) => {
    if (pointer?.id === event.pointerId) abortDrag();
  });
}
window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && pointer) {
    abortDrag();
    notify("Move canceled.");
  }
});

for (const [id, key] of [["device-name", "name"], ["device-width", "width"], ["device-height", "height"],
  ["device-enabled", "enabled"]]) {
  byId(id).addEventListener("change", (event) => {
    const { value, valueAsNumber, checked } = event.target;
    change((project) => {
      selected(project)[key] = key === "name" ? value.trim() : key === "enabled" ? checked : valueAsNumber;
    });
  });
}
for (const edge of EDGE_NAMES) {
  byId(edge).addEventListener("change", (event) => {
    const percent = event.target.valueAsNumber;
    change((project) => { selected(project).fade[edge] = percent / 100; });
  });
}
for (const axis of ["x", "y"]) {
  byId("point-" + axis).addEventListener("change", (event) => {
    const value = event.target.valueAsNumber;
    change((project) => { pointList(project, deviceId, maskId)[pointIndex][axis] = value; });
  });
}
byId("shape").addEventListener("change", (event) => {
  const value = event.target.value;
  abortDrag();
  maskId = value || null;
  pointIndex = 0;
  refresh();
});
byId("point").addEventListener("change", (event) => {
  const index = Number(event.target.value);
  abortDrag();
  pointIndex = index;
  refresh();
});
byId("add-mask").addEventListener("click", () => {
  let newId;
  if (change((project) => { newId = makeMask(project, deviceId); })) {
    maskId = newId;
    pointIndex = 0;
    refresh();
  }
});
byId("remove-mask").addEventListener("click", () => {
  change((project) => {
    const device = selected(project);
    device.masks = device.masks.filter((mask) => mask.id !== maskId);
  });
});
byId("add-device").addEventListener("click", () => {
  const id = "projector-" + crypto.randomUUID().slice(0, 12);
  if (change((project) => {
    const { width, height } = project.wall;
    project.devices.push({
      id, name: "Projector " + (project.devices.length + 1), width: 480, height: 270, enabled: true,
      quad: [[0.22, 0.22], [0.78, 0.22], [0.78, 0.78], [0.22, 0.78]].map(([x, y]) =>
        ({ x: x * width, y: y * height })),
      fade: { left: 0, right: 0, top: 0, bottom: 0 }, masks: [],
    });
  })) {
    deviceId = id;
    maskId = null;
    pointIndex = 0;
    refresh();
  }
});
byId("remove-device").addEventListener("click", () => {
  change((project) => { project.devices = project.devices.filter((device) => device.id !== deviceId); });
});
byId("takeover").addEventListener("click", () => {
  const spareId = byId("takeover-spare").value;
  if (change((project) => takeOver(project, deviceId, spareId))) {
    deviceId = spareId;
    maskId = null;
    pointIndex = 0;
    refresh();
  }
});
byId("takeover-spare").addEventListener("change", () => refresh());
for (const action of ["undo", "redo"]) {
  byId(action).addEventListener("click", () => { editor[action](); notify(); refresh(); });
}
byId("show-guides").addEventListener("change", () => { abortDrag(); paintGuides(); });
byId("view").addEventListener("change", schedulePaint);

byId("demo-image").addEventListener("click", () => {
  sourceRequest++;
  source = demoImage();
  sourceName = sampleName;
  notify();
  refresh();
});
byId("image").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  const request = ++sourceRequest;
  try {
    const result = await openImage(file);
    if (request !== sourceRequest) return;
    source = result;
    sourceName = file.name;
    notify();
    refresh();
  } catch (error) {
    if (request === sourceRequest) notify(error.message, true);
  }
});

byId("open").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  const request = ++calibrationRequest;
  try {
    if (file.size > 512 * 1024) throw new Error("Calibration file exceeds 512 KiB.");
    const next = readCalibration(await file.text());
    if (request !== calibrationRequest) return;
    abortDrag();
    editor.replace(next);
    deviceId = editor.project.devices[0].id;
    maskId = null;
    pointIndex = 0;
    notify("Calibration opened.");
    refresh();
  } catch (error) {
    if (request === calibrationRequest) notify(error.message, true);
  }
});
byId("save").addEventListener("click", () => {
  abortDrag();
  saveCalibration(editor.project);
  notify("Calibration downloaded.");
});
byId("export").addEventListener("click", async () => {
  abortDrag();
  const device = selected();
  const button = byId("export");
  button.disabled = true;
  try {
    await exportDevice(editor.project, source, device);
    notify(device.name + " PNG downloaded.");
  } catch (error) {
    notify(error.message, true);
  } finally {
    button.disabled = false;
  }
});

const toolbox = byId("production-tool");
byId("coverage-check").addEventListener("click", () => {
  abortDrag();
  new Diagnostic(toolbox, editor.project, source);
  toolbox.showModal();
});
byId("compare-calibration").addEventListener("click", () => {
  abortDrag();
  new RevisionDesk(toolbox, editor.project, source);
  toolbox.showModal();
});
byId("test-pattern").addEventListener("click", () => {
  abortDrag();
  new PatternLab(toolbox, editor.project, (data, name) => {
    sourceRequest++;
    source = data;
    sourceName = name;
    refresh();
    notify("Using generated test pattern.");
  });
  toolbox.showModal();
});
byId("installation-check").addEventListener("click", () => {
  abortDrag();
  new CommissionDesk(toolbox, editor.project);
  toolbox.showModal();
});
byId("wall-targets").addEventListener("click", () => {
  abortDrag();
  new TargetDesk(toolbox, editor.project);
  toolbox.showModal();
});
byId("rehearsal").addEventListener("click", () => {
  abortDrag();
  new SequenceDesk(toolbox, editor.project, source);
  toolbox.showModal();
});

refresh();
