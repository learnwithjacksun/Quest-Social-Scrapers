import type { AnyBulkWriteOperation, Collection } from "mongodb";

export type UsageKind = "run" | "catalog" | "unified" | "platform" | "jobs" | "media" | "download";

export interface UsageDoc {
  email: string;
  day: string; // YYYY-MM-DD (UTC)
  total: number;
  errors: number;
  /** Bytes of files downloaded through /v1/download. */
  download_bytes: number;
  by_platform: Record<string, number>;
  by_kind: Record<string, number>;
}

const today = () => new Date().toISOString().slice(0, 10);

/**
 * Counts requests per email and day. Counts collect in memory and are written
 * with one bulk $inc every few seconds, so a request never waits on the database.
 */
export class UsageRecorder {
  private buffer = new Map<string, Omit<UsageDoc, "email" | "day"> & { email: string; day: string }>();
  private timer: NodeJS.Timeout | undefined;

  constructor(private readonly col: Collection<UsageDoc>, private readonly flushMs = 10_000) {}

  start() {
    this.timer = setInterval(() => void this.flush().catch(() => {}), this.flushMs);
    this.timer.unref();
  }

  async stop() {
    clearInterval(this.timer);
    await this.flush().catch(() => {});
  }

  record(email: string, kind: UsageKind, platform: string | undefined, error: boolean) {
    const day = today();
    const k = `${email}\n${day}`;
    let row = this.buffer.get(k);
    if (!row) {
      row = { email, day, total: 0, errors: 0, download_bytes: 0, by_platform: {}, by_kind: {} };
      this.buffer.set(k, row);
    }
    row.total += 1;
    if (error) row.errors += 1;
    row.by_kind[kind] = (row.by_kind[kind] ?? 0) + 1;
    if (platform) {
      for (const p of platform.split(",")) row.by_platform[p] = (row.by_platform[p] ?? 0) + 1;
    }
  }

  /** One finished (or failed) download, with the bytes actually sent. */
  recordDownload(email: string, platform: string, bytes: number, error: boolean) {
    this.record(email, "download", platform, error);
    this.buffer.get(`${email}\n${today()}`)!.download_bytes += bytes;
  }

  async flush() {
    if (this.buffer.size === 0) return;
    const rows = [...this.buffer.values()];
    this.buffer.clear();
    const ops: AnyBulkWriteOperation<UsageDoc>[] = rows.map((r) => {
      const inc: Record<string, number> = { total: r.total, errors: r.errors, download_bytes: r.download_bytes };
      for (const [p, n] of Object.entries(r.by_platform)) inc[`by_platform.${p}`] = n;
      for (const [k, n] of Object.entries(r.by_kind)) inc[`by_kind.${k}`] = n;
      return { updateOne: { filter: { email: r.email, day: r.day }, update: { $inc: inc }, upsert: true } };
    });
    try {
      await this.col.bulkWrite(ops, { ordered: false });
    } catch (err) {
      // put the counts back so they are written next time
      for (const r of rows) {
        const k = `${r.email}\n${r.day}`;
        const cur = this.buffer.get(k);
        if (!cur) this.buffer.set(k, r);
        else {
          cur.total += r.total;
          cur.errors += r.errors;
          cur.download_bytes += r.download_bytes;
          for (const [p, n] of Object.entries(r.by_platform)) cur.by_platform[p] = (cur.by_platform[p] ?? 0) + n;
          for (const [kk, n] of Object.entries(r.by_kind)) cur.by_kind[kk] = (cur.by_kind[kk] ?? 0) + n;
        }
      }
      throw err;
    }
  }

  /** Totals for the last `days` days (today included). */
  async summary(email: string, days = 30) {
    await this.flush().catch(() => {});
    const since = new Date(Date.now() - (days - 1) * 86_400_000).toISOString().slice(0, 10);
    const docs = await this.col.find({ email, day: { $gte: since } }, { projection: { _id: 0 } }).sort({ day: 1 }).toArray();
    const sum = (pick: (d: UsageDoc) => Record<string, number>) => {
      const out: Record<string, number> = {};
      for (const d of docs) for (const [k, n] of Object.entries(pick(d) ?? {})) out[k] = (out[k] ?? 0) + n;
      return out;
    };
    const t = docs.find((d) => d.day === today());
    const files = (d: UsageDoc | undefined) => d?.by_kind?.download ?? 0;
    return {
      downloads: {
        today: { files: files(t), bytes: t?.download_bytes ?? 0 },
        [`last_${days}_days`]: {
          files: docs.reduce((n, d) => n + files(d), 0),
          bytes: docs.reduce((n, d) => n + (d.download_bytes ?? 0), 0),
        },
      },
      today: { requests: t?.total ?? 0, errors: t?.errors ?? 0 },
      [`last_${days}_days`]: {
        requests: docs.reduce((n, d) => n + d.total, 0),
        errors: docs.reduce((n, d) => n + d.errors, 0),
      },
      by_platform: sum((d) => d.by_platform),
      by_kind: sum((d) => d.by_kind),
      by_day: docs.map((d) => ({ day: d.day, requests: d.total, errors: d.errors })),
    };
  }
}
