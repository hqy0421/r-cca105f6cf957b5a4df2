import assert from "node:assert/strict";
import test from "node:test";

import { readDraft, writeDraft } from "../src/edit/commission.js";
import { locationMarks, markerSummary } from "../src/geometry/targets.js";
import { renderPattern } from "../src/media/patterns.js";
import { cueAt, defaultSequence, normalizeSequence, RehearsalClock } from "../src/media/sequence.js";
import { cueImage, planRows } from "../src/output/sequence.js";
import { complete, criteria, equipmentReport, newCommission, projectId, setCheck } from "../src/project/commission.js";
import { compareCalibrations } from "../src/project/compare.js";
import { demoProject } from "../src/project/project.js";
import { illuminate, trimCoverage } from "../src/render/coverage.js";
import { overlayRevisions } from "../src/render/revision.js";

function miniature() {
  const base = demoProject();
  base.wall = { width: 72, height: 48 };
  for (const [index, device] of base.devices.entries()) {
    device.width = 48;
    device.height = 32;
    device.quad = (index === 0 ? [[0, 0], [44, 0], [44, 48], [0, 48]] :
      [[29, 0], [72, 0], [72, 48], [29, 48]]).map(([x, y]) => ({ x, y }));
    device.masks = [];
  }
  return base;
}

function pattern() {
  return renderPattern({ type: "flat", width: 72, height: 48, spacing: 12,
    strength: 1, sections: 4, ink: "#b03044" });
}

test("the coverage table, region and raster all use the active projection geometry", () => {
  const project = miniature();
  const report = illuminate(project);
  assert.equal(report.wall.width, 72);
  assert.equal(report.score.uncovered, 0);
  assert.equal(report.score.overlap, 15 * 48);
  assert.equal(report.score.balanced + report.score.low + report.score.high, 72 * 48);
  assert.deepEqual(report.projectors.map(device => device.eligible), [44 * 48, 43 * 48]);
  const region = trimCoverage(report, 29, 0, 44, 48);
  assert.equal(region.overlap, 15 * 48);
  assert.equal(region.dark, 0);
  const after = structuredClone(project);
  after.devices[0].enabled = false;
  const changes = overlayRevisions(project, after, pattern());
  assert.equal(changes.counters.nowDark, 29 * 48);
  assert.equal(changes.current.data[0], 0);
  assert.equal(compareCalibrations(project, after).notes[0].changes[0].label, "Power");
});

test("marks preserve physical coordinates and give separate off and visible statuses", () => {
  const project = miniature();
  project.devices[1].enabled = false;
  const config = { width: 3.6, height: 2.4, unit: "m", columns: 3, rows: 2, inset: 0 };
  const locations = locationMarks(project, config);
  assert.equal(locations.length, 6);
  assert.equal(locations[1].across, 1.8);
  assert.equal(locations[1].devices[1].state, "Off");
  assert.equal(locations[2].visible, 0);
  assert.deepEqual(markerSummary(locations), { unlit: 2, single: 4, shared: 0 });
});

test("native playback cues use their own raster and precise timeline boundaries", () => {
  const project = miniature();
  const plan = normalizeSequence(defaultSequence(project), project);
  assert.equal(cueAt(plan, 5999).cue.mode, "wall");
  assert.equal(cueAt(plan, 6000).cue.device, "west");
  assert.equal(cueAt(plan, plan.duration).done, true);
  const clock = new RehearsalClock(plan);
  clock.play(1000);
  assert.equal(clock.pause(7300).elapsed, 6300);
  assert.equal(clock.at(9000).cue.device, "west");
  const native = cueImage(project, pattern(), plan.steps[1]);
  assert.equal(native.width, 48);
  assert.equal(native.height, 32);
  const blackout = cueImage(project, pattern(), plan.steps.at(-1));
  assert.equal(blackout.width, 72);
  assert.deepEqual(Array.from(blackout.data.slice(0, 4)), [0, 0, 0, 255]);
  assert.equal(planRows(plan, project)[1][2], 6);
});

test("a signed commissioning report belongs to the inspected calibration", async () => {
  const project = miniature();
  const identity = await projectId(project);
  let report = newCommission(identity, project, "Mira", "Gallery B");
  assert.throws(() => complete(report), /Resolve holds/);
  report = setCheck(report, "west", "framing", "Hold", "West upper corner");
  assert.equal(equipmentReport(report)[0].status, "Hold");
  assert.throws(() => setCheck(report, "east", "focus", "Hold", ""), /1 to/);
  for (const device of project.devices) {
    for (const [key] of criteria()) report = setCheck(report, device.id, key, "Pass", "");
  }
  report = complete(report);
  const store = new Map();
  const memory = { setItem: (key, value) => store.set(key, value), getItem: key => store.get(key) ?? null };
  writeDraft(memory, report, project);
  assert.equal(readDraft(memory, identity, project).record.completed, report.completed);
  const changed = structuredClone(project);
  changed.devices[0].width++;
  assert.equal(readDraft(memory, await projectId(changed), changed), null);
});
