import { cueImage, planRows } from "./sequence.js";
import { paint } from "../render/pixels.js";

const styling = `
  body { margin: 1.2rem auto; max-width: 59rem; font: 15px system-ui, sans-serif; color: #273832; }
  header { border-bottom: 1px solid #aebfb7; margin-bottom: 1rem; }
  h1 { margin: 0.25rem 0; }
  p { margin-top: 0.3rem; }
  .cue-strip {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.7rem;
  }
  article { border: 1px solid #aebfb7; border-radius: 5px; padding: 0.5rem; }
  img { display: block; max-width: 100%; width: 100%; height: 112px; object-fit: contain; background: #131720; }
  table { border-collapse: collapse; width: 100%; margin: 1rem 0; }
  th, td { border: 1px solid #aebfb7; padding: 0.4rem; text-align: left; }
  th { background: #e7efeb; }
  h2 { margin: 0.5rem 0; font-size: 1rem; }
  @media (max-width: 640px) { .cue-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  @media print {
    body { margin: 0; }
    article, tr { break-inside: avoid; }
    thead { display: table-header-group; }
    .cue-strip { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  }
`;

function escape(value) {
  return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function rasterThumbnail(project, art, cue) {
  const source = document.createElement("canvas");
  const native = cueImage(project, art, cue);
  paint(source, native);
  const target = document.createElement("canvas");
  const scale = Math.min(1, 240 / source.width, 135 / source.height);
  target.width = Math.max(1, Math.round(source.width * scale));
  target.height = Math.max(1, Math.round(source.height * scale));
  target.getContext("2d").drawImage(source, 0, 0, target.width, target.height);
  return target.toDataURL("image/png");
}

function card({ label, screenshot, description }) {
  return "<article><h2>" + escape(label) + "</h2><img alt='" + escape(description) +
    "' src='" + screenshot + "'><p>" + escape(description) + "</p></article>";
}

function cueTable(plan, project) {
  const [heading, ...rows] = planRows(plan, project);
  const titles = heading.map(item => "<th scope='col'>" + escape(item) + "</th>").join("");
  const records = rows.map(row => "<tr>" + row.map(value => "<td>" + escape(value) + "</td>").join("") + "</tr>").join("");
  return "<table><thead><tr>" + titles + "</tr></thead><tbody>" + records + "</tbody></table>";
}

export function rehearsalDocument(plan, project, artwork) {
  const outputs = new Map();
  const rows = plan.steps.map((cue, index) => {
    const projector = project.devices.find(item => item.id === cue.device);
    const group = cue.mode + ":" + (cue.device ?? "");
    if (!outputs.has(group)) outputs.set(group, rasterThumbnail(project, artwork, cue));
    const start = (cue.start / 1000).toFixed(2);
    const finish = (cue.end / 1000).toFixed(2);
    const description = start + "–" + finish + " s · " + (projector?.name ??
      (cue.mode === "black" ? "Blackout" : "Combined wall"));
    return card({ label: (index + 1) + ". " + cue.label, screenshot: outputs.get(group), description });
  });
  const status = plan.repeat ? "Repeating run." : "One pass.";
  const total = (plan.duration / 1000).toFixed(2);
  const html = "<!doctype html><html lang='en'><meta charset='utf-8'><title>Projection playback cue sheet</title><style>" +
    styling + "</style><header><h1>Projection playback cue sheet</h1><p>" +
    total + " seconds · " + status + "</p></header>" + cueTable(plan, project) +
    "<section class='cue-strip' aria-label='Cue previews'>" + rows.join("") + "</section></html>";
  return new Blob([html], { type: "text/html;charset=utf-8" });
}
