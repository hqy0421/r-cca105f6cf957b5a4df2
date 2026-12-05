const modes = new Set(["wall", "solo", "native", "black"]);
const idDefinition = /^[a-zA-Z0-9_-]{1,40}$/;
const MAX_STEPS = 24;
const MAX_SECONDS = 300;

function ensure(condition, text) {
  if (!condition) throw new Error(text);
}

function cueLabel(label, index) {
  ensure(typeof label === "string" && label.trim().length > 0 && label.trim().length <= 72 &&
    !/[\u0000-\u001F\u007F]/.test(label), "Cue " + index + " needs a label of 1–72 characters.");
  return label.trim();
}

export function defaultSequence(project) {
  const steps = [{ id: "wall", label: "Combined wall", mode: "wall", seconds: 6 }];
  for (const device of project.devices.filter(item => item.enabled)) {
    steps.push({ id: "device-" + steps.length, label: device.name.slice(0, 60) + " output",
      mode: "native", device: device.id, seconds: 5 });
  }
  steps.push({ id: "black", label: "Blackout", mode: "black", seconds: 3 });
  return { version: 1, repeat: false, steps };
}

export function normalizeSequence(raw, project) {
  ensure(raw?.version === 1 && typeof raw.repeat === "boolean", "Choose a version 1 rehearsal sequence.");
  ensure(Array.isArray(raw.steps) && raw.steps.length >= 1 && raw.steps.length <= MAX_STEPS,
    "Define one to " + MAX_STEPS + " cues.");
  const devices = new Set(project.devices.map(item => item.id));
  const ids = new Set();
  let elapsed = 0;
  const steps = raw.steps.map((cue, index) => {
    ensure(cue && typeof cue.id === "string" && idDefinition.test(cue.id) && !ids.has(cue.id), "Cue IDs must be unique.");
    ids.add(cue.id);
    const label = cueLabel(cue.label, index + 1);
    ensure(modes.has(cue.mode), "Choose an output mode for " + label + ".");
    ensure(Number.isFinite(cue.seconds) && cue.seconds >= 1 && cue.seconds <= 30,
      "Cues must be between one and thirty seconds.");
    const requiresDevice = cue.mode === "native" || cue.mode === "solo";
    ensure(!requiresDevice || devices.has(cue.device), "Cue " + label + " selects a missing projector.");
    const start = elapsed;
    elapsed += Math.round(cue.seconds * 1000);
    return { id: cue.id, label, mode: cue.mode, device: requiresDevice ? cue.device : null,
      seconds: Math.round(cue.seconds * 1000) / 1000, start, end: elapsed };
  });
  ensure(elapsed <= MAX_SECONDS * 1000, "Keep the sequence within five minutes.");
  return { version: 1, repeat: raw.repeat, steps, duration: elapsed };
}

export function cueAt(sequence, milliseconds) {
  ensure(Number.isFinite(milliseconds) && milliseconds >= 0, "The playback time must be nonnegative.");
  const done = !sequence.repeat && milliseconds >= sequence.duration;
  const elapsed = sequence.repeat ? milliseconds % sequence.duration : Math.min(milliseconds, sequence.duration);
  const cue = done ? sequence.steps.at(-1) : sequence.steps.find(item => elapsed < item.end);
  return { cue, elapsed, relative: elapsed - cue.start, done };
}

export function saveable(plan) {
  return { version: 1, repeat: plan.repeat, steps: plan.steps.map(cue => ({
    id: cue.id, label: cue.label, mode: cue.mode, device: cue.device, seconds: cue.seconds,
  })) };
}

export class RehearsalClock {
  constructor(sequence) {
    this.plan = sequence;
    this.cursor = 0;
    this.started = null;
  }

  get playing() {
    return this.started !== null;
  }

  at(now) {
    const delta = this.playing ? Math.max(0, now - this.started) : 0;
    return cueAt(this.plan, this.cursor + delta);
  }

  play(now) {
    if (!this.playing) {
      if (this.cursor >= this.plan.duration) this.cursor = 0;
      this.started = now;
    }
    return this.at(now);
  }

  pause(now) {
    this.cursor = this.at(now).elapsed;
    this.started = null;
    return this.at(now);
  }

  seek(newTime, now) {
    this.cursor = Math.min(this.plan.duration, Math.max(0, newTime));
    if (this.playing) this.started = now;
    return this.at(now);
  }
}
