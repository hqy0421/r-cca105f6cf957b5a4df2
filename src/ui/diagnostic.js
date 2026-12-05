import { categoryColors, illuminate, trimCoverage } from "../render/coverage.js";
import { paint, wallPixels } from "../render/pixels.js";
import { action, closeControl, csvDownload, element, field, number, options, table } from "./elements.js";

const labels = {
  uncovered: "Outside every projector",
  blocked: "No active light",
  low: "Below range",
  balanced: "In range",
  high: "Above range",
};

const decimal = (value, digits = 2) => Number.isFinite(value) ? value.toFixed(digits) : "—";
const ratio = (value, total) => total ? decimal(100 * value / total, 1) + "%" : "—";

function heading(title, context) {
  const item = element("div");
  item.append(element("h2", title), element("p", context));
  return item;
}

function coverageRows(score, total) {
  return Object.entries(labels).map(([key, name]) => {
    const item = element("span", name, { class: "coverage-key" });
    const dot = element("i", undefined, { "aria-hidden": "true" });
    dot.style.background = "rgb(" + categoryColors[key].join(",") + ")";
    item.prepend(dot);
    return [item, score[key].toLocaleString(), ratio(score[key], total)];
  });
}

function footprintRows(report) {
  return report.projectors.map(item => [
    item.name, item.enabled ? "On" : "Off", item.inside.toLocaleString(),
    item.masked.toLocaleString(), item.eligible.toLocaleString(), item.shared.toLocaleString(),
    decimal(item.geometry.wallPerPixel.horizontal), decimal(item.geometry.wallPerPixel.vertical),
    decimal(Math.min(...item.geometry.angles), 1) + "°",
  ]);
}

function regionLabel(region) {
  return region.left + ", " + region.top + " · " + region.width + " × " + region.height;
}

export class Diagnostic {
  constructor(dialog, project, source) {
    this.dialog = dialog;
    this.project = structuredClone(project);
    this.source = source;
    this.report = null;
    this.focus = null;
    this.drag = null;
    this.art = null;
    const head = element("div", undefined, { class: "tool-title" });
    head.append(heading("Wall coverage check", "Sample the current alignment, blend and occlusions at the wall pixel centers."),
      closeControl(dialog));
    const controls = element("div", undefined, { class: "tool-controls" });
    this.low = number(.8, 0, 6, "0.05");
    this.high = number(1.2, 0, 6, "0.05");
    this.grid = number(64, 24, 256, 1);
    this.mode = options([["coverage", "Coverage map"], ["art", "Projected artwork"]], "Displayed view");
    this.mode.addEventListener("change", () => this.paint());
    const refresh = action("Recheck", () => this.inspect(), "primary");
    const exportButton = action("Export region CSV", () => this.export());
    controls.append(field("Low light", this.low), field("High light", this.high), field("Tile side px", this.grid),
      field("View", this.mode), refresh, exportButton);
    const body = element("div", undefined, { class: "diagnostic-body" });
    const viewport = element("div", undefined, { class: "diagnostic-viewport" });
    this.canvas = element("canvas", undefined, { "aria-label": "Coverage preview" });
    this.overlay = element("canvas", undefined, { "aria-label": "Select a wall region" });
    viewport.append(this.canvas, this.overlay);
    const section = element("div", undefined, { class: "diagnostic-panel" });
    this.caption = element("p", undefined, { class: "tool-caption", role: "status" });
    this.overview = element("div");
    section.append(this.caption, this.overview);
    body.append(viewport, section);
    this.list = element("div");
    this.devices = element("div");
    this.status = element("p", undefined, { role: "status", class: "tool-message" });
    dialog.replaceChildren(head, controls, this.status, body, this.devices, this.list);
    this.overlay.addEventListener("pointerdown", event => this.pick(event));
    this.overlay.addEventListener("pointermove", event => this.move(event));
    this.overlay.addEventListener("pointerup", event => this.finish(event));
    this.overlay.addEventListener("pointercancel", () => {
      this.drag = null;
      this.paintFocus();
    });
    this.inspect();
  }

  inspect() {
    try {
      const config = { lo: this.low.valueAsNumber, hi: this.high.valueAsNumber, tile: this.grid.valueAsNumber };
      this.report = illuminate(this.project, config);
      this.focus = null;
      this.paint();
      this.refreshTable();
      this.status.textContent = "Coverage computed for this alignment.";
    } catch (error) {
      this.status.textContent = error.message;
    }
  }

  refreshTable() {
    const data = this.report;
    this.devices.replaceChildren(heading("Projector footprints", "Counts on the wall grid. Blur and physical light measurements are outside this calculation."),
      table(["Device", "Power", "Footprint", "Masked", "Active", "Shared",
        "Wall px / native X", "Wall px / native Y", "Smallest angle"], footprintRows(data)));
    const summaries = [...data.cells].sort((one, two) =>
      (two.blocked + two.low + two.high) - (one.blocked + one.low + one.high));
    const counts = summaries.map(region => [
      action(regionLabel(region), () => this.select(region.left, region.top,
        region.left + region.width, region.top + region.height), "quiet"),
      region.uncovered, region.blocked, region.low, region.high, region.overlap, decimal(region.total / region.pixels),
    ]);
    this.list.replaceChildren(heading("Wall regions", "Choose a row to inspect that region on the preview."),
      table(["Region", "Outside", "Dark", "Low", "High", "Overlap", "Mean weight"], counts));
    this.showFocus();
  }

  showFocus() {
    const { score, wall } = this.report;
    const pixelCount = wall.width * wall.height;
    this.overview.replaceChildren(table(["Wall class", "Pixels", "Share"], coverageRows(score, pixelCount)));
    if (this.focus) {
      const local = trimCoverage(this.report, ...this.focus);
      this.caption.textContent = "Selected " + local.width + " × " + local.height + " px · " +
        local.dark.toLocaleString() + " dark · " + local.overlap.toLocaleString() + " overlap";
      this.overview.append(element("p", "Selected mean " + decimal(local.mean) + " · range " +
        decimal(local.min) + "–" + decimal(local.max)));
    } else {
      this.caption.textContent = pixelCount.toLocaleString() + " wall pixels · " + ratio(score.overlap, pixelCount) + " active overlap.";
    }
  }

  paint() {
    if (!this.report) return;
    const coverage = this.mode.value === "coverage";
    if (!coverage && this.art === null) this.art = wallPixels(this.project, this.source);
    paint(this.canvas, coverage ? this.report.map : this.art);
    if (this.overlay.width !== this.canvas.width) this.overlay.width = this.canvas.width;
    if (this.overlay.height !== this.canvas.height) this.overlay.height = this.canvas.height;
    this.paintFocus();
  }

  pick(event) {
    if (event.button !== 0 || !this.report) return;
    const point = this.coordinates(event);
    this.drag = { pointer: event.pointerId, origin: point, end: point };
    this.overlay.setPointerCapture(event.pointerId);
    this.paintFocus();
  }

  move(event) {
    if (this.drag?.pointer !== event.pointerId) return;
    this.drag.end = this.coordinates(event);
    this.paintFocus();
  }

  finish(event) {
    if (this.drag?.pointer !== event.pointerId) return;
    const [left, top] = this.drag.origin;
    const [right, bottom] = this.coordinates(event);
    this.drag = null;
    this.select(Math.min(left, right), Math.min(top, bottom),
      Math.max(left, right) + 1, Math.max(top, bottom) + 1);
  }

  coordinates(event) {
    const rect = this.overlay.getBoundingClientRect();
    const x = Math.floor((event.clientX - rect.left) * this.overlay.width / rect.width);
    const y = Math.floor((event.clientY - rect.top) * this.overlay.height / rect.height);
    return [Math.max(0, Math.min(this.overlay.width - 1, x)), Math.max(0, Math.min(this.overlay.height - 1, y))];
  }

  select(left, top, right, bottom) {
    this.focus = [left, top, right, bottom];
    this.showFocus();
    this.paintFocus();
  }

  paintFocus() {
    const context = this.overlay.getContext("2d");
    context.clearRect(0, 0, this.overlay.width, this.overlay.height);
    if (!this.focus && !this.drag) return;
    const [x, y, right, bottom] = this.drag ? [...this.drag.origin, ...this.drag.end] : this.focus;
    context.save();
    context.lineWidth = 2;
    context.setLineDash(this.drag ? [5, 3] : []);
    context.strokeStyle = "#f6f1ce";
    context.strokeRect(x, y, right - x, bottom - y);
    context.restore();
  }

  export() {
    if (!this.report) return;
    const header = ["Left", "Top", "Width", "Height", "Outside", "Dark", "Low", "In range", "High",
      "Overlap", "Min weight", "Max weight", "Mean weight"];
    const rows = this.report.cells.map(region => [
      region.left, region.top, region.width, region.height, region.uncovered, region.blocked, region.low,
      region.balanced, region.high, region.overlap, region.min, region.max, region.total / region.pixels,
    ]);
    csvDownload("projection-coverage.csv", [header, ...rows]);
  }
}
