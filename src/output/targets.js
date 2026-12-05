const svgSpace = "http://www.w3.org/2000/svg";
const dark = "#b34c61";
const overlap = "#8969b5";
const single = "#277c71";

function svg(tag, props, text) {
  const result = document.createElementNS(svgSpace, tag);
  for (const [name, value] of Object.entries(props)) result.setAttribute(name, value);
  if (text !== undefined) result.textContent = text;
  return result;
}

function markColor(mark) {
  return mark.visible === 0 ? dark : mark.visible > 1 ? overlap : single;
}

export function targetDrawing(project, marks, selected = null, onPick = null) {
  const size = project.wall;
  const pad = 24;
  const shape = svg("svg", { xmlns: svgSpace, viewBox: [-pad, -pad, size.width + pad * 2, size.height + pad * 2].join(" "),
    "aria-label": "Target marks in projection wall coordinates", role: "img" });
  shape.append(svg("rect", { x: 0, y: 0, width: size.width, height: size.height, fill: "#f2f2ef", stroke: "#324138" }));
  for (const device of project.devices) {
    const points = device.quad.map(point => point.x + "," + point.y).join(" ");
    shape.append(svg("polygon", { points, fill: "none", stroke: device.enabled ? "#58756b" : "#9aa49d",
      "stroke-width": 1.3, "stroke-dasharray": device.enabled ? "none" : "4 4" }));
  }
  const radius = Math.min(9, Math.max(3, Math.min(size.width, size.height) / 42));
  for (const mark of marks) {
    const attrs = { "data-code": mark.code };
    if (onPick) {
      attrs.tabindex = "0";
      attrs.role = "button";
      attrs["aria-label"] = mark.code + " · " + mark.visible + " projectors";
    }
    const context = svg("g", attrs);
    context.append(svg("title", {}, mark.code + " · " + mark.visible + " visible"));
    context.append(svg("circle", { cx: mark.x, cy: mark.y, r: radius,
      fill: "#fff", stroke: markColor(mark), "stroke-width": mark.code === selected ? 4 : 2 }));
    context.append(svg("path", { d: "M " + (mark.x - radius) + " " + mark.y + " h " + radius * 2 +
      " M " + mark.x + " " + (mark.y - radius) + " v " + radius * 2, stroke: markColor(mark) }));
    context.append(svg("text", { x: mark.x, y: mark.y + radius + 13, "text-anchor": "middle", fill: "#1e3029",
      "font-size": 12 }, mark.code));
    if (onPick) {
      context.addEventListener("click", () => onPick(mark.code));
      context.addEventListener("keydown", action => {
        if (action.key === "Enter" || action.key === " ") {
          action.preventDefault();
          onPick(mark.code);
        }
      });
    }
    shape.append(context);
  }
  return shape;
}

export function markerCsv(marks, config) {
  const header = ["Mark", "Across " + config.unit, "Down " + config.unit, "Wall X px", "Wall Y px", "Visible projectors",
    "Projectors obscured", "Projectors off"];
  const names = (mark, state) => mark.devices.filter(item => item.state === state).map(item => item.name).join(", ");
  return [header, ...marks.map(mark => [mark.code, mark.across, mark.down, mark.x, mark.y,
    names(mark, "Visible"), names(mark, "Obscured"), names(mark, "Off")])];
}
