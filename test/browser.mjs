import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { serve } from "../server.mjs";

async function cdp(child) {
  let out = "";
  let failure;
  child.stderr.on("data", (chunk) => { out += chunk; });
  child.on("error", (error) => { failure = error; });
  await until(() => {
    if (failure) throw failure;
    if (child.exitCode !== null) throw new Error(out);
    return out.includes("DevTools listening on");
  });
  const port = out.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/)[1];
  const list = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
  const socket = new WebSocket(list.find((item) => item.type === "page").webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  let sequence = 0;
  const pending = new Map();
  socket.addEventListener("message", ({ data }) => {
    const { id, result, error } = JSON.parse(data);
    if (id && pending.has(id)) {
      pending.get(id)(error ? Promise.reject(new Error(error.message)) : result);
    }
  });
  async function send(method, params = {}) {
    const id = ++sequence;
    const result = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("CDP timeout: " + method)), 10000);
      pending.set(id, (message) => { clearTimeout(timer); resolve(message); });
      socket.send(JSON.stringify({ id, method, params }));
    }).finally(() => pending.delete(id));
    return result;
  }
  return {
    close: () => socket.close(),
    send,
    async evaluate(fn) {
      const { result, exceptionDetails } = await send("Runtime.evaluate", {
        expression: "(" + fn.toString() + ")()",
        awaitPromise: true, returnByValue: true,
      });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    },
  };
}

async function until(predicate) {
  for (let attempt = 0; attempt < 120; attempt++) {
    const result = await predicate();
    if (result) return result;
    await delay(80);
  }
  throw new Error("Timed out waiting for browser state.");
}

const server = await serve(0);
const profile = await mkdtemp(join(tmpdir(), "exhibitbeam-"));
const args = ["--headless", "--disable-gpu", "--remote-debugging-port=0", "--remote-debugging-address=127.0.0.1",
  "--window-size=1440,1100", "--user-data-dir=" + profile, "about:blank"];
if (process.env.CHROMIUM_NO_SANDBOX === "1") args.unshift("--no-sandbox");
const chrome = spawn(process.env.CHROMIUM_BIN ?? "chromium", args, { stdio: ["ignore", "ignore", "pipe"] });
const exited = new Promise((resolve) => chrome.once("close", resolve));
let session;
try {
  session = await cdp(chrome);
  const { send, evaluate } = session;
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url: "http://127.0.0.1:" + server.address().port + "/" });
  await until(() => evaluate(() => {
    const wall = document.querySelector("#wall");
    const guides = document.querySelector("#guides");
    return wall?.width === 720 && guides?.width === 720
      && Number(document.querySelector("#point-x")?.value) === 22
      && guides.getBoundingClientRect().width > 0;
  }));
  const { start, end } = await evaluate(() => {
    const guides = document.querySelector("#guides");
    guides.scrollIntoView({ block: "center" });
    const rect = guides.getBoundingClientRect();
    const point = (x, y) => ({
      x: Math.round(rect.left + x * rect.width / guides.width),
      y: Math.round(rect.top + y * rect.height / guides.height),
    });
    return { start: point(22, 36), end: point(55, 48) };
  });
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...start });
  await send("Input.dispatchMouseEvent", { type: "mousePressed", button: "left", buttons: 1, ...start, clickCount: 1 });
  await until(() => evaluate(() => document.querySelector("#guides").hasPointerCapture(1)));
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", button: "none", buttons: 1, ...end });
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", button: "left", buttons: 0, ...end, clickCount: 1 });
  await until(() => evaluate(() => Number(document.querySelector("#point-x").value) > 40));
  assert.equal(await evaluate(() => {
    document.querySelector("#undo").click();
    return Number(document.querySelector("#point-x").value);
  }), 22);
  await evaluate(() => {
    const view = document.querySelector("#view");
    view.value = "solo";
    view.dispatchEvent(new Event("change"));
  });
  await until(() => evaluate(() => document.querySelector("#wall").getContext("2d").getImageData(380, 270, 1, 1).data[0] === 0));
  assert.ok(await evaluate(() => document.querySelector("#wall").getContext("2d").getImageData(100, 110, 1, 1).data[0] > 0));

  const results = await evaluate(async () => {
    const downloads = [];
    // Intercept the final save dialog, then inspect the actual blobs built by the download buttons.
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      downloads.push(fetch(this.href).then((response) => response.blob()).then((blob) => ({ name: this.download, blob })));
    };
    try {
      document.querySelector("#save").click();
      document.querySelector("#export").click();
      while (downloads.length < 2) await new Promise((resolve) => setTimeout(resolve, 20));
      const [parameters, image] = await Promise.all(downloads);
      const bitmap = await createImageBitmap(image.blob);
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      canvas.getContext("2d").drawImage(bitmap, 0, 0);
      const png = canvas.getContext("2d").getImageData(0, 0, bitmap.width, bitmap.height).data;
      const preview = document.querySelector("#device").getContext("2d").getImageData(0, 0, bitmap.width, bitmap.height).data;
      const before = JSON.parse(await parameters.blob.text());
      const width = bitmap.width;
      const height = bitmap.height;
      bitmap.close();
      document.querySelector("#add-mask").click();
      const maskCount = document.querySelector("#shape").options.length;
      const open = document.querySelector("#open");
      const files = new DataTransfer();
      files.items.add(new File([parameters.blob], parameters.name, { type: "application/json" }));
      open.files = files.files;
      open.dispatchEvent(new Event("change"));
      for (let attempt = 0; attempt < 30 && document.querySelector("#shape").options.length === maskCount; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      return {
        name: image.name, type: image.blob.type, width, height, samePixels: png.every((value, index) => value === preview[index]),
        savedX: before.devices[0].quad[0].x, maskCount, reopened: document.querySelector("#shape").options.length,
      };
    } finally {
      HTMLAnchorElement.prototype.click = click;
    }
  });
  assert.deepEqual(results, {
    name: "west-corrected.png", type: "image/png", width: 480, height: 270, samePixels: true,
    savedX: 22, maskCount: 3, reopened: 2,
  });
  const tools = await evaluate(async () => {
    const dialog = document.querySelector("#production-tool");
    const select = text => [...dialog.querySelectorAll("button")].find(item => item.textContent === text);
    const tick = () => new Promise(resolve => requestAnimationFrame(resolve));
    document.querySelector("#coverage-check").click();
    const footprint = dialog.querySelector(".diagnostic-panel")?.textContent.includes("Inside") ||
      dialog.querySelector(".diagnostic-panel")?.textContent.includes("Outside every projector");
    const region = dialog.querySelector(".tool-table tbody button");
    region?.click();
    const selected = dialog.textContent.includes("Selected ");
    dialog.close();

    document.querySelector("#wall-targets").click();
    const marks = dialog.querySelectorAll("[data-code]").length;
    dialog.querySelector('[data-code="A2"]')?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    const secondMark = dialog.querySelector(".target-details h3").textContent;
    dialog.close();

    document.querySelector("#installation-check").click();
    for (let round = 0; round < 50 && select("Start checks").disabled; round++) await tick();
    const entries = dialog.querySelectorAll('input[type="text"]');
    entries[0].value = "Gallery sample";
    entries[1].value = "Mira";
    select("Start checks").click();
    const outcome = dialog.querySelector('[aria-label="Check result"]');
    outcome.value = "Pass";
    select("Record check").click();
    select("Store local copy").click();
    const saved = dialog.textContent.includes("Stored on this browser");
    dialog.close();

    document.querySelector("#test-pattern").click();
    select("Use as artwork").click();
    const source = document.querySelector("#source-name").textContent;
    document.querySelector("#rehearsal").click();
    const move = dialog.querySelector('[aria-label="Seek within playback"]');
    move.value = "6000";
    move.dispatchEvent(new Event("input"));
    const cue = dialog.querySelector(".rehearsal-display canvas");
    const ready = cue.width === 480 && cue.height === 270;
    dialog.close();
    return { footprint, selected, marks, secondMark, saved, source, ready };
  });
  assert.deepEqual(tools, {
    footprint: true, selected: true, marks: 20, secondMark: "Mark A2", saved: true,
    source: "Registration lattice", ready: true,
  });
  console.log("PASS: canvas drag, undo, occlusion, PNG pixels, calibration round-trip, coverage, wall marks, installation checks and playback");
} finally {
  session?.close();
  chrome.kill();
  await exited;
  await new Promise((resolve) => server.close(resolve));
  await rm(profile, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 });
}
