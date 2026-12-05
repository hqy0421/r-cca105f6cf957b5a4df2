import { examplePatterns, renderPattern } from "../media/patterns.js";
import { devicePixels, paint, wallPixels } from "../render/pixels.js";
import { action, closeControl, downloadBlob, element, field, number, options } from "./elements.js";

export class PatternLab {
  constructor(panel, project, adopt) {
    this.panel = panel;
    this.project = structuredClone(project);
    this.adopt = adopt;
    this.result = null;
    this.mode = "source";
    this.original = null;
    const header = element("div", undefined, { class: "tool-title" });
    const copy = element("div");
    copy.append(element("h2", "Create projection test pattern"),
      element("p", "Check registration and brightness with a generated image."));
    header.append(copy, closeControl(panel));
    const controls = element("div", undefined, { class: "tool-controls" });
    const defaults = project.wall;
    this.values = {
      type: options(examplePatterns(), "Pattern"),
      width: number(Math.max(48, defaults.width), 48, 1440, 1),
      height: number(Math.max(48, defaults.height), 48, 1440, 1),
      spacing: number(48, 12, 240, 1),
      strength: number(100, 0, 100, 1),
      sections: number(8, 2, 16, 1),
      ink: element("input", undefined, { type: "color", value: "#d8eddc" }),
    };
    const names = {
      type: "Pattern", width: "Source width", height: "Source height", spacing: "Grid step px",
      strength: "Strength %", sections: "Sections", ink: "Mark color",
    };
    for (const [key, input] of Object.entries(this.values)) controls.append(field(names[key], input));
    controls.append(action("Generate", () => this.generate(), "primary"));
    this.values.type.addEventListener("change", () => this.lockFields());
    const screen = element("div", undefined, { class: "tool-controls" });
    this.select = options([["source", "Source pattern"], ["wall", "Wall preview"],
      ...this.project.devices.map(device => [device.id, device.name])], "Image");
    this.select.addEventListener("change", () => this.paintCurrent());
    screen.append(field("Check image", this.select));
    this.keep = action("Use as artwork", () => this.apply(), "primary");
    screen.append(this.keep, action("Export preview PNG", () => this.download()));
    const viewport = element("div", undefined, { class: "pattern-view" });
    this.preview = element("canvas", undefined, { role: "img", "aria-label": "Pattern preview" });
    viewport.append(this.preview);
    this.status = element("p", undefined, { role: "status", class: "tool-message" });
    this.details = element("p", undefined, { class: "tool-caption" });
    panel.replaceChildren(header, controls, this.status, screen, viewport, this.details);
    this.lockFields();
    this.generate();
  }

  config() {
    return {
      type: this.values.type.value,
      width: this.values.width.valueAsNumber,
      height: this.values.height.valueAsNumber,
      spacing: this.values.spacing.valueAsNumber,
      strength: this.values.strength.valueAsNumber / 100,
      sections: this.values.sections.valueAsNumber,
      ink: this.values.ink.value,
    };
  }

  lockFields() {
    const type = this.values.type.value;
    this.values.spacing.disabled = type !== "lattice";
    this.values.ink.disabled = type !== "lattice" && type !== "flat";
    this.values.sections.disabled = type !== "sweep" && type !== "stripes";
  }

  generate() {
    try {
      this.result = renderPattern(this.config());
      this.status.textContent = this.result.name + " ready.";
      this.paintCurrent();
    } catch (error) {
      this.status.textContent = error.message;
    }
  }

  paintCurrent() {
    if (!this.result) return;
    const choice = this.select.value;
    const device = this.project.devices.find(item => item.id === choice);
    const frame = choice === "source" ? this.result :
      device ? devicePixels(this.project, this.result, device) : wallPixels(this.project, this.result);
    paint(this.preview, frame);
    const label = device ? device.name : choice === "source" ? "Source" : "Wall";
    this.details.textContent = label + " · " + frame.width + " × " + frame.height + " px";
  }

  apply() {
    if (this.result) {
      this.adopt(this.result, this.result.name);
      this.panel.close();
    }
  }

  download() {
    if (!this.result) return;
    const selected = this.select.value.replace(/[^a-z0-9_-]/gi, "");
    this.preview.toBlob(data => { if (data) downloadBlob(data, "projection-test-" + selected + ".png"); }, "image/png");
  }
}
