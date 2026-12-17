// Per-project file system at /v1/files/*.  Files are stored under
// (user, project) on the gateway and addressed by POSIX-style paths.
// Each FileObject's `url` is a stable public address — embed it
// directly in `<img src>`, share it, persist it.
//
// The bundle's RunApps client uses `client.files` to access these
// endpoints; the underlying token must be a project-bound resource
// token (rrt_*) issued by the grant flow.

import { APIError } from "./errors.js";
import { bodyByteLength, cleanETag, type Transport } from "./transport.js";
import { isTransient, report, retryTransient, WriteTurn, type OnUploadProgress } from "./upload.js";
import type { SDKEvents } from "./events.js";
import { wrapEvents } from "./event-wrap.js";

export interface FileObject {
  path: string;
  size: number;
  content_type?: string;
  etag?: string;
  last_modified?: string;
  url: string;
}

export interface FileListResult {
  files: FileObject[];
  next_cursor?: string;
}

/** What `deleteMany` / `deleteDir` answer. */
export interface DeleteManyResult {
  /** Files deleted; 0 for a dry run. */
  deleted: number;
  /** Dry run only: how many files the same call would delete. */
  matched?: number;
  /** Dry run only: their size in bytes, all together. */
  bytes?: number;
  dry_run?: boolean;
}

export interface PutOptions {
  /** The MIME type to store; default the Blob's own, else the path extension's. */
  contentType?: string;
  /** Refuse to overwrite an existing object (gateway returns 409). */
  ifNoneMatch?: boolean;
  /**
   * Write only if the stored object still has this ETag — the one
   * `read()` / `stat()` / a previous `put()` returned. Someone else
   * having written in between makes the gateway answer 412 instead
   * of silently overwriting their version; re-read, merge, put again.
   */
  ifMatch?: string;
  /**
   * Let the write finish after the page goes away (fetch `keepalive`):
   * for a save made on `pagehide`. Browsers cap such bodies at 64 KB in
   * all, and some refuse them on cross-origin requests, so keep it for
   * small, last-moment writes.
   */
  keepalive?: boolean;
  /**
   * Called as the bytes go out, with how many of how many. In a browser;
   * elsewhere once, at the end. The count starts over when a broken
   * connection makes the upload start over.
   */
  onProgress?: OnUploadProgress;
  signal?: AbortSignal;
}

/** The bytes at a path together with the version they are. */
export interface FileRead {
  blob: Blob;
  contentType: string;
  /** Pass back as `ifMatch` to write only if nobody else has since. */
  etag?: string;
}

export interface SignOptions {
  /** How long the link stays valid, in seconds. Default 3600, at most 7 days. */
  expiresIn?: number;
  /** When true the link downloads instead of displaying inline. */
  download?: boolean;
  signal?: AbortSignal;
}

export interface ListOptions {
  prefix?: string;
  cursor?: string;
  limit?: number;
  /**
   * Shell-style pattern, post-filtered after the underlying S3 list:
   *   *      any chars except `/`
   *   **     any chars including `/`
   *   ?      single non-slash char
   *   [abc]  character class
   *
   * Examples:
   *   client.files.list({ glob: "*.png" })
   *   client.files.list({ glob: "projects/*\/assets/*.png" })
   *   client.files.list({ prefix: "projects/", glob: "**\/*.wav" })
   *
   * S3 has no native glob — the gateway extracts the longest literal
   * head of the pattern as the underlying prefix scan, then filters
   * the rest in process.  Patterns must match the WHOLE path; no
   * implicit anchoring needed.
   */
  glob?: string;
  signal?: AbortSignal;
}

export interface PutFromURLOptions {
  contentType?: string;
  ifNoneMatch?: boolean;
  ifMatch?: string;
  signal?: AbortSignal;
}

/**
 * One rule of a file token: one permission on a file, or on a folder when
 * the path ends in `/` (everything below it). `create` only makes new
 * files (an existing one answers 409); `write` also overwrites, and
 * implies read and create; `remove` deletes.
 */
export type FileTokenRule =
  | { read: string }
  | { create: string }
  | { write: string }
  | { remove: string };

export interface FileTokenOptions {
  /** Up to 8 rules. Paths are in this user's files for this app; `_public/` cannot be named. */
  rules: FileTokenRule[];
  /**
   * A server token: honoured only by this app's own server functions (a
   * route declared `"auth": "token"`, through `ctx.files`), never by a
   * browser or script that holds it. Put it in a link, and check in the
   * function what the link may do. Default false: a plain token, usable by
   * anyone who holds it at its `url`.
   */
  server?: boolean;
  /** Up to 32 characters, readable in a function as `ctx.token.label` (e.g. the link's id). */
  label?: string;
  /**
   * Seconds. A plain token lasts at most 7 days (also the default). A
   * server token may pass 0 or leave it out: it lasts until revoked.
   */
  expiresIn?: number;
  /** Requests a minute (default 120, at most 600) and at once (default 10, at most 20). */
  limits?: { perMinute?: number; concurrent?: number };
  signal?: AbortSignal;
}

export interface FileToken {
  /** The token: `t2.…`, a few hundred characters. Keep it in the signer's own files to show the link again. */
  token: string;
  /** Its id (16 hex), for `tokenStats`. */
  id: string;
  /** ISO time, or null for a server token that does not expire. */
  expires_at: string | null;
  server: boolean;
  /** `https://files.runapps.ai/f/<token>`: append `/<path>` (or `/<folder>/?list`) for a plain token. */
  url: string;
}

export interface FileTokenStats {
  calls: number;
  refused: number;
  since: string | null;
}

export type BatchOp =
  | { op: "put_url"; path: string; src_url: string; content_type?: string; if_none_match?: boolean; if_match?: string }
  | { op: "del"; path: string }
  | { op: "move"; from: string; to: string }
  | { op: "copy"; from: string; to: string }
  | { op: "exists"; path: string }
  | { op: "stat"; path: string };

export interface BatchResult {
  ok: boolean;
  error?: string;
  object?: FileObject;
  exists?: boolean;
}

function pathToURL(base: string, p: string): string {
  const trimmed = p.replace(/^\/+/, "");
  return base + "/" + trimmed.split("/").map(encodeURIComponent).join("/");
}

function blobType(body: BodyInit): string | undefined {
  return typeof Blob !== "undefined" && body instanceof Blob && body.type ? body.type : undefined;
}

interface StartedUpload {
  url: string;
  headers: Record<string, string>;
  ticket: string;
}

/** After a direct upload failed on the way, uploads go through the
 *  server for this long. */
const DIRECT_PAUSE_MS = 10 * 60_000;
/** A commit that gets no answer is asked again for this long (a restart
 *  of the server takes about ten seconds). */
const COMMIT_MS = 30_000;

export class FilesService {
  /**
   * URL prefix for every file call.
   *
   * When the client was constructed with `project`, requests go to the
   * project-scoped form — `/v1/p/<project>/files/...` — instead of the
   * bare `/v1/files/...`.
   *
   * This matters because the unscoped URL is byte-identical across apps:
   * two bundles built from the same template both read
   * `projects/index.json`, so anything keying on URL alone (starting
   * with the browser's HTTP cache, which ignores request headers and is
   * partitioned by registrable domain, not by subdomain) cannot tell
   * them apart.  Putting the project in the path makes the URL unique
   * per app.  The gateway still authorizes purely from the token and
   * rejects a scope that disagrees with it, so this is a correctness
   * measure, not a permission one.
   */
  private readonly legacyBase: string;
  private readonly project: string | undefined;
  private readonly filesBase: string | false | undefined;
  private baseCache: { fp: string; base: string } | null = null;
  /** From this size files go straight to the storage near the user; 0 =
   *  the gateway named none. */
  private directMin = 0;
  private directPausedUntil = 0;
  private basePending: Promise<string> | null = null;

  constructor(
    private readonly transport: Transport,
    project?: string,
    /** When given, every call emits request:start / end / error so the
     *  badge can show it in flight; the sync engine's own file traffic
     *  uses a service without one. */
    private readonly events?: SDKEvents,
    /** `false`: stay on the classic /v1 paths; a string: use this as the
     *  per-user base instead of asking the gateway. */
    filesBase?: string | false,
  ) {
    this.project = project;
    this.filesBase = filesBase;
    this.legacyBase = project
      ? "/v1/p/" + encodeURIComponent(project) + "/files"
      : "/v1/files";
  }

  /**
   * The URL prefix for file calls, resolved once per signed-in user.
   *
   * Newer gateways answer `GET /v1/files-base` with a per-user base on
   * the files host — `https://files.runapps.ai/u/<hash>` — so every
   * file URL is unique to its user as well as to its app, and file
   * traffic leaves the main site. The `/files` or `/p/<app>/files` tail
   * is appended here. A gateway without that endpoint, or a failure to
   * reach it, falls back to the classic path on the main base. The
   * result is cached against a fingerprint of the token: a different
   * user signing in gets their own base.
   */
  private async base(): Promise<string> {
    if (this.filesBase === false) return this.legacyBase;
    const tail = this.project ? "/p/" + encodeURIComponent(this.project) + "/files" : "/files";
    if (typeof this.filesBase === "string") return this.filesBase.replace(/\/+$/, "") + tail;
    const fp = await this.transport.tokenFingerprint();
    if (this.baseCache && this.baseCache.fp === fp) return this.baseCache.base;
    if (!this.basePending) {
      this.basePending = (async () => {
        let base = this.legacyBase;
        this.directMin = 0;
        try {
          const r = await this.transport.getJSON<{ base?: string; direct?: { min_size?: number } }>("/v1/files-base");
          this.directMin = r?.direct?.min_size ?? 0;
          if (r && typeof r.base === "string" && /^https?:\/\//i.test(r.base)) base = r.base.replace(/\/+$/, "") + tail;
        } catch {
          // Older gateway or a transient failure: the classic path still works.
        }
        this.baseCache = { fp, base };
        return base;
      })().finally(() => { this.basePending = null; });
    }
    return this.basePending;
  }

  /** Run one file call, with badge events when the service has a bus. */
  private run<T>(op: string, fn: () => Promise<T>): Promise<T> {
    return this.events ? wrapEvents(this.events, { model: op, capability: "files" }, fn) : fn();
  }

  /**
   * Upload `body` to `path`.  Returns the resulting FileObject — its
   * `url` is the stable public address for that path.
   *
   * `body` accepts anything `fetch` accepts as a request body: Blob,
   * File, ArrayBuffer, ArrayBufferView, FormData (rare here),
   * ReadableStream, or a string.
   *
   * Where the platform has storage near the user, a large file goes
   * straight there and is usable as soon as it has arrived; otherwise,
   * and whenever that fails, it goes through the platform's server. The
   * result is the same.
   */
  async put(
    path: string,
    body: BodyInit,
    opts?: PutOptions,
  ): Promise<FileObject> {
    const headers: Record<string, string> = {};
    if (opts?.ifNoneMatch) headers["If-None-Match"] = "*";
    if (opts?.ifMatch) headers["If-Match"] = `"${cleanETag(opts.ifMatch)}"`;
    const turn = this.turn(path);
    return this.run("files.put", async () => {
      const base = await this.base();
      const direct = await this.putDirect(base, path, body, turn, opts);
      if (direct) return direct;
      // Sent once: an app that saves again after a failure would otherwise
      // race its own older content.
      return this.transport.putBytes<FileObject>(pathToURL(base, path), body, {
        // A Blob knows its type; with neither, the gateway goes by the path.
        contentType: opts?.contentType ?? blobType(body),
        headers: Object.keys(headers).length ? headers : undefined,
        signal: opts?.signal,
        onProgress: opts?.onProgress,
        ...(opts?.keepalive ? { keepalive: true } : {}),
      });
    }).finally(() => turn.end());
  }

  /** This write's place among the page's writes of the same file. */
  private turn(path: string): WriteTurn {
    return new WriteTurn(this.fileName(path));
  }

  private fileName(path: string): string {
    return this.legacyBase + "/" + path.replace(/^\/+/, "");
  }

  /** A write that is sent once: earlier ones are not sent again after it. */
  private supersede(...paths: string[]): void {
    for (const p of paths) this.turn(p).end();
  }

  /** The upload straight to the storage near the user. Null when there is
   *  none for this file, or it could not be reached: the caller then
   *  sends the file through the server. A write that is refused (no
   *  balance, a condition that fails) throws, as it would there; so does
   *  one that failed after a later write of the same file had begun. */
  private async putDirect(base: string, path: string, body: BodyInit, turn: WriteTurn, opts?: PutOptions): Promise<FileObject | null> {
    if (!this.directMin || opts?.keepalive || Date.now() < this.directPausedUntil) return null;
    if (typeof body === "string" && body.length * 3 < this.directMin) return null;
    const size = bodyByteLength(body);
    if (size === undefined || size < this.directMin) return null;

    const contentType = opts?.contentType ?? blobType(body);
    const signal = opts?.signal;
    let up: StartedUpload | null;
    try {
      up = (await this.transport.postJSON<{ upload: StartedUpload | null }>(base + "/upload", {
        path: path.replace(/^\/+/, ""),
        size,
        ...(contentType ? { content_type: contentType } : {}),
        ...(opts?.ifNoneMatch ? { if_none_match: true } : {}),
        ...(opts?.ifMatch ? { if_match: cleanETag(opts.ifMatch) } : {}),
      }, { signal })).upload;
    } catch (e) {
      if (e instanceof APIError && [400, 401, 402, 403, 409, 412, 413].includes(e.statusCode)) throw e;
      if (signal?.aborted || !turn.newest()) throw e;
      return null;
    }
    if (!up) return null;

    const { url, headers, ticket } = up;
    const blob = body instanceof Blob ? body : new Blob([body as BlobPart]);
    try {
      await retryTransient(async () => {
        const resp = await this.transport.putSigned(url, blob, headers, { signal, onProgress: opts?.onProgress });
        // 409: the try before arrived and only its answer was lost. What
        // is there is checked by the commit.
        if (!resp.ok && resp.status !== 409) throw new APIError(resp.status, "error", "direct upload refused");
      }, [1000], signal, () => turn.newest());
    } catch (e) {
      if (signal?.aborted) throw e;
      this.directPausedUntil = Date.now() + DIRECT_PAUSE_MS;
      if (!turn.newest()) throw e;
      return null;
    }
    report(opts?.onProgress, size, size);
    const until = Date.now() + COMMIT_MS;
    try {
      // Sent twice it is done once, so it can be asked again.
      return await retryTransient(
        () => this.transport.postJSON<FileObject>(base + "/upload/commit", { ticket }, { signal }),
        [500, 1000, 2000, 4000, 8000], signal, () => turn.newest() && Date.now() < until);
    } catch (e) {
      if (signal?.aborted || !turn.newest()) throw e;
      // 410: the upload took longer than its ticket lasts. 422: the
      // storage does not have it after all.
      if (e instanceof APIError && (e.statusCode === 410 || e.statusCode === 422)) return null;
      if (!isTransient(e)) throw e;
      // The server cannot reach that storage, or we cannot reach the
      // server. A conditional write goes again only when it is certain
      // that the commit was not done: its own success would fail it.
      this.directPausedUntil = Date.now() + DIRECT_PAUSE_MS;
      const undone = e instanceof APIError && e.code === "store_unavailable";
      if ((opts?.ifMatch || opts?.ifNoneMatch) && !undone) throw e;
      return null;
    }
  }

  /** Convenience: upload string content with sensible content-type. */
  async putString(
    path: string,
    content: string,
    opts?: PutOptions,
  ): Promise<FileObject> {
    return this.put(path, content, {
      ...opts,
      contentType: opts?.contentType ?? "text/plain; charset=utf-8",
    });
  }

  /**
   * Download the bytes at `path` as a Blob.  Use `URL.createObjectURL`
   * to get a temporary local URL, or persist the bytes elsewhere.
   * Bundles that just need to render an asset should use the FileObject's
   * `.url` directly instead — that's a stable public URL with no token.
   */
  async get(path: string, init?: { signal?: AbortSignal }): Promise<Blob> {
    return (await this.read(path, init)).blob;
  }

  /**
   * Like `get`, but also returns the ETag of the bytes, so a later
   * `put(path, body, { ifMatch: etag })` writes only if the file is
   * still the version that was read.
   */
  async read(path: string, init?: { signal?: AbortSignal; ifNoneMatch?: string }): Promise<FileRead> {
    return this.run("files.read", () => this.readRaw(path, init));
  }

  private async readRaw(path: string, init?: { signal?: AbortSignal; ifNoneMatch?: string }): Promise<FileRead & { notModified?: boolean; serverTime?: number }> {
    const { data, contentType, etag, notModified, serverTime } = await this.transport.getRaw(pathToURL(await this.base(), path), init);
    return {
      blob: new Blob([new Uint8Array(data)], { type: contentType || "application/octet-stream" }),
      contentType,
      etag,
      ...(notModified ? { notModified: true } : {}),
      ...(serverTime !== undefined ? { serverTime } : {}),
    };
  }

  /**
   * Read a JSON file and its version in one call. A missing file is
   * `{ value: undefined, etag: undefined }`, so a first save can pass
   * `ifNoneMatch: true` and a later one `ifMatch: etag`.
   */
  async readJSON<T = unknown>(
    path: string,
    init?: { signal?: AbortSignal; ifNoneMatch?: string },
  ): Promise<{ value: T | undefined; etag?: string; notModified?: boolean; serverTime?: number }> {
    let r: FileRead & { notModified?: boolean; serverTime?: number };
    try {
      r = await this.run("files.read", () => this.readRaw(path, init));
    } catch (e) {
      if ((e as { statusCode?: number; status?: number })?.statusCode === 404 ||
          (e as { statusCode?: number; status?: number })?.status === 404) {
        return { value: undefined, etag: undefined };
      }
      throw e;
    }
    const st = r.serverTime !== undefined ? { serverTime: r.serverTime } : {};
    if (r.notModified) return { value: undefined, etag: r.etag, notModified: true, ...st };
    return { value: JSON.parse(await r.blob.text()) as T, etag: r.etag, ...st };
  }

  /** Stat: HEAD-only object metadata. */
  async stat(path: string, init?: { signal?: AbortSignal }): Promise<FileObject> {
    const { status, headers } = await this.run("files.stat", async () => this.transport.head(pathToURL(await this.base(), path), init));
    if (status === 404) {
      throw Object.assign(new Error("not found"), { status: 404 });
    }
    if (status >= 400) {
      throw Object.assign(new Error("stat failed"), { status });
    }
    const size = parseInt(headers.get("content-length") ?? "0", 10);
    return {
      path: headers.get("x-file-path") ?? path,
      size,
      content_type: headers.get("content-type") ?? undefined,
      etag: (headers.get("etag") ?? "").replace(/"/g, "") || undefined,
      url: headers.get("x-file-url") ?? "",
    };
  }

  /** Returns true iff the path resolves to an existing object. */
  async exists(path: string, init?: { signal?: AbortSignal }): Promise<boolean> {
    const { status } = await this.run("files.exists", async () => this.transport.head(pathToURL(await this.base(), path), init));
    return status >= 200 && status < 400;
  }

  /** Delete the object at `path`.  Idempotent. */
  async del(path: string, init?: { signal?: AbortSignal }): Promise<void> {
    this.supersede(path);
    await this.run("files.del", async () => this.transport.deletePath<{ ok: boolean }>(pathToURL(await this.base(), path), init));
  }

  /** List objects.  Pass an empty / omitted prefix for the root. */
  async list(opts?: ListOptions): Promise<FileListResult> {
    const params = new URLSearchParams();
    if (opts?.prefix) params.set("prefix", opts.prefix);
    if (opts?.cursor) params.set("cursor", opts.cursor);
    if (opts?.limit) params.set("limit", String(opts.limit));
    if (opts?.glob) params.set("glob", opts.glob);
    const qs = params.toString();
    return this.run("files.list", async () => this.transport.getJSON<FileListResult>(
      (await this.base()) + (qs ? "?" + qs : ""),
      opts?.signal ? { signal: opts.signal } : undefined,
    ));
  }

  /**
   * Bulk delete: removes every object whose path starts with `prefix`
   * AND (when set) matches `glob`.  Returns the count of deleted
   * objects.  A prefix is a plain string match, not a folder: "tmp"
   * also takes "tmp-old/…" and "tmp.txt" — to delete one folder use
   * `deleteDir`.  A prefix that names every file of the app ("", "/",
   * ".") is refused unless a glob says so (`glob: "**"`).
   *
   * `dryRun: true` deletes nothing and answers what the same call would
   * delete: `matched` files of `bytes` in all.
   *
   *   client.files.deleteMany({ prefix: "tmp/" })          // wipe a directory
   *   client.files.deleteMany({ glob: "**\/*.tmp" })       // wipe by pattern
   *   client.files.deleteMany({ prefix: "logs/", glob: "*.bak" })
   *   client.files.deleteMany({ prefix: "logs/", dryRun: true })  // { deleted: 0, matched, bytes }
   */
  async deleteMany(
    opts: { prefix?: string; glob?: string; dryRun?: boolean },
    init?: { signal?: AbortSignal },
  ): Promise<DeleteManyResult> {
    if (!opts.dryRun) WriteTurn.passUnder(this.fileName(opts.prefix ?? ""));
    return this.run("files.deleteMany", async () => this.transport.postJSON<DeleteManyResult>(
      (await this.base()) + "/delete",
      { prefix: opts.prefix ?? "", glob: opts.glob ?? "", ...(opts.dryRun ? { dry_run: true } : {}) },
      init,
    ));
  }

  /**
   * Deletes one folder and everything under it, and nothing beside it:
   * `deleteDir("tmp")` removes "tmp/a.txt" and "tmp/x/y.png", never
   * "tmp-old/…" or "tmp.txt".  The path is the folder's, with or without
   * the closing slash; the app's root ("", "/", ".") and a path with ".."
   * are refused before any request.  A folder that does not exist
   * deletes nothing (`deleted: 0`).  It cannot be undone: ask the user
   * first, with `dryRun: true` to say how much it is.
   *
   *   const { matched, bytes } = await client.files.deleteDir("drafts/old", { dryRun: true });
   *   if (await confirm(`Delete ${matched} files?`)) await client.files.deleteDir("drafts/old");
   */
  async deleteDir(
    path: string,
    opts: { dryRun?: boolean; signal?: AbortSignal } = {},
  ): Promise<DeleteManyResult> {
    const parts = String(path ?? "").split("/").filter((p) => p !== "" && p !== ".");
    if (parts.length === 0) {
      throw new Error('files.deleteDir: name a folder ("drafts/old"); the app\'s root cannot be deleted this way');
    }
    if (parts.includes("..")) throw new Error('files.deleteDir: the path must not contain ".."');
    return this.deleteMany(
      { prefix: parts.join("/") + "/", dryRun: opts.dryRun },
      opts.signal ? { signal: opts.signal } : undefined,
    );
  }

  /** Atomic rename (copy + delete server-side). */
  async move(from: string, to: string, init?: { signal?: AbortSignal }): Promise<FileObject> {
    this.supersede(from, to);
    return this.run("files.move", async () => this.transport.postJSON<FileObject>((await this.base()) + "/move", { from, to }, init));
  }

  /** Server-side copy. */
  async copy(from: string, to: string, init?: { signal?: AbortSignal }): Promise<FileObject> {
    this.supersede(to); // `from` stays as it is
    return this.run("files.copy", async () => this.transport.postJSON<FileObject>((await this.base()) + "/copy", { from, to }, init));
  }

  /**
   * A time-limited link to a private file that needs no token: put it in
   * `<img src>`, `<video src>` or `<a href download>`. The link is for
   * this user's copy of the file in this app; it expires after
   * `expiresIn` seconds (default one hour, at most seven days) and is
   * never cached, so it always shows the current bytes. For a permanent
   * public address use the FileObject's `url` instead.
   */
  async url(path: string, opts?: SignOptions): Promise<string> {
    const urls = await this.urls([path], opts);
    const u = urls[path];
    if (!u) throw new Error("RunApps: no signed URL returned for " + path);
    return u;
  }

  /** Signed links for several paths at once (up to 200): `{ path: url }`. */
  async urls(paths: string[], opts?: SignOptions): Promise<Record<string, string>> {
    const body: { paths: string[]; expires_in?: number } = { paths };
    if (opts?.expiresIn) body.expires_in = Math.floor(opts.expiresIn);
    const r = await this.run("files.sign", async () => this.transport.postJSON<{ urls: Record<string, string> }>(
      (await this.base()) + "/sign",
      body,
      opts?.signal ? { signal: opts.signal } : undefined,
    ));
    const out: Record<string, string> = {};
    for (const [p, u] of Object.entries(r.urls || {})) {
      out[p] = opts?.download ? u + (u.includes("?") ? "&" : "?") + "download=1" : u;
    }
    return out;
  }

  /**
   * Sign a token that lets whoever holds it reach some of this user's
   * files in this app: the paths its rules name, and nothing else. What
   * they write is stored in this user's files and counts as this user's
   * storage. Nothing is stored for the token; it ends when it expires, or
   * for every token this user signed for the app at once ("Revoke links"
   * on the RunApps home screen, or removing the app).
   *
   *   // A drop box: anyone with the link can add files, not read them.
   *   const t = await client.files.sign({ rules: [{ create: "inbox/" }], expiresIn: 86400 });
   *   // PUT `${t.url}/inbox/<name>` with the file as the body
   */
  async sign(opts: FileTokenOptions): Promise<FileToken> {
    const body: Record<string, unknown> = { rules: opts.rules };
    if (opts.server) body.server = true;
    if (opts.label) body.label = opts.label;
    if (opts.expiresIn) body.expires_in = Math.floor(opts.expiresIn);
    if (opts.limits) body.limits = { per_minute: opts.limits.perMinute, concurrent: opts.limits.concurrent };
    return this.run("files.sign", async () => this.transport.postJSON<FileToken>(
      (await this.base()) + "/sign",
      body,
      opts.signal ? { signal: opts.signal } : undefined,
    ));
  }

  /** How often a token was used and refused since the platform last started (kept in memory only). */
  async tokenStats(id: string, init?: { signal?: AbortSignal }): Promise<FileTokenStats> {
    const base = this.project ? "/v1/p/" + encodeURIComponent(this.project) + "/file-tokens/" : "/v1/file-tokens/";
    return this.transport.getJSON<FileTokenStats>(base + encodeURIComponent(id) + "/stats", init);
  }

  /**
   * Ask the gateway to fetch `srcURL` and store the body at `path`.
   * Saves a round trip vs downloading then re-uploading.  `srcURL`
   * must be a public http(s) URL (private/loopback hosts rejected).
   */
  async putFromURL(
    path: string,
    srcURL: string,
    opts?: PutFromURLOptions,
  ): Promise<FileObject> {
    this.supersede(path);
    return this.run("files.putFromURL", async () => this.transport.postJSON<FileObject>(
      (await this.base()) + "/put-url",
      {
        path,
        src_url: srcURL,
        content_type: opts?.contentType,
        if_none_match: opts?.ifNoneMatch,
        if_match: opts?.ifMatch,
      },
      opts?.signal ? { signal: opts.signal } : undefined,
    ));
  }

  /**
   * Pipeline several file ops in one round trip.  Operations execute
   * sequentially server-side; one op failing does not abort the rest.
   * Inspect each result.ok individually.
   *
   * Auto-chunks: the gateway caps a single batch at 64 ops and returns
   * 400 "too many ops" above that.  This method splits long input into
   * 30-op chunks, awaits each chunk in order, and concatenates the
   * results — so callers can hand it 1000 ops in a single call.
   * Chunks run serially (not in parallel) to preserve the
   * "operations execute in submission order" contract.
   */
  async batch(
    ops: BatchOp[],
    init?: { signal?: AbortSignal },
  ): Promise<BatchResult[]> {
    if (ops.length === 0) return [];
    return this.run("files.batch", () => this.batchRaw(ops, init));
  }

  private async batchRaw(ops: BatchOp[], init?: { signal?: AbortSignal }): Promise<BatchResult[]> {
    for (const o of ops) {
      if ("to" in o) this.supersede(o.from, o.to);
      else if (o.op === "put_url" || o.op === "del") this.supersede(o.path);
    }
    const chunkSize = 30;
    if (ops.length <= chunkSize) {
      const resp = await this.transport.postJSON<{ results: BatchResult[] }>(
        (await this.base()) + "/batch",
        { ops },
        init,
      );
      return resp.results;
    }
    const all: BatchResult[] = [];
    for (let i = 0; i < ops.length; i += chunkSize) {
      const chunk = ops.slice(i, i + chunkSize);
      const resp = await this.transport.postJSON<{ results: BatchResult[] }>(
        (await this.base()) + "/batch",
        { ops: chunk },
        init,
      );
      all.push(...resp.results);
    }
    return all;
  }
}
