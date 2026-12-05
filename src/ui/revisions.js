import { compareCalibrations } from "../project/compare.js";
import { readCalibration } from "../project/project.js";
import { paint } from "../render/pixels.js";
import { overlayRevisions, revisionColors } from "../render/revision.js";
import { action, closeControl, csvDownload, element, field, number, options, table } from "./elements.js";

const numeric = (value, places = 2) => typeof value === "number" ? value.toFixed(places) : "—";
const state = { nowDark: "Newly dark", nowLit: "Newly covered", changed: "RGB changed", same: "Same within threshold" };
const display = value => typeof value === "boolean" ? value ? "On" : "Off" : String(value);

export class RevisionDesk {
  constructor(dialog, current, art) {
    this.dialog = dialog;
    this.current = structuredClone(current);
    this.art = art;
    this.previous = null;
    this.metrics = null;
    this.raster = null;
    this.source = "";
    this.reading = 0;
    const header = element("div", undefined, { class: "tool-title" });
    const headline = element("div");
    headline.append(element("h2", "Compare a previous calibration"),
      element("p", "Check what moves on the wall and which projector settings changed."));
    header.append(headline, closeControl(dialog));
    const controls = element("div", undefined, { class: "tool-controls" });
    this.open = element("input", undefined, { type: "file", accept: ".json,application/json" });
    this.threshold = number(8, 0, 254, 1);
    controls.append(field("Earlier file", this.open), field("RGB threshold", this.threshold),
      action("Compare", () => this.compare(), "primary"), action("Export CSV", () => this.export()));
    this.status = element("p", "Open an earlier ExhibitBeam file.", { class: "tool-message", role: "status" });
    this.preview = element("canvas", undefined, { role: "img", "aria-label": "Projection calibration differences" });
    const viewport = element("div", undefined, { class: "pattern-view" });
    viewport.append(this.preview);
    this.previewSection = element("div", undefined, { class: "revision-preview" });
    this.summary = element("div", undefined, { class: "coverage-counts" });
    this.mode = options([["difference", "Change map"], ["before", "Earlier artwork"], ["current", "Current artwork"]], "Image");
    this.mode.addEventListener("change", () => this.paint());
    this.previewSection.append(field("View", this.mode), viewport, this.summary);
    this.previewSection.hidden = true;
    this.details = element("div");
    dialog.replaceChildren(header, controls, this.status, this.previewSection, this.details);
    this.open.addEventListener("change", () => this.read());
  }

  async read() {
    const request = ++this.reading;
    const file = this.open.files[0];
    this.open.value = "";
    if (!file) return;
    if (file.size > 512_000) {
      this.status.textContent = "Calibration exceeds 512 KB.";
      return;
    }
    try {
      const saved = readCalibration(await file.text());
      if (request !== this.reading) return;
      this.source = file.name;
      this.previous = saved;
      this.compare();
    } catch (error) {
      if (request === this.reading) this.status.textContent = error.message;
    }
  }

  compare() {
    if (!this.previous) return;
    try {
      const report = compareCalibrations(this.previous, this.current);
      this.raster = report.resizing ? null :
        overlayRevisions(this.previous, this.current, this.art, this.threshold.valueAsNumber);
      this.metrics = report;
      this.show();
    } catch (error) {
      this.status.textContent = error.message;
    }
  }

  paint() {
    if (this.raster) paint(this.preview, this.raster[this.mode.value]);
  }

  show() {
    const report = this.metrics;
    this.previewSection.hidden = !this.raster;
    this.status.textContent = this.source + (report.resizing ?
      " · wall dimensions differ. Showing device settings only." : " · compared on the current wall coordinates.");
    if (this.raster) {
      const counters = this.raster.counters;
      const names = Object.entries(state).map(([key, title]) => {
        const item = element("span", title + " " + counters[key].toLocaleString(), { class: "coverage-key" });
        const dot = element("i", undefined, { "aria-hidden": "true" });
        dot.style.backgroundColor = "rgb(" + revisionColors[key].join(",") + ")";
        item.prepend(dot);
        return item;
      });
      this.summary.replaceChildren(...names);
      this.paint();
    }
    const cells = report.notes.map(item => [item.label, item.status,
      numeric(item.numbers?.centerMovement), numeric(item.numbers?.largestCornerMovement), numeric(item.numbers?.faceChange)]);
    const tweaks = report.notes.flatMap(item => [
      ...item.changes.map(detail => [item.label, detail.label, display(detail.before), display(detail.after)]),
      ...item.masks.map(mask => [item.label, "Occlusion " + mask.id + " (" + mask.change + ")",
        mask.previousPoints + " vertices", mask.currentPoints + " vertices"]),
    ]);
    this.details.replaceChildren(element("h3", "Devices"),
      table(["Device", "State", "Centre movement px", "Largest corner move px", "Footprint area change"], cells),
      element("h3", "Setup and occlusions"), tweaks.length ?
        table(["Device", "Setting", "Earlier", "Current"], tweaks) : element("p", "No setup or occlusion change."));
  }

  export() {
    if (!this.metrics) return;
    const values = this.metrics.notes.map(item => [item.id, item.label, item.status,
      item.numbers?.centerMovement, item.numbers?.largestCornerMovement, item.numbers?.faceChange,
      item.changes.map(change => change.label).join(", "), item.masks.map(mask => mask.id + " " + mask.change).join(", ")]);
    csvDownload("calibration-comparison.csv", [["ID", "Label", "State", "Centre movement", "Largest corner move",
      "Footprint area change", "Changed settings", "Changed occlusions"], ...values]);
  }
}
