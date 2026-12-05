import { commissionHtml, commissionRows } from "../output/commission.js";
import { readDraft, writeDraft } from "../edit/commission.js";
import { complete, criteria, equipmentReport, newCommission, projectId, readCommission, setCheck } from "../project/commission.js";
import { action, csvDownload, downloadBlob, element, field, options, table } from "./elements.js";

function input(value = "", max = 190) {
  return element("input", undefined, { type: "text", value, maxlength: max });
}

function dateText(time) {
  if (!time) return "";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "short", timeStyle: "short" }).format(new Date(time));
}

function statuses(device) {
  return device.status + " · " + device.results.filter(item => item.outcome === "Pass").length + "/" + criteria().length + " pass";
}

export class CommissionDesk {
  constructor(dialog, project) {
    this.dialog = dialog;
    this.project = structuredClone(project);
    this.record = null;
    this.identity = null;
    this.selected = null;
    this.dirty = false;
    const header = element("div", undefined, { class: "tool-title" });
    const headline = element("div");
    headline.append(element("h2", "Installation checks"),
      element("p", "Record what the crew checked on the enabled projectors and issue their report."));
    header.append(headline, action("Close", () => {
      if (this.canReplace()) dialog.close();
    }, "quiet"));
    const confirmCancel = event => {
      if (!this.canReplace()) event.preventDefault();
    };
    dialog.addEventListener("cancel", confirmCancel);
    dialog.addEventListener("close", () => dialog.removeEventListener("cancel", confirmCancel), { once: true });
    const metadata = element("div", undefined, { class: "tool-controls" });
    this.venue = input("", 78);
    this.operator = input("", 50);
    this.begin = action("Start checks", () => this.start(), "primary");
    this.open = element("input", undefined, { type: "file", accept: "application/json,.json" });
    this.open.addEventListener("change", () => this.load());
    metadata.append(field("Venue", this.venue), field("Inspector", this.operator), this.begin,
      field("Open report", this.open));
    this.begin.disabled = true;
    this.open.disabled = true;
    this.restore = action("Restore local copy", () => this.restoreLocal());
    this.restore.disabled = true;
    metadata.append(this.restore);
    this.caption = element("p", "Reading the current calibration.", { role: "status", class: "tool-message" });
    this.legend = element("div");
    this.setup = element("div");
    this.payload = element("div");
    this.controls = element("div", undefined, { class: "tool-controls" });
    this.exporter = action("Save report JSON", () => this.save());
    this.printer = action("Export printable report", () => this.print());
    this.csv = action("Export checklist CSV", () => this.export());
    this.done = action("Sign off", () => this.review(), "primary");
    this.controls.append(this.exporter, action("Store local copy", () => this.saveLocal()),
      this.printer, this.csv, this.done);
    this.controls.hidden = true;
    dialog.replaceChildren(header, metadata, this.caption, this.legend, this.setup, this.payload, this.controls);
    projectId(this.project).then(identity => {
      this.identity = identity;
      this.begin.disabled = false;
      this.open.disabled = false;
      this.restore.disabled = false;
      this.caption.textContent = "Checks attach to the current projector setup.";
    }).catch(error => { this.caption.textContent = error.message; });
  }

  saveLocal() {
    if (!this.record) return;
    try {
      this.record = writeDraft(localStorage, this.record, this.project);
      this.dirty = false;
      this.caption.textContent = "Stored on this browser for the current calibration.";
    } catch (error) {
      this.caption.textContent = error.message;
    }
  }

  restoreLocal() {
    if (!this.identity || !this.canReplace()) return;
    try {
      const stored = readDraft(localStorage, this.identity, this.project);
      if (!stored) {
        this.caption.textContent = "No local copy for this calibration.";
        return;
      }
      this.record = stored.record;
      this.venue.value = this.record.venue;
      this.operator.value = this.record.inspector;
      this.selected = null;
      this.dirty = false;
      this.render();
      this.caption.textContent = "Restored local copy saved " + dateText(stored.date) + ".";
    } catch (error) {
      this.caption.textContent = error.message;
    }
  }

  canReplace() {
    return !this.dirty || confirm("Replace the current unsaved installation checks?");
  }

  start() {
    if (!this.identity || !this.canReplace()) return;
    try {
      this.record = newCommission(this.identity, this.project, this.operator.value, this.venue.value);
      this.selected = null;
      this.dirty = true;
      this.render();
    } catch (error) {
      this.caption.textContent = error.message;
    }
  }

  async load() {
    const file = this.open.files[0];
    this.open.value = "";
    if (!file || !this.identity || !this.canReplace()) return;
    if (file.size > 250_000) {
      this.caption.textContent = "Report exceeds 250 KB.";
      return;
    }
    try {
      const record = readCommission(JSON.parse(await file.text()), this.identity, this.project);
      this.record = record;
      this.venue.value = record.venue;
      this.operator.value = record.inspector;
      this.selected = null;
      this.dirty = false;
      this.render();
      this.caption.textContent = "Opened " + file.name + ".";
    } catch (error) {
      this.caption.textContent = error.message;
    }
  }

  render() {
    if (!this.record) return;
    const devices = equipmentReport(this.record);
    this.controls.hidden = false;
    this.done.disabled = Boolean(this.record.completed) || devices.some(device => device.status !== "Ready");
    const line = this.record.venue + " · " + this.record.inspector + " · " +
      (this.record.completed ? "Signed " + dateText(this.record.completed) : "Started " + dateText(this.record.started));
    this.caption.textContent = line;
    const display = devices.map(device => [
      action(device.name, () => this.focus(device.id), "quiet"),
      device.width + " × " + device.height + " px", statuses(device),
    ]);
    this.legend.replaceChildren(element("h3", "Enabled equipment"), table(["Projector", "Delivery raster", "Status"], display));
    if (!devices.some(device => device.id === this.selected)) this.selected = devices[0].id;
    this.showDevice();
  }

  focus(id) {
    this.selected = id;
    this.showDevice();
  }

  showDevice() {
    const owner = equipmentReport(this.record).find(item => item.id === this.selected);
    this.setup.replaceChildren(element("h3", "Inspect " + owner.name));
    const rows = owner.results.map(item => [item.title, item.outcome, item.comment ?? "", dateText(item.time)]);
    this.payload.replaceChildren(table(["Check", "State", "Notes", "Checked at"], rows));
    if (!this.record.completed) this.form(owner);
  }

  form(device) {
    const form = element("form", undefined, { class: "tool-controls" });
    const choose = options(criteria(), "Equipment check");
    const result = options(["Unchecked", "Pass", "Hold"].map(value => [value, value]), "Check result");
    const note = input();
    const sync = () => {
      const recorded = device.results.find(check => check.key === choose.value);
      result.value = recorded.outcome;
      note.value = recorded.comment ?? "";
    };
    choose.addEventListener("change", sync);
    const commit = element("button", "Record check", { type: "submit", class: "primary" });
    form.append(field("Check", choose), field("Result", result), field("Note", note), commit);
    form.addEventListener("submit", event => {
      event.preventDefault();
      try {
        this.record = setCheck(this.record, device.id, choose.value, result.value, note.value);
        this.dirty = true;
        const next = criteria().find(([key]) =>
          !this.record.devices.find(item => item.id === device.id).observations[key]);
        this.render();
        if (next) {
          const field = this.setup.querySelector('[aria-label="Equipment check"]');
          field.value = next[0];
          field.dispatchEvent(new Event("change"));
          field.focus();
        }
      } catch (error) {
        this.caption.textContent = error.message;
      }
    });
    sync();
    this.setup.append(form);
  }

  review() {
    try {
      this.record = complete(this.record);
      this.dirty = true;
      this.render();
    } catch (error) {
      this.caption.textContent = error.message;
    }
  }

  save() {
    if (!this.record) return;
    const output = new Blob([JSON.stringify(this.record, null, 2) + "\n"], { type: "application/json" });
    downloadBlob(output, "exhibitbeam-installation.json");
    this.dirty = false;
    this.caption.textContent = "Saved installation checks.";
  }

  print() {
    if (this.record) downloadBlob(commissionHtml(this.record), "exhibitbeam-installation.html");
  }

  export() {
    if (!this.record) return;
    const header = ["Venue", "Calibration", "Device ID", "Device name", "Check", "Result", "Note",
      "Checked UTC", "Inspector", "Signoff UTC"];
    csvDownload("exhibitbeam-installation.csv", [header, ...commissionRows(this.record)]);
  }
}
