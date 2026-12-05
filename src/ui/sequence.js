import { defaultSequence, normalizeSequence, RehearsalClock, saveable } from "../media/sequence.js";
import { cueImage, planRows } from "../output/sequence.js";
import { rehearsalDocument } from "../output/cuesheet.js";
import { paint } from "../render/pixels.js";
import { action, closeControl, csvDownload, downloadBlob, element, field, number, options, table } from "./elements.js";

const CHOICES = [["wall", "Combined wall"], ["solo", "Projector on wall"], ["native", "Native device"], ["black", "Blackout"]];
const value = seconds => (seconds / 1000).toFixed(2) + " s";

export class SequenceDesk {
  constructor(dialog, project, art) {
    this.dialog = dialog;
    this.project = structuredClone(project);
    this.art = art;
    this.configuration = defaultSequence(project);
    this.rasters = new Map();
    this.counter = this.configuration.steps.length + 1;
    this.clock = null;
    this.lastCue = null;
    this.frame = null;
    this.request = 0;
    this.build();
    this.buildRows();
    this.apply();
  }

  build() {
    const header = element("div", undefined, { class: "tool-title" });
    const title = element("div");
    title.append(element("h2", "Rehearse playback"),
      element("p", "Run a timed check of each projected output before the show."));
    header.append(title, closeControl(this.dialog));
    const controls = element("div", undefined, { class: "tool-controls" });
    const file = element("input", undefined, { type: "file", accept: ".json,application/json" });
    file.addEventListener("change", () => this.read(file));
    this.repeat = element("input", undefined, { type: "checkbox" });
    this.repeat.addEventListener("change", () => {
      this.configuration.repeat = this.repeat.checked;
      this.changed();
    });
    this.recompile = action("Apply cues", () => this.apply(), "primary");
    controls.append(action("Add cue", () => this.add()), field("Loop", this.repeat),
      this.recompile, field("Open cues JSON", file), action("Save cues", () => this.save()),
      action("Export schedule", () => this.export()), action("Print cue sheet", () => this.print()));
    this.grid = element("div");
    this.notice = element("p", undefined, { role: "status", class: "tool-message" });
    const display = element("div", undefined, { class: "rehearsal-display" });
    const viewport = element("div", undefined, { class: "pattern-view rehearsal-picture" });
    this.surface = element("canvas", undefined, { role: "img", "aria-label": "Rehearsal output" });
    viewport.append(this.surface);
    this.caption = element("p", undefined, { class: "tool-caption" });
    const playback = element("div", undefined, { class: "tool-controls rehearsal-controls" });
    this.play = action("Play", () => this.toggle(), "primary");
    const reset = action("Start over", () => this.seek(0));
    const screenshot = action("Save this frame PNG", () => this.capture());
    this.time = element("output", "0.00 s");
    this.seekBar = element("input", undefined, { type: "range", min: "0", max: "0", step: "1", value: "0",
      "aria-label": "Seek within playback" });
    this.seekBar.addEventListener("input", () => this.seek(this.seekBar.valueAsNumber));
    playback.append(this.play, reset, this.seekBar, this.time, screenshot);
    display.append(this.caption, viewport, playback);
    this.dialog.replaceChildren(header, controls, this.notice, this.grid, display);
    this.dialog.addEventListener("close", () => this.cancelFrame(), { once: true });
  }

  sequence() {
    return normalizeSequence(this.configuration, this.project);
  }

  changed() {
    this.recompile.textContent = "Apply edited cues";
  }

  buildRows() {
    this.repeat.checked = this.configuration.repeat;
    const entries = this.configuration.steps.map((cue, index) => this.displayRow(cue, index));
    this.grid.replaceChildren(table(["Cue label", "Output", "Device", "Seconds", "Order"], entries));
  }

  displayRow(cue, index) {
    const title = element("input", undefined, { type: "text", value: cue.label, maxlength: "72",
      "aria-label": "Cue " + (index + 1) + " label" });
    const kind = options(CHOICES, "Cue " + (index + 1) + " output");
    kind.value = cue.mode;
    const devices = this.project.devices.map(item => [item.id, item.name]);
    const selected = options(devices, "Cue " + (index + 1) + " projector");
    selected.value = cue.device ?? devices[0][0];
    selected.disabled = cue.mode !== "solo" && cue.mode !== "native";
    const seconds = number(cue.seconds, 1, 30, ".25");
    seconds.setAttribute("aria-label", "Cue " + (index + 1) + " seconds");
    title.addEventListener("input", () => { cue.label = title.value; this.changed(); });
    kind.addEventListener("change", () => {
      cue.mode = kind.value;
      selected.disabled = cue.mode !== "solo" && cue.mode !== "native";
      if (!selected.disabled) cue.device = selected.value;
      this.changed();
    });
    selected.addEventListener("change", () => { cue.device = selected.value; this.changed(); });
    seconds.addEventListener("input", () => { cue.seconds = seconds.valueAsNumber; this.changed(); });
    const tools = element("div", undefined, { class: "rehearsal-order" });
    const earlier = action("↑", () => this.move(index, -1));
    earlier.disabled = index === 0;
    earlier.setAttribute("aria-label", "Move cue up");
    const later = action("↓", () => this.move(index, 1));
    later.disabled = index === this.configuration.steps.length - 1;
    later.setAttribute("aria-label", "Move cue down");
    const remove = action("Remove", () => {
      this.configuration.steps.splice(index, 1);
      this.changed();
      this.buildRows();
    }, "quiet");
    remove.disabled = this.configuration.steps.length < 2;
    tools.append(earlier, later, remove);
    return [title, kind, selected, seconds, tools];
  }

  add() {
    if (this.configuration.steps.length >= 24) {
      this.notice.textContent = "This rehearsal already contains 24 cues.";
      return;
    }
    let id;
    do { id = "cue-" + this.counter++; } while (this.configuration.steps.some(item => item.id === id));
    this.configuration.steps.push({ id, label: "Check output", mode: "wall", seconds: 4 });
    this.changed();
    this.buildRows();
  }

  move(index, offset) {
    const other = index + offset;
    const steps = this.configuration.steps;
    [steps[index], steps[other]] = [steps[other], steps[index]];
    this.changed();
    this.buildRows();
  }

  apply() {
    try {
      const sequence = this.sequence();
      this.cancelFrame();
      this.clock = new RehearsalClock(sequence);
      this.lastCue = null;
      this.seekBar.max = String(sequence.duration);
      this.play.textContent = "Play";
      this.paintAt(this.clock.at(performance.now()));
      this.notice.textContent = sequence.steps.length + " cues · " + value(sequence.duration);
      this.recompile.textContent = "Apply cues";
    } catch (error) {
      this.notice.textContent = error.message;
    }
  }

  toggle() {
    if (!this.clock) return;
    const now = performance.now();
    if (this.clock.playing) {
      this.cancelFrame();
      this.paintAt(this.clock.pause(now));
      this.play.textContent = "Play";
    } else {
      this.clock.play(now);
      this.play.textContent = "Pause";
      this.tick(now);
    }
  }

  tick(now) {
    this.frame = null;
    if (!this.dialog.open || !this.clock.playing) return;
    const position = this.clock.at(now);
    this.paintAt(position);
    if (position.done) {
      this.clock.pause(now);
      this.play.textContent = "Play";
    } else {
      this.frame = requestAnimationFrame(time => this.tick(time));
    }
  }

  cancelFrame() {
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.frame = null;
  }

  seek(time) {
    if (this.clock) this.paintAt(this.clock.seek(time, performance.now()));
  }

  paintAt(position) {
    const cue = position.cue;
    if (this.lastCue !== cue) {
      const key = cue.mode + ":" + cue.device;
      if (!this.rasters.has(key)) {
        if (this.rasters.size >= 4) this.rasters.delete(this.rasters.keys().next().value);
        this.rasters.set(key, cueImage(this.project, this.art, cue));
      }
      paint(this.surface, this.rasters.get(key));
      this.lastCue = cue;
      this.caption.textContent = cue.label + " · " + this.surface.width + " × " + this.surface.height + " px";
    }
    this.seekBar.value = String(position.elapsed);
    this.time.textContent = value(position.elapsed) + " / " + value(this.clock.plan.duration);
  }

  async read(input) {
    const current = ++this.request;
    const file = input.files[0];
    input.value = "";
    if (!file) return;
    if (file.size > 64_000) {
      this.notice.textContent = "The cue file exceeds 64 KB.";
      return;
    }
    try {
      const plan = normalizeSequence(JSON.parse(await file.text()), this.project);
      if (current !== this.request) return;
      this.configuration = saveable(plan);
      this.buildRows();
      this.apply();
    } catch (error) {
      if (current === this.request) this.notice.textContent = error.message;
    }
  }

  save() {
    try {
      const content = JSON.stringify(saveable(this.sequence()), null, 2) + "\n";
      downloadBlob(new Blob([content], { type: "application/json" }), "exhibitbeam-rehearsal.json");
    } catch (error) {
      this.notice.textContent = error.message;
    }
  }

  export() {
    try {
      csvDownload("exhibitbeam-cue-sheet.csv", planRows(this.sequence(), this.project));
    } catch (error) {
      this.notice.textContent = error.message;
    }
  }

  print() {
    try {
      const data = rehearsalDocument(this.sequence(), this.project, this.art);
      downloadBlob(data, "exhibitbeam-cue-sheet.html");
      this.notice.textContent = "Downloaded a printable cue sheet with rendered previews.";
    } catch (error) {
      this.notice.textContent = error.message;
    }
  }

  capture() {
    if (!this.lastCue) return;
    const snapshot = "cue-" + this.lastCue.id + ".png";
    this.surface.toBlob(buffer => { if (buffer) downloadBlob(buffer, snapshot); }, "image/png");
  }
}
