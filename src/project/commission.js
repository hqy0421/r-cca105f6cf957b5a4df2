import { EDGE_NAMES, validate } from "./project.js";

const checks = Object.freeze({
  framing: "Target corners",
  focus: "Centre and edge focus",
  blackout: "Trim and obstructions",
  handoff: "Playback raster checked",
});

const outcomes = new Set(["Unchecked", "Pass", "Hold"]);

function ensure(predicate, text) {
  if (!predicate) throw new Error(text);
}

export function shortText(value, label, limit, optional = false) {
  ensure(typeof value === "string" && !/[\u0000-\u001f\u007f]/.test(value),
    label + " should be one line.");
  const cleaned = value.trim();
  ensure((optional || cleaned.length > 0) && cleaned.length <= limit,
    label + " should use " + (optional ? "at most " : "1 to ") + limit + " characters.");
  return cleaned;
}

export function projectDescriptor(project) {
  validate(project);
  return JSON.stringify({
    version: 1,
    wall: [project.wall.width, project.wall.height],
    devices: project.devices.map(device => ({
      identity: device.id, name: device.name, raster: [device.width, device.height],
      enabled: device.enabled, corners: device.quad.map(({ x, y }) => [x, y]),
      blend: EDGE_NAMES.map(name => device.fade[name]),
      masks: device.masks.map(mask => [mask.id, mask.points.map(({ x, y }) => [x, y])]),
    })),
  });
}

export async function projectId(project) {
  const raw = new TextEncoder().encode(projectDescriptor(project));
  const hash = await crypto.subtle.digest("SHA-256", raw);
  return [...new Uint8Array(hash)].map(value => value.toString(16).padStart(2, "0")).join("");
}

export function newCommission(identity, project, operator, room) {
  ensure(/^[0-9a-f]{64}$/.test(identity), "Invalid calibration identity.");
  const summary = {
    version: 1,
    identity,
    wall: [project.wall.width, project.wall.height],
    inspector: shortText(operator, "Inspector", 50),
    venue: shortText(room, "Venue", 78),
    started: new Date().toISOString(),
    completed: null,
    devices: project.devices.filter(device => device.enabled).map(device => ({
      id: device.id, name: device.name, width: device.width, height: device.height, observations: {},
    })),
  };
  ensure(summary.devices.length, "Switch on at least one projector before inspecting.");
  return summary;
}

export function criteria() {
  return Object.entries(checks);
}

function observed(check, input) {
  ensure(Object.hasOwn(checks, check), "Invalid equipment check.");
  ensure(input && outcomes.has(input.outcome), "Choose the check result.");
  const comment = shortText(input.comment ?? "", "Note", 190, input.outcome !== "Hold");
  const date = new Date(input.time);
  ensure(typeof input.time === "string" && Number.isFinite(date.getTime()), "Invalid inspection time.");
  return { outcome: input.outcome, comment, time: input.time };
}

export function setCheck(record, id, name, outcome, comment) {
  ensure(!record.completed, "Completed commissioning reports cannot be edited.");
  ensure(record.devices.some(device => device.id === id), "Select an enabled projector.");
  const entry = observed(name, { outcome, comment, time: new Date().toISOString() });
  const devices = record.devices.map(device => device.id === id ?
    { ...device, observations: { ...device.observations, [name]: entry } } : device);
  return { ...record, devices };
}

export function equipmentReport(record) {
  return record.devices.map(device => {
    const results = criteria().map(([key, title]) => ({ key, title, ...device.observations[key],
      outcome: device.observations[key]?.outcome ?? "Unchecked" }));
    const ready = results.every(entry => entry.outcome === "Pass");
    const hold = results.some(entry => entry.outcome === "Hold");
    return { ...device, results, status: ready ? "Ready" : hold ? "Hold" : "Pending" };
  });
}

export function complete(record) {
  ensure(!record.completed, "The commissioning report is completed.");
  ensure(equipmentReport(record).every(device => device.status === "Ready"),
    "Resolve holds and check every enabled projector before signing off.");
  return { ...record, completed: new Date().toISOString() };
}

export function readCommission(raw, identity, project) {
  ensure(raw?.version === 1 && raw.identity === identity, "Report belongs to a different calibration.");
  const checked = newCommission(identity, project, raw.inspector, raw.venue);
  for (const field of ["started", "completed"]) {
    const value = raw[field];
    if (field === "completed" && value === null) continue;
    ensure(typeof value === "string" && Number.isFinite(new Date(value).getTime()), "Invalid commissioning date.");
    checked[field] = value;
  }
  ensure(Array.isArray(raw.devices) && raw.devices.length === checked.devices.length, "Unexpected projector roster.");
  for (const device of checked.devices) {
    const match = raw.devices.filter(item => item.id === device.id);
    ensure(match.length === 1, "The device roster does not match the calibration.");
    ensure(match[0].observations && typeof match[0].observations === "object", "Invalid device inspection.");
    for (const [key, input] of Object.entries(match[0].observations)) {
      device.observations[key] = observed(key, input);
    }
  }
  ensure(!checked.completed || equipmentReport(checked).every(device => device.status === "Ready"),
    "A signed report contains open checks.");
  return checked;
}
