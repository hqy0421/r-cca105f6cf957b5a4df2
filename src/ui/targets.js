import { locationMarks, markerSummary } from "../geometry/targets.js";
import { markerCsv, targetDrawing } from "../output/targets.js";
import { action, closeControl, csvDownload, downloadBlob, element, field, number, options, table } from "./elements.js";

const fmt = coordinate => coordinate.toFixed(2);

export class TargetDesk {
  constructor(dialog, project) {
    this.dialog = dialog;
    this.project = structuredClone(project);
    this.marks = [];
    this.config = null;
    this.selected = null;
    const tools = element("div", undefined, { class: "tool-title" });
    const summary = element("div");
    summary.append(element("h2", "Wall reference marks"),
      element("p", "Lay out points that the crew can transfer from the upper-left corner of the wall."));
    tools.append(summary, closeControl(dialog));
    const fields = element("div", undefined, { class: "tool-controls" });
    this.width = number(6, .01, 100_000, "any");
    this.height = number(3.5, .01, 100_000, "any");
    this.unit = options([["m", "m"], ["cm", "cm"], ["mm", "mm"]], "Physical unit");
    this.columns = number(5, 2, 10, 1);
    this.rows = number(4, 2, 10, 1);
    this.inset = number(7, 0, 39, "any");
    fields.append(field("Width", this.width), field("Height", this.height), field("Units", this.unit),
      field("Across", this.columns), field("Down", this.rows), field("Inset %", this.inset),
      action("Place marks", () => this.calculate(), "primary"));
    const controls = element("div", undefined, { class: "tool-controls" });
    controls.append(action("Export locations CSV", () => this.export()), action("Save drawing SVG", () => this.save()));
    const viewport = element("div", undefined, { class: "diagnostic-body" });
    this.preview = element("div", undefined, { class: "target-preview" });
    this.details = element("div", undefined, { class: "target-details" });
    viewport.append(this.preview, this.details);
    this.status = element("p", undefined, { role: "status", class: "tool-message" });
    this.choices = element("div");
    dialog.replaceChildren(tools, fields, this.status, controls, viewport, this.choices);
    this.calculate();
  }

  calculate() {
    const config = {
      width: this.width.valueAsNumber,
      height: this.height.valueAsNumber,
      columns: this.columns.valueAsNumber,
      rows: this.rows.valueAsNumber,
      unit: this.unit.value,
      inset: this.inset.valueAsNumber / 100,
    };
    let marks;
    try {
      marks = locationMarks(this.project, config);
    } catch (error) {
      this.status.textContent = error.message;
      return;
    }
    this.config = config;
    this.marks = marks;
    const summary = markerSummary(marks);
    this.status.textContent = marks.length + " marks · " + summary.unlit + " unlit · " +
      summary.single + " single projector · " + summary.shared + " overlap";
    this.selected = marks.some(item => item.code === this.selected) ? this.selected : marks[0].code;
    this.draw();
    this.drawList();
  }

  drawList() {
    const rows = this.marks.map(mark => [
      action(mark.code, () => this.pick(mark.code), "quiet"),
      fmt(mark.across), fmt(mark.down), fmt(mark.x), fmt(mark.y), mark.visible,
    ]);
    this.choices.replaceChildren(table(["Mark", "Across " + this.config.unit, "Down " + this.config.unit,
      "Wall X", "Wall Y", "Visible projectors"], rows));
  }

  pick(code) {
    const focused = this.preview.contains(document.activeElement);
    this.selected = code;
    this.draw();
    if (focused) this.preview.querySelector('[data-code="' + code + '"]')?.focus();
  }

  draw() {
    this.preview.replaceChildren(targetDrawing(this.project, this.marks, this.selected, code => this.pick(code)));
    const mark = this.marks.find(item => item.code === this.selected);
    const list = mark.devices.map(device => [device.name, device.state, device.masks?.join(", ") ?? ""]);
    this.details.replaceChildren(element("h3", "Mark " + mark.code),
      element("p", fmt(mark.across) + " across · " + fmt(mark.down) + " down " + this.config.unit),
      table(["Projector", "Status", "Occlusion"], list));
  }

  export() {
    if (this.config) csvDownload("wall-target-marks.csv", markerCsv(this.marks, this.config));
  }

  save() {
    if (!this.config) return;
    const diagram = targetDrawing(this.project, this.marks);
    const data = new XMLSerializer().serializeToString(diagram);
    downloadBlob(new Blob([data], { type: "image/svg+xml" }), "wall-target-marks.svg");
  }
}
