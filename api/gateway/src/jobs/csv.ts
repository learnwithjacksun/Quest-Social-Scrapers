/**
 * Flattens job results into CSV: nested objects become dotted columns
 * (author.username, stats.likes), lists of plain values are joined with " | ",
 * lists of objects (media) are written as JSON. `raw` is left out.
 */
export function flatten(value: unknown, prefix = "", out: Record<string, string> = {}): Record<string, string> {
  if (value === null || value === undefined) {
    if (prefix) out[prefix] = "";
    return out;
  }
  if (Array.isArray(value)) {
    out[prefix] = value.every((v) => v === null || typeof v !== "object")
      ? value.map((v) => (v === null ? "" : String(v))).join(" | ")
      : JSON.stringify(value);
    return out;
  }
  if (typeof value === "object") {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k === "raw") continue;
      flatten(v, prefix ? `${prefix}.${k}` : k, out);
    }
    return out;
  }
  out[prefix] = String(value);
  return out;
}

function cell(v: string): string {
  // Excel would run a leading = + - @ as a formula
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(items: unknown[]): string {
  const rows = items.map((i) => flatten(i));
  const columns: string[] = [];
  const known = new Set<string>();
  for (const row of rows) {
    for (const key of Object.keys(row)) {
      if (!known.has(key)) {
        known.add(key);
        columns.push(key);
      }
    }
  }
  const lines = [columns.map(cell).join(",")];
  for (const row of rows) lines.push(columns.map((c) => cell(row[c] ?? "")).join(","));
  return "﻿" + lines.join("\r\n") + "\r\n"; // BOM so Excel reads UTF-8
}
