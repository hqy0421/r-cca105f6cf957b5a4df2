import { readCommission } from "../project/commission.js";

const prefix = "exhibitbeam:installation:";
const SIZE_LIMIT = 250_000;

function key(identity) {
  if (!/^[0-9a-f]{64}$/.test(identity)) throw new Error("The calibration is not ready yet.");
  return prefix + identity;
}

export function writeDraft(storage, record, project) {
  const checked = readCommission(record, record.identity, project);
  const data = JSON.stringify({ date: new Date().toISOString(), record: checked });
  if (data.length > SIZE_LIMIT) throw new Error("The installation report exceeds the draft limit.");
  storage.setItem(key(checked.identity), data);
  return checked;
}

export function readDraft(storage, identity, project) {
  const data = storage.getItem(key(identity));
  if (data === null) return null;
  if (data.length > SIZE_LIMIT) throw new Error("The local draft exceeds the draft limit.");
  const parsed = JSON.parse(data);
  const date = new Date(parsed.date);
  if (!Number.isFinite(date.getTime())) throw new Error("The saved draft has an invalid date.");
  return { date, record: readCommission(parsed.record, identity, project) };
}
