import assert from "node:assert/strict";
import { test } from "node:test";
import { contains, homography, inverse, isPolygon, map } from "../src/geometry/plane.js";
import { createEditor, makeMask, pointList } from "../src/edit/session.js";
import { demoProject, readCalibration, validate, writeCalibration } from "../src/project/project.js";
import { devicePixels, wallPixels } from "../src/render/pixels.js";

const points = (pairs) => pairs.map(([x, y]) => ({ x, y }));
const rectangle = points([[0, 0], [4, 0], [4, 2], [0, 2]]);
const source = { width: 2, height: 1, data: new Uint8ClampedArray([120, 80, 40, 255, 50, 100, 200, 128]) };

function fixture() {
  return validate({
    version: 1,
    wall: { width: 4, height: 2 },
    devices: [{
      id: "a", name: "A", width: 4, height: 2, enabled: true, quad: structuredClone(rectangle),
      fade: { left: 0.5, right: 0, top: 0, bottom: 0 }, masks: [],
    }, {
      id: "b", name: "B", width: 2, height: 2, enabled: true, quad: points([[2, 0], [4, 0], [4, 2], [2, 2]]),
      fade: { left: 0, right: 0.5, top: 0, bottom: 0 },
      masks: [{ id: "stand", points: points([[2, 0], [3, 0], [3, 1], [2, 1]]) }],
    }],
  });
}

const pixel = ({ width, data }, x, y) => Array.from(data.subarray((y * width + x) * 4, (y * width + x + 1) * 4));
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + " differs from " + b);

test("projective map pins all corners and round-trips an interior point", () => {
  const quad = demoProject().devices[0].quad;
  const forward = homography(quad);
  const back = inverse(forward);
  const unit = [[0, 0], [1, 0], [1, 1], [0, 1]];
  unit.forEach(([u, v], index) => {
    const image = map(forward, u, v);
    close(image.x, quad[index].x);
    close(image.y, quad[index].y);
  });
  const point = map(forward, 0.67, 0.18);
  const actual = map(back, point.x, point.y);
  close(actual.x, 0.67);
  close(actual.y, 0.18);
});

test("concavity, boundary and self intersection have distinct meanings", () => {
  const concave = points([[0, 0], [4, 0], [4, 4], [2, 2], [0, 4]]);
  assert.equal(isPolygon(concave), true);
  assert.equal(contains(concave, 2, 2), true);
  assert.equal(contains(concave, 2, 3), false);
  assert.equal(isPolygon(points([[0, 0], [4, 0], [2, 0], [2, 2], [0, 4]])), false);
  assert.equal(isPolygon(points([[0, 0], [4, 4], [4, 0], [0, 4]])), false);
});

test("calibration read and write preserve device ids, polygons and fade values", () => {
  const before = demoProject();
  assert.deepEqual(readCalibration(writeCalibration(before)), before);
  const duplicate = structuredClone(before);
  duplicate.devices[1].id = duplicate.devices[0].id;
  assert.throws(() => readCalibration(JSON.stringify(duplicate)), /identity/);
});

test("a multi-move drag is one undo and an invalid final proposal rolls back everything", () => {
  const editor = createEditor(demoProject());
  const original = structuredClone(editor.project);
  const move = (x) => (project) => { pointList(project, "west", null)[0].x = x; };
  editor.begin();
  assert.equal(editor.propose(move(30)), null);
  assert.equal(editor.propose(move(48)), null);
  editor.commit();
  editor.undo();
  assert.deepEqual(editor.project, original);
  editor.redo();
  assert.equal(pointList(editor.project, "west", null)[0].x, 48);
  editor.begin();
  editor.propose(move(62));
  assert.ok(editor.propose(move(730)));
  assert.throws(() => editor.commit(), /quadrilateral/);
  assert.equal(pointList(editor.project, "west", null)[0].x, 48);
  editor.undo();
  assert.deepEqual(editor.project, original);
});

test("a new occlusion is persistent and undoable", () => {
  const editor = createEditor(demoProject());
  editor.change((project) => makeMask(project, "east"));
  const masks = readCalibration(writeCalibration(editor.project)).devices[1].masks;
  assert.equal(masks.length, 1);
  assert.equal(masks[0].points.length, 4);
  editor.undo();
  assert.equal(editor.project.devices[1].masks.length, 0);
});

test("preview adds only active, uncovered contributions and respects source alpha", () => {
  const project = fixture();
  const combined = wallPixels(project, source);
  assert.deepEqual(pixel(combined, 0, 0), [30, 20, 10, 255]);
  assert.deepEqual(pixel(combined, 2, 0), [25, 50, 100, 255]);
  assert.deepEqual(pixel(combined, 2, 1), [50, 100, 201, 255]);
  assert.deepEqual(pixel(wallPixels(project, source, "b"), 1, 0), [0, 0, 0, 255]);
  project.devices[0].enabled = false;
  assert.deepEqual(pixel(wallPixels(project, source), 2, 0), [0, 0, 0, 255]);
});

test("device raster evaluates native pixel centers and emits opaque black under its own mask", () => {
  const project = fixture();
  const raster = devicePixels(project, source, project.devices[1]);
  assert.deepEqual([raster.width, raster.height], [2, 2]);
  assert.deepEqual(pixel(raster, 0, 0), [0, 0, 0, 255]);
  assert.deepEqual(pixel(raster, 0, 1), [25, 50, 100, 255]);
  assert.deepEqual(pixel(raster, 1, 0), [13, 25, 50, 255]);
});
