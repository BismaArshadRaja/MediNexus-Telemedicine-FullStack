import crypto from "crypto";

/**
 * MongoDB persistence layer (PDF §4 / §4.2).
 *
 * The app keeps a working copy of every collection in memory (fast, synchronous business logic) and
 * writes every change through to MongoDB, one document per record, keyed by `_id`.
 * Only documents whose content changed are written. Sensitive fields are AES-256-GCM encrypted
 * before they leave the process.
 */

// Minimal structural types so the layer can be unit-tested with a fake driver.
export interface MongoCollectionLike {
  find(filter: object): { toArray(): Promise<any[]> };
  bulkWrite(ops: any[], opts?: object): Promise<unknown>;
  createIndex(spec: object, opts?: object): Promise<unknown>;
  countDocuments(filter?: object): Promise<number>;
}
export interface MongoDbLike {
  collection(name: string): MongoCollectionLike;
}

export interface DbHooks {
  encrypt: (plain: string) => string;
  decrypt: (blob: string) => string;
  isEncrypted: (s: string) => boolean;
}

// Fields that hold clinical content/files and are encrypted inside MongoDB.
const SENSITIVE_FIELDS = new Set(["file_base64", "image_base64", "extracted_text"]);

// Index definitions (PDF §4.2 "Important indexes").
const INDEXES: Record<string, Array<{ spec: Record<string, 1 | -1>; unique?: boolean }>> = {
  users: [{ spec: { email: 1 }, unique: true }, { spec: { role: 1 } }],
  consents: [{ spec: { user_id: 1, scope: 1, granted_at: -1 } }],
  appointments: [{ spec: { patient_id: 1, scheduled_time: -1 } }, { spec: { doctor_id: 1, scheduled_time: 1 } }],
  reports: [{ spec: { patient_id: 1, created_at: -1 } }, { spec: { checksum_sha256: 1 } }],
  documentChunks: [{ spec: { report_id: 1 } }, { spec: { patient_id: 1 } }],
  prescriptions: [{ spec: { patient_id: 1, created_at: -1 } }],
  imagingStudies: [{ spec: { patient_id: 1, created_at: -1 } }],
  agentRuns: [{ spec: { patient_id: 1, created_at: -1 } }],
  auditEvents: [{ spec: { actor_id: 1, created_at: -1 } }, { spec: { resource_type: 1, resource_id: 1 } }],
};

function docKey(item: any, index: number): string {
  if (item && item.id !== undefined && item.id !== null) return `id:${item.id}`;
  if (item && item.user_id !== undefined && item.user_id !== null) return `user:${item.user_id}`;
  return `h:${crypto.createHash("sha1").update(JSON.stringify(item)).digest("hex")}:${index}`;
}

function hashDoc(doc: unknown): string {
  return crypto.createHash("sha1").update(JSON.stringify(doc)).digest("hex");
}

function encryptDoc(item: any, hooks: DbHooks): any {
  const out: any = { ...item };
  for (const f of SENSITIVE_FIELDS) {
    if (typeof out[f] === "string" && out[f].length > 0 && !hooks.isEncrypted(out[f])) {
      out[f] = hooks.encrypt(out[f]);
    }
  }
  return out;
}

function decryptDoc(doc: any, hooks: DbHooks): any {
  const { _id, ...rest } = doc;
  for (const f of SENSITIVE_FIELDS) {
    if (typeof rest[f] === "string" && hooks.isEncrypted(rest[f])) rest[f] = hooks.decrypt(rest[f]);
  }
  return rest;
}

export class MongoPersistence {
  private known = new Map<string, Map<string, string>>(); // collection -> _id -> content hash
  private timer: NodeJS.Timeout | null = null;
  private syncing: Promise<void> = Promise.resolve();
  private lastSeq = -1;

  constructor(
    private db: MongoDbLike,
    private store: Record<string, any[]>,
    private getSeq: () => number,
    private setSeq: (n: number) => void,
    private hooks: DbHooks
  ) {}

  /** Loads data from MongoDB into the in-memory store. If the database is empty, seeds it from the current store. */
  async init(): Promise<{ seeded: boolean }> {
    const keys = Object.keys(this.store);
    let totalDocs = 0;
    for (const key of keys) totalDocs += await this.db.collection(key).countDocuments({});

    if (totalDocs === 0) {
      await this.syncNow(true);
      await this.createIndexes();
      return { seeded: true };
    }

    for (const key of keys) {
      const docs = await this.db.collection(key).find({}).toArray();
      const items = docs.map((d) => decryptDoc(d, this.hooks));
      this.store[key].splice(0, this.store[key].length, ...items);
      const m = new Map<string, string>();
      docs.forEach((d) => m.set(String(d._id), hashDoc(decryptDoc(d, this.hooks))));
      this.known.set(key, m);
    }
    const meta = await this.db.collection("_meta").find({ _id: "seq" }).toArray();
    if (meta[0] && typeof meta[0].value === "number" && meta[0].value > this.getSeq()) this.setSeq(meta[0].value);
    await this.createIndexes();
    return { seeded: false };
  }

  private async createIndexes() {
    for (const [col, defs] of Object.entries(INDEXES)) {
      for (const d of defs) {
        try {
          await this.db.collection(col).createIndex(d.spec, d.unique ? { unique: true } : {});
        } catch (err) {
          console.warn(`[MongoDB] index on ${col} skipped:`, (err as Error).message);
        }
      }
    }
  }

  /** Debounced write-through; call after every mutation. */
  schedule(): void {
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.syncNow();
    }, 150);
  }

  /** Writes all changed/removed documents. Calls are serialised. */
  syncNow(force = false): Promise<void> {
    this.syncing = this.syncing.then(() => this.doSync(force)).catch((err) => {
      console.warn("[MongoDB] sync error:", err);
    });
    return this.syncing;
  }

  async flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    await this.syncNow();
  }

  private async doSync(force: boolean): Promise<void> {
    for (const key of Object.keys(this.store)) {
      const prev = this.known.get(key) || new Map<string, string>();
      const next = new Map<string, string>();
      const ops: any[] = [];

      this.store[key].forEach((item, i) => {
        const id = docKey(item, i);
        const h = hashDoc(item);
        next.set(id, h);
        if (force || prev.get(id) !== h) {
          ops.push({ replaceOne: { filter: { _id: id }, replacement: encryptDoc(item, this.hooks), upsert: true } });
        }
      });
      for (const id of prev.keys()) {
        if (!next.has(id)) ops.push({ deleteOne: { filter: { _id: id } } });
      }
      if (ops.length > 0) {
        await this.db.collection(key).bulkWrite(ops, { ordered: false });
      }
      this.known.set(key, next);
    }
    const seq = this.getSeq();
    if (seq !== this.lastSeq || force) {
      await this.db.collection("_meta").bulkWrite([
        { replaceOne: { filter: { _id: "seq" }, replacement: { value: seq }, upsert: true } },
      ]);
      this.lastSeq = seq;
    }
  }
}
