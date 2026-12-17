import { type Transport } from "./transport.js";
import { type OnUploadProgress } from "./upload.js";
import type { SDKEvents } from "./events.js";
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
export type FileTokenRule = {
    read: string;
} | {
    create: string;
} | {
    write: string;
} | {
    remove: string;
};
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
    limits?: {
        perMinute?: number;
        concurrent?: number;
    };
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
export type BatchOp = {
    op: "put_url";
    path: string;
    src_url: string;
    content_type?: string;
    if_none_match?: boolean;
    if_match?: string;
} | {
    op: "del";
    path: string;
} | {
    op: "move";
    from: string;
    to: string;
} | {
    op: "copy";
    from: string;
    to: string;
} | {
    op: "exists";
    path: string;
} | {
    op: "stat";
    path: string;
};
export interface BatchResult {
    ok: boolean;
    error?: string;
    object?: FileObject;
    exists?: boolean;
}
export declare class FilesService {
    private readonly transport;
    /** When given, every call emits request:start / end / error so the
     *  badge can show it in flight; the sync engine's own file traffic
     *  uses a service without one. */
    private readonly events?;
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
    private readonly legacyBase;
    private readonly project;
    private readonly filesBase;
    private baseCache;
    /** From this size files go straight to the storage near the user; 0 =
     *  the gateway named none. */
    private directMin;
    private directPausedUntil;
    private basePending;
    constructor(transport: Transport, project?: string, 
    /** When given, every call emits request:start / end / error so the
     *  badge can show it in flight; the sync engine's own file traffic
     *  uses a service without one. */
    events?: SDKEvents | undefined, 
    /** `false`: stay on the classic /v1 paths; a string: use this as the
     *  per-user base instead of asking the gateway. */
    filesBase?: string | false);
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
    private base;
    /** Run one file call, with badge events when the service has a bus. */
    private run;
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
    put(path: string, body: BodyInit, opts?: PutOptions): Promise<FileObject>;
    /** This write's place among the page's writes of the same file. */
    private turn;
    private fileName;
    /** A write that is sent once: earlier ones are not sent again after it. */
    private supersede;
    /** The upload straight to the storage near the user. Null when there is
     *  none for this file, or it could not be reached: the caller then
     *  sends the file through the server. A write that is refused (no
     *  balance, a condition that fails) throws, as it would there; so does
     *  one that failed after a later write of the same file had begun. */
    private putDirect;
    /** Convenience: upload string content with sensible content-type. */
    putString(path: string, content: string, opts?: PutOptions): Promise<FileObject>;
    /**
     * Download the bytes at `path` as a Blob.  Use `URL.createObjectURL`
     * to get a temporary local URL, or persist the bytes elsewhere.
     * Bundles that just need to render an asset should use the FileObject's
     * `.url` directly instead — that's a stable public URL with no token.
     */
    get(path: string, init?: {
        signal?: AbortSignal;
    }): Promise<Blob>;
    /**
     * Like `get`, but also returns the ETag of the bytes, so a later
     * `put(path, body, { ifMatch: etag })` writes only if the file is
     * still the version that was read.
     */
    read(path: string, init?: {
        signal?: AbortSignal;
        ifNoneMatch?: string;
    }): Promise<FileRead>;
    private readRaw;
    /**
     * Read a JSON file and its version in one call. A missing file is
     * `{ value: undefined, etag: undefined }`, so a first save can pass
     * `ifNoneMatch: true` and a later one `ifMatch: etag`.
     */
    readJSON<T = unknown>(path: string, init?: {
        signal?: AbortSignal;
        ifNoneMatch?: string;
    }): Promise<{
        value: T | undefined;
        etag?: string;
        notModified?: boolean;
        serverTime?: number;
    }>;
    /** Stat: HEAD-only object metadata. */
    stat(path: string, init?: {
        signal?: AbortSignal;
    }): Promise<FileObject>;
    /** Returns true iff the path resolves to an existing object. */
    exists(path: string, init?: {
        signal?: AbortSignal;
    }): Promise<boolean>;
    /** Delete the object at `path`.  Idempotent. */
    del(path: string, init?: {
        signal?: AbortSignal;
    }): Promise<void>;
    /** List objects.  Pass an empty / omitted prefix for the root. */
    list(opts?: ListOptions): Promise<FileListResult>;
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
    deleteMany(opts: {
        prefix?: string;
        glob?: string;
        dryRun?: boolean;
    }, init?: {
        signal?: AbortSignal;
    }): Promise<DeleteManyResult>;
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
    deleteDir(path: string, opts?: {
        dryRun?: boolean;
        signal?: AbortSignal;
    }): Promise<DeleteManyResult>;
    /** Atomic rename (copy + delete server-side). */
    move(from: string, to: string, init?: {
        signal?: AbortSignal;
    }): Promise<FileObject>;
    /** Server-side copy. */
    copy(from: string, to: string, init?: {
        signal?: AbortSignal;
    }): Promise<FileObject>;
    /**
     * A time-limited link to a private file that needs no token: put it in
     * `<img src>`, `<video src>` or `<a href download>`. The link is for
     * this user's copy of the file in this app; it expires after
     * `expiresIn` seconds (default one hour, at most seven days) and is
     * never cached, so it always shows the current bytes. For a permanent
     * public address use the FileObject's `url` instead.
     */
    url(path: string, opts?: SignOptions): Promise<string>;
    /** Signed links for several paths at once (up to 200): `{ path: url }`. */
    urls(paths: string[], opts?: SignOptions): Promise<Record<string, string>>;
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
    sign(opts: FileTokenOptions): Promise<FileToken>;
    /** How often a token was used and refused since the platform last started (kept in memory only). */
    tokenStats(id: string, init?: {
        signal?: AbortSignal;
    }): Promise<FileTokenStats>;
    /**
     * Ask the gateway to fetch `srcURL` and store the body at `path`.
     * Saves a round trip vs downloading then re-uploading.  `srcURL`
     * must be a public http(s) URL (private/loopback hosts rejected).
     */
    putFromURL(path: string, srcURL: string, opts?: PutFromURLOptions): Promise<FileObject>;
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
    batch(ops: BatchOp[], init?: {
        signal?: AbortSignal;
    }): Promise<BatchResult[]>;
    private batchRaw;
}
//# sourceMappingURL=files.d.ts.map