export function element(tag, text, options = {}) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  for (const [key, value] of Object.entries(options)) {
    if (key === "class") node.className = value;
    else if (key === "data") Object.assign(node.dataset, value);
    else node.setAttribute(key, value);
  }
  return node;
}

export function action(text, listener, kind = "") {
  const button = element("button", text, { type: "button", class: kind });
  button.addEventListener("click", listener);
  return button;
}

export function field(name, input) {
  const label = element("label", name);
  label.append(input);
  return label;
}

export function options(values, label) {
  const select = element("select", undefined, { "aria-label": label });
  for (const [value, title] of values) select.append(new Option(title, value));
  return select;
}

export function number(value, min, max, step) {
  const input = element("input", undefined, { type: "number", min, max, step });
  input.value = String(value);
  return input;
}

export function table(columns, data) {
  const wrapper = element("div", undefined, { class: "tool-table" });
  const view = element("table");
  wrapper.append(view);
  const header = view.createTHead().insertRow();
  for (const title of columns) header.append(element("th", title, { scope: "col" }));
  const body = view.createTBody();
  data.forEach(values => {
    const row = body.insertRow();
    for (const value of values) {
      const cell = row.insertCell();
      if (value instanceof HTMLElement) cell.append(value);
      else cell.textContent = value;
    }
  });
  return wrapper;
}

export function closeControl(dialog) {
  return action("Close", () => dialog.close(), "quiet");
}

export function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const anchor = element("a", undefined, { href: url, download: name });
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 750);
}

export function csvDownload(name, records) {
  const cell = value => {
    if (typeof value === "number") return String(value);
    if (value === null || value === undefined) return "";
    const word = String(value);
    const safe = /^[=+@-]/.test(word) ? "'" + word : word;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  const body = records.map(row => row.map(cell).join(",")).join("\r\n") + "\r\n";
  downloadBlob(new Blob(["\uFEFF", body], { type: "text/csv;charset=utf-8" }), name);
}
