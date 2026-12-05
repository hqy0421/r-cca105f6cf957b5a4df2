import { equipmentReport } from "../project/commission.js";

const style = `
  body { color: #243030; font: 15px system-ui, sans-serif; margin: 1.4rem auto; max-width: 60rem; }
  h1 { margin: 0 0 0.4rem; }
  h2 { margin: 1.3rem 0 0.5rem; font-size: 1.12rem; }
  table { width: 100%; border-collapse: collapse; }
  td, th { padding: 0.45rem; text-align: left; border: 1px solid #a1ada9; }
  th { background: #e7efeb; }
  dl { display: grid; grid-template-columns: 9rem 1fr; }
  dt, dd { padding: 0.25rem 0.1rem; }
  dt { font-weight: 700; }
  dd { margin: 0; }
  @media print { body { margin: 0; } tr { break-inside: avoid; } thead { display: table-header-group; } }
`;

function safe(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function sheet(section) {
  const output = equipmentReport(section);
  const lists = output.map(device => {
    const content = device.results.map(item => "<tr><td>" + safe(item.title) + "</td><td>" + safe(item.outcome) +
      "</td><td>" + safe(item.comment) + "</td><td>" + safe(item.time) + "</td></tr>").join("");
    return "<h2>" + safe(device.name) + " · " + device.width + " × " + device.height + " · " + device.status + "</h2>" +
      "<table><thead><tr><th>Check</th><th>Result</th><th>Note</th><th>UTC</th></tr></thead><tbody>" +
      content + "</tbody></table>";
  }).join("");
  const fields = [["Venue", section.venue], ["Inspector", section.inspector], ["Wall", section.wall.join(" × ") + " px"],
    ["Started", section.started], ["Signed off", section.completed ?? "Pending"], ["Calibration identity", section.identity]];
  const meta = fields.map(([label, value]) => "<dt>" + safe(label) + "</dt><dd>" + safe(value) + "</dd>").join("");
  return "<!doctype html><html lang='en'><meta charset='utf-8'><title>ExhibitBeam installation checks</title>" +
    "<style>" + style + "</style><h1>Installation checks</h1><dl>" + meta + "</dl>" + lists + "</html>";
}

export function commissionHtml(section) {
  return new Blob([sheet(section)], { type: "text/html;charset=utf-8" });
}

export function commissionRows(section) {
  return equipmentReport(section).flatMap(device =>
    device.results.map(entry => [section.venue, section.identity, device.id, device.name, entry.title, entry.outcome,
      entry.comment, entry.time, section.inspector, section.completed]));
}
