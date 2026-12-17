"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

// src/index.ts
var src_exports = {};
__export(src_exports, {
  APIError: () => APIError,
  ActivityTracker: () => ActivityTracker,
  AppsService: () => AppsService,
  AssetsService: () => AssetsService,
  BrowserAuth: () => BrowserAuth,
  Client: () => RunApps,
  FilesRemote: () => FilesRemote,
  KeepAwake: () => KeepAwake,
  ProblemRecorder: () => ProblemRecorder,
  RealtimeSession: () => RealtimeSession,
  ReportService: () => ReportService,
  RunApps: () => RunApps,
  RunJobs: () => RunApps,
  SDKEvents: () => SDKEvents,
  SDK_VERSION: () => SDK_VERSION,
  ServerFunctionError: () => ServerFunctionError,
  ServerRun: () => ServerRun,
  ServerService: () => ServerService,
  ServerTools: () => ServerTools,
  SharedService: () => SharedService,
  SyncEngine: () => SyncEngine,
  ToolsService: () => ToolsService,
  WebService: () => WebService,
  acceptsField: () => acceptsField,
  acceptsModality: () => acceptsModality,
  allowedValuesFor: () => allowedValuesFor,
  appOriginFrom: () => appOriginFrom,
  appSlugOf: () => appSlugOf,
  assistantMessage: () => assistantMessage,
  audioPart: () => audioPart,
  base64ToBytes: () => base64ToBytes2,
  bytesToBase64: () => bytesToBase64,
  citation: () => citation,
  decodeHandoff: () => decodeHandoff,
  decodeMediaUrl: () => decodeMediaUrl,
  defaultModel: () => defaultModel,
  defaultVoice: () => defaultVoice,
  describeRules: () => describeRules,
  encodeHandoff: () => encodeHandoff,
  encodeImageUrl: () => encodeImageUrl,
  estimateCost: () => estimateCost,
  fillOrder: () => fillOrder,
  fitContext: () => fitContext,
  float32FromPCM16: () => float32FromPCM16,
  getOptionsSchema: () => getOptionsSchema,
  hasCapabilityTag: () => hasCapabilityTag,
  imagePart: () => imagePart,
  inputModes: () => inputModes,
  installIndexedDBHook: () => installIndexedDBHook,
  isAppOrigin: () => isAppOrigin,
  isFilesURL: () => isFilesURL,
  mediaSlots: () => mediaSlots,
  newRequestId: () => newRequestId,
  parseHandoffPayload: () => parseHandoffPayload,
  parseJSONLoose: () => parseJSONLoose,
  pcm16FromFloat32: () => pcm16FromFloat32,
  pickMode: () => pickMode,
  placeMedia: () => placeMedia,
  placedFields: () => placedFields,
  reasoningEffort: () => reasoningEffort,
  requiresField: () => requiresField,
  slotModel: () => slotModel,
  supportsInstructText: () => supportsInstructText,
  supportsVoiceClone: () => supportsVoiceClone,
  systemMessage: () => systemMessage,
  textPart: () => textPart,
  toolResultMessage: () => toolResultMessage,
  unitCostRange: () => unitCostRange,
  userMessage: () => userMessage,
  userMessageParts: () => userMessageParts,
  validateRequest: () => validateRequest,
  videoPart: () => videoPart,
  withoutQueries: () => withoutQueries
});
module.exports = __toCommonJS(src_exports);

// src/errors.ts
var APIError = class extends Error {
  constructor(statusCode, type, message, code, retryAfter) {
    super(`runapps: ${statusCode} ${type}: ${message}`);
    __publicField(this, "statusCode");
    __publicField(this, "type");
    /** The body's machine-readable `code` when it has one, e.g. "busy",
     *  "feature_not_enabled" (assets.verify). */
    __publicField(this, "code");
    /** Seconds to wait before retrying, from a 429's `retry_after` or
     *  `Retry-After`. */
    __publicField(this, "retryAfter");
    /** Set when polling an async job gave up on this error: the job may
     *  still be running (and billed) on the gateway, so resume polling it
     *  by this id (`getAsyncStatus`, `video.wait`). Network errors thrown
     *  by a poll carry it too. */
    __publicField(this, "jobId");
    this.name = "APIError";
    this.statusCode = statusCode;
    this.type = type;
    if (code !== void 0) this.code = code;
    if (retryAfter !== void 0) this.retryAfter = retryAfter;
  }
};

// src/upload.ts
var STALL_MS = 3e4;
var ANSWER_MS = 12e4;
function canReportUpload() {
  return typeof XMLHttpRequest !== "undefined";
}
function abortError(signal) {
  return signal?.reason ?? new DOMException("The operation was aborted.", "AbortError");
}
function xhrPut(url, init, onProgress, stall = false) {
  return new Promise((resolve, reject) => {
    if (init.signal?.aborted) return reject(abortError(init.signal));
    const xhr = new XMLHttpRequest();
    let timer;
    const watch = (ms) => {
      if (!stall) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        finish();
        xhr.abort();
        reject(new TypeError("upload stalled"));
      }, ms);
    };
    const onAbort = () => {
      finish();
      xhr.abort();
      reject(abortError(init.signal));
    };
    const finish = () => {
      clearTimeout(timer);
      init.signal?.removeEventListener("abort", onAbort);
    };
    xhr.open("PUT", url);
    for (const [k, v] of Object.entries(init.headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => {
      watch(STALL_MS);
      report(onProgress, e.loaded, e.total);
    };
    xhr.upload.onload = () => watch(ANSWER_MS);
    xhr.onload = () => {
      finish();
      const headers = new Headers();
      for (const line of xhr.getAllResponseHeaders().trim().split(/[\r\n]+/)) {
        const i = line.indexOf(":");
        if (i > 0) headers.append(line.slice(0, i).trim(), line.slice(i + 1).trim());
      }
      const empty = xhr.status === 204 || xhr.status === 205 || xhr.status === 304;
      resolve(new Response(empty ? null : xhr.responseText, { status: xhr.status, statusText: xhr.statusText, headers }));
    };
    xhr.onerror = () => {
      finish();
      reject(new TypeError("Failed to fetch"));
    };
    init.signal?.addEventListener("abort", onAbort, { once: true });
    watch(STALL_MS);
    xhr.send(init.body);
  });
}
function report(cb, loaded, total) {
  if (!cb) return;
  try {
    cb({ loaded, total });
  } catch (e) {
    console.error("[runapps] onProgress threw", e);
  }
}
function isTransient(e) {
  if (e instanceof APIError) return e.statusCode === 502 || e.statusCode === 503 || e.statusCode === 504;
  return e instanceof TypeError;
}
async function retryTransient(fn, waits, signal, goOn = () => true) {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= waits.length || signal?.aborted || !isTransient(e)) throw e;
      await new Promise((resolve, reject) => {
        const onAbort = () => {
          clearTimeout(t);
          reject(abortError(signal));
        };
        const t = setTimeout(() => {
          signal?.removeEventListener("abort", onAbort);
          resolve();
        }, waits[i]);
        signal?.addEventListener("abort", onAbort, { once: true });
      });
      if (!goOn()) throw e;
    }
  }
}
var latest = /* @__PURE__ */ new Map();
var turns = 0;
var WriteTurn = class {
  constructor(file) {
    __publicField(this, "file", file);
    __publicField(this, "n", ++turns);
    latest.set(file, this.n);
  }
  /** No later write of the file has begun. */
  newest() {
    return latest.get(this.file) === this.n;
  }
  end() {
    if (this.newest()) latest.delete(this.file);
  }
  /** Every file whose name begins with `prefix` was written or removed. */
  static passUnder(prefix) {
    for (const f of latest.keys()) if (f.startsWith(prefix)) latest.delete(f);
  }
};

// src/transport.ts
var Transport = class {
  constructor(opts) {
    __publicField(this, "baseURL");
    __publicField(this, "apiKey");
    __publicField(this, "apiKeyResolver");
    __publicField(this, "onUnauthorized");
    __publicField(this, "peekToken");
    __publicField(this, "fetchImpl");
    __publicField(this, "nativeFetch");
    if (!opts.apiKey && !opts.apiKeyResolver) {
      throw new Error(
        "RunApps: pass either `apiKey` or `apiKeyResolver` when constructing the client"
      );
    }
    this.baseURL = opts.baseURL.replace(/\/+$/, "");
    this.apiKey = opts.apiKey;
    this.apiKeyResolver = opts.apiKeyResolver;
    this.onUnauthorized = opts.onUnauthorized;
    this.peekToken = opts.peekToken;
    this.fetchImpl = opts.fetchImpl ?? fetch.bind(globalThis);
    this.nativeFetch = !opts.fetchImpl;
  }
  /** Absolute URLs pass through; paths are joined to the base. The files
   *  service uses this to send file calls to the files host. */
  resolve(path) {
    return /^https?:\/\//i.test(path) ? path : this.baseURL + path;
  }
  /** A short, non-secret fingerprint of the current token, so a service
   *  can notice that the signed-in user changed and drop per-user state
   *  (the files base is derived from the user). */
  async tokenFingerprint() {
    const t = await this.resolveToken();
    if (!t) return "";
    let h = 0;
    for (let i = 0; i < t.length; i++) h = h * 31 + t.charCodeAt(i) | 0;
    return (h >>> 0).toString(36) + ":" + t.length;
  }
  /** Resolve the bearer token for the next request. */
  async resolveToken() {
    if (this.apiKeyResolver) return await this.apiKeyResolver();
    return this.apiKey ?? "";
  }
  /** The current bearer token, for connections fetch can't make (WebSocket). */
  bearerToken() {
    return this.resolveToken();
  }
  /**
   * Wrap a fetch call with single-attempt 401 retry.  `build` produces a
   * fresh RequestInit each call (so headers can re-resolve a fresh token,
   * and bodies can be re-streamed for retry).  On 401, invokes
   * `onUnauthorized()` (giving the caller a chance to invalidate cached
   * auth state) then retries once with a fresh init.  No retry if
   * `onUnauthorized` is absent or already retried.
   *
   * Requests do not set `cache`: whose answer it is lives in the
   * Authorization header, and the gateway marks every such answer
   * `no-store` or `Vary: Authorization`, so the browser keeps none for
   * someone else. Asking for `no-store` here as well (until 0.35) also
   * made Chrome forget its CORS preflights: every request of an app on
   * its own address then cost two round trips.
   */
  async fetchWithAuthRetry(path, build, send = this.fetchImpl) {
    const url = this.resolve(path);
    let resp = await send(url, await build());
    if (resp.status !== 401 || !this.onUnauthorized) return resp;
    try {
      await this.onUnauthorized();
    } catch {
      return resp;
    }
    resp = await send(url, await build());
    return resp;
  }
  /** POST JSON body; parse JSON response. */
  async postJSON(path, body, init) {
    const resp = await this.fetchWithAuthRetry(path, async () => ({
      method: "POST",
      headers: await this.jsonHeaders(),
      body: JSON.stringify(body),
      signal: init?.signal
    }));
    if (!resp.ok) {
      throw await this.parseError(resp);
    }
    return await resp.json();
  }
  /** GET path; parse JSON response. */
  async getJSON(path, init) {
    const resp = await this.fetchWithAuthRetry(path, async () => ({
      method: "GET",
      headers: await this.authHeaders(),
      signal: init?.signal
    }));
    if (!resp.ok) {
      throw await this.parseError(resp);
    }
    return await resp.json();
  }
  /** GET a public path: no Authorization header, so it never fetches a
   *  token — in browser sign-in mode that would send a signed-out user to
   *  the sign-in page just to read the model catalogue. */
  async getPublicJSON(path, init) {
    let token;
    if (init?.withHeldToken) {
      try {
        token = this.peekToken ? this.peekToken() : this.apiKey;
      } catch {
        token = null;
      }
    }
    const resp = await this.fetchImpl(this.resolve(path), {
      method: "GET",
      ...token ? { headers: { Authorization: `Bearer ${token}` } } : {},
      ...init?.signal ? { signal: init.signal } : {}
    });
    if (!resp.ok) {
      throw await this.parseError(resp);
    }
    return await resp.json();
  }
  /**
   * A request with the caller's token whose answer comes back as it is,
   * whatever its status: for callers that read the body of an error too
   * (server functions answer a failed call with its details). A 401 is
   * retried once after `onUnauthorized`, like every authorised request.
   */
  async fetchAuthed(path, init = {}) {
    return this.fetchWithAuthRetry(path, async () => ({
      method: init.method ?? "GET",
      headers: { ...init.headers ?? {}, ...await this.authHeaders() },
      ...init.body != null ? { body: init.body } : {},
      ...init.signal ? { signal: init.signal } : {}
    }));
  }
  /** The token the client already holds, or null: never starts a sign-in. */
  heldToken() {
    try {
      return (this.peekToken ? this.peekToken() : this.apiKey) ?? null;
    } catch {
      return null;
    }
  }
  /** The API error a failed response describes. */
  errorOf(resp) {
    return this.parseError(resp);
  }
  /** GET path; return raw bytes + content-type (for video/audio downloads)
   *  and the ETag of those bytes, when the server sends one. */
  async getRaw(path, init) {
    const resp = await this.fetchWithAuthRetry(path, async () => {
      const headers = await this.authHeaders();
      if (init?.ifNoneMatch) headers["If-None-Match"] = `"${cleanETag(init.ifNoneMatch)}"`;
      return { method: "GET", headers, signal: init?.signal };
    });
    const serverTime = parseServerDate(resp.headers.get("date"));
    if (resp.status === 304) {
      const etag2 = cleanETag(resp.headers.get("etag")) || init?.ifNoneMatch;
      return { data: new Uint8Array(0), contentType: "", etag: etag2, notModified: true, serverTime };
    }
    if (!resp.ok) {
      throw await this.parseError(resp);
    }
    const buf = new Uint8Array(await resp.arrayBuffer());
    const contentType = resp.headers.get("content-type") ?? "";
    const etag = cleanETag(resp.headers.get("etag")) || void 0;
    return { data: buf, contentType, etag, serverTime };
  }
  /**
   * GET with no credentials, for what is public: it sends no Authorization,
   * so it neither needs a sign-in nor starts one, and is left to the
   * browser's HTTP cache (unlike the calls above, which never store).
   */
  async fetchPublic(url, init) {
    const resp = await this.fetchImpl(url, { method: "GET", ...init?.signal ? { signal: init.signal } : {} });
    if (!resp.ok) throw await this.parseError(resp);
    return resp;
  }
  /** POST a multipart/form-data body. Used by audio.transcribe and image.edit. */
  async postMultipart(path, form, init) {
    const resp = await this.fetchWithAuthRetry(path, async () => ({
      method: "POST",
      headers: await this.authHeaders(),
      // do NOT set Content-Type — fetch sets it with boundary
      body: form,
      signal: init?.signal
    }));
    if (!resp.ok) {
      throw await this.parseError(resp);
    }
    return await resp.json();
  }
  /**
   * POST JSON body; return the raw streaming Response. Used by chat
   * streaming. Caller is responsible for consuming the SSE body.
   */
  async postJSONStream(path, body, init) {
    const resp = await this.fetchWithAuthRetry(path, async () => ({
      method: "POST",
      headers: {
        ...await this.jsonHeaders(),
        "Accept-Encoding": "identity"
        // SSE lines arrive immediately, no gzip
      },
      body: JSON.stringify(body),
      signal: init?.signal
    }));
    if (!resp.ok) {
      throw await this.parseError(resp);
    }
    return resp;
  }
  /** PUT raw bytes with caller-supplied content type and headers. */
  async putBytes(path, body, opts) {
    const send = opts?.onProgress && this.nativeFetch && canReportUpload() && !isStream(body) ? (url, init) => xhrPut(url, { headers: init.headers, body, signal: init.signal }, opts.onProgress) : void 0;
    const resp = await this.fetchWithAuthRetry(path, async () => {
      const headers = {
        ...await this.authHeaders(),
        "Content-Type": opts?.contentType ?? "application/octet-stream"
      };
      const size = bodyByteLength(body);
      if (size !== void 0) headers["X-Content-Length"] = String(size);
      if (opts?.headers) Object.assign(headers, opts.headers);
      return {
        method: "PUT",
        headers,
        body,
        signal: opts?.signal,
        ...opts?.keepalive ? { keepalive: true } : {}
      };
    }, send);
    if (!resp.ok) throw await this.parseError(resp);
    const total = opts?.onProgress ? bodyByteLength(body) : void 0;
    if (total !== void 0) report(opts?.onProgress, total, total);
    if (opts?.parse === "none") return void 0;
    return await resp.json();
  }
  /** PUT to a signed address somewhere else: no credential of ours goes
   *  with it. A connection that stops moving is given up on. */
  async putSigned(url, blob, headers, opts) {
    if (this.nativeFetch && canReportUpload()) {
      return xhrPut(url, { headers, body: blob, signal: opts?.signal }, opts?.onProgress, true);
    }
    return this.fetchImpl(url, { method: "PUT", headers, body: blob, ...opts?.signal ? { signal: opts.signal } : {} });
  }
  /** DELETE path; parse JSON response (or no body). */
  async deletePath(path, init) {
    const resp = await this.fetchWithAuthRetry(path, async () => ({
      method: "DELETE",
      headers: await this.authHeaders(),
      signal: init?.signal
    }));
    if (!resp.ok) throw await this.parseError(resp);
    if (init?.parse === "none") return void 0;
    return await resp.json();
  }
  /** HEAD path; surface status + selected response headers.  Used by
   *  exists / stat where the body would just be an opaque blob. */
  async head(path, init) {
    const resp = await this.fetchWithAuthRetry(path, async () => ({
      method: "HEAD",
      headers: await this.authHeaders(),
      signal: init?.signal
    }));
    return { status: resp.status, headers: resp.headers };
  }
  async jsonHeaders() {
    return {
      "Content-Type": "application/json",
      Authorization: `Bearer ${await this.resolveToken()}`
    };
  }
  async authHeaders() {
    return { Authorization: `Bearer ${await this.resolveToken()}` };
  }
  async parseError(resp) {
    const text2 = await resp.text();
    let type = "error";
    let message = text2 || resp.statusText;
    let code;
    let retryAfter;
    try {
      const parsed = JSON.parse(text2);
      if (parsed.type) type = parsed.type;
      if (parsed.message) message = parsed.message;
      else if (typeof parsed.error === "string" && parsed.error) message = parsed.error;
      if (typeof parsed.code === "string") code = parsed.code;
      if (typeof parsed.retry_after === "number") retryAfter = parsed.retry_after;
    } catch {
    }
    const header = Number(resp.headers.get("Retry-After"));
    if (retryAfter === void 0 && header > 0) retryAfter = header;
    return new APIError(resp.status, type, message, code, retryAfter);
  }
};
function cleanETag(raw) {
  return (raw ?? "").trim().replace(/^W\//i, "").replace(/"/g, "");
}
function parseServerDate(h) {
  if (!h) return void 0;
  const t = Date.parse(h);
  return Number.isNaN(t) ? void 0 : t;
}
function isStream(body) {
  return typeof ReadableStream !== "undefined" && body instanceof ReadableStream;
}
function bodyByteLength(body) {
  if (typeof body === "string") {
    return typeof TextEncoder !== "undefined" ? new TextEncoder().encode(body).byteLength : void 0;
  }
  if (typeof Blob !== "undefined" && body instanceof Blob) return body.size;
  if (body instanceof ArrayBuffer) return body.byteLength;
  if (ArrayBuffer.isView(body)) return body.byteLength;
  return void 0;
}

// src/events.ts
var SDKEvents = class {
  constructor() {
    __publicField(this, "handlers", /* @__PURE__ */ new Map());
  }
  /**
   * Subscribe to an event. Returns a disposer; calling the disposer
   * removes the subscription. Multiple subscriptions to the same
   * event are supported.
   */
  on(name, handler) {
    let set = this.handlers.get(name);
    if (!set) {
      set = /* @__PURE__ */ new Set();
      this.handlers.set(name, set);
    }
    const wrapped = handler;
    set.add(wrapped);
    return () => {
      this.handlers.get(name)?.delete(wrapped);
    };
  }
  /**
   * Fire an event. Handlers run synchronously in subscription order.
   * Throws inside one handler don't prevent the others from running —
   * the bus catches and logs (console.error) so a buggy listener can't
   * take down the rest of the UI.
   */
  emit(name, payload) {
    const set = this.handlers.get(name);
    if (!set || set.size === 0) return;
    for (const h of set) {
      try {
        h(payload);
      } catch (err) {
        console.error("[runapps sdk] event listener for", name, "threw:", err);
      }
    }
  }
  /** Drop all subscriptions. Tests call this between cases. */
  clear() {
    this.handlers.clear();
  }
};
function newRequestId() {
  return "req_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
}

// src/event-wrap.ts
var DEFAULT_MODEL_LABEL = "default model";
function modelLabel(meta, reported) {
  return meta.model || reported || DEFAULT_MODEL_LABEL;
}
async function wrapEvents(events, meta, fn, extractEnd) {
  const id = newRequestId();
  const startedAt = Date.now();
  events.emit("request:start", {
    id,
    model: modelLabel(meta),
    capability: meta.capability,
    startedAt,
    streaming: false
  });
  try {
    const result = await fn();
    const info = extractEnd ? extractEnd(result) : {};
    events.emit("request:end", {
      id,
      model: modelLabel(meta, info.model),
      capability: meta.capability,
      latencyMs: Date.now() - startedAt,
      totalTokens: info.totalTokens ?? 0,
      ...info.costUSD !== void 0 && { costUSD: info.costUSD },
      ...info.finishReason !== void 0 && { finishReason: info.finishReason }
    });
    return result;
  } catch (err) {
    const e = err;
    events.emit("request:error", {
      id,
      model: modelLabel(meta),
      capability: meta.capability,
      latencyMs: Date.now() - startedAt,
      error: e,
      ...typeof e.statusCode === "number" && { statusCode: e.statusCode }
    });
    throw err;
  }
}
function estimateTokens(text2) {
  if (!text2) return 0;
  return Math.max(1, Math.round(text2.length / 4));
}
async function* wrapStream(events, meta, source, extractDelta) {
  const id = newRequestId();
  const startedAt = Date.now();
  events.emit("request:start", {
    id,
    model: modelLabel(meta),
    capability: meta.capability,
    startedAt,
    streaming: true
  });
  let reportedModel;
  let totalTokens = 0;
  let lastUsageTokens;
  let costUSD;
  let finishReason;
  try {
    for await (const chunk of source()) {
      const info = extractDelta(chunk);
      if (info.model) reportedModel = info.model;
      if (info.deltaText) {
        const delta = estimateTokens(info.deltaText);
        totalTokens += delta;
        events.emit("request:streamDelta", {
          id,
          deltaTokens: delta,
          totalTokens
        });
      }
      if (info.completionTokens !== void 0) lastUsageTokens = info.completionTokens;
      if (info.costUSD !== void 0) costUSD = info.costUSD;
      if (info.finishReason !== void 0) finishReason = info.finishReason;
      yield chunk;
    }
    events.emit("request:end", {
      id,
      model: modelLabel(meta, reportedModel),
      capability: meta.capability,
      latencyMs: Date.now() - startedAt,
      // Prefer the exact upstream count over our heuristic when it
      // arrived in the final chunk.
      totalTokens: lastUsageTokens ?? totalTokens,
      ...costUSD !== void 0 && { costUSD },
      ...finishReason !== void 0 && { finishReason }
    });
  } catch (err) {
    const e = err;
    events.emit("request:error", {
      id,
      model: modelLabel(meta, reportedModel),
      capability: meta.capability,
      latencyMs: Date.now() - startedAt,
      error: e,
      ...typeof e.statusCode === "number" && { statusCode: e.statusCode }
    });
    throw err;
  }
}

// src/chat.ts
var ServerTools = {
  WebSearch: "web_search",
  WebFetch: "web_fetch",
  TwitterSearch: "twitter_search"
};
var userMessage = (content) => ({ role: "user", content });
var systemMessage = (content) => ({ role: "system", content });
var assistantMessage = (content) => ({ role: "assistant", content });
var toolResultMessage = (toolCallId, content) => ({ role: "tool", tool_call_id: toolCallId, content });
var userMessageParts = (...parts) => ({ role: "user", content: parts });
var textPart = (text2) => ({ type: "text", text: text2 });
var imagePart = (url, detail) => ({
  type: "image_url",
  image_url: detail ? { url, detail } : { url }
});
var videoPart = (url) => ({
  type: "video_url",
  video_url: { url }
});
var audioPart = (url) => ({
  type: "audio_url",
  audio_url: { url }
});
var ChatService = class {
  constructor(transport, events, tools) {
    __publicField(this, "transport", transport);
    __publicField(this, "events", events);
    __publicField(this, "tools", tools);
  }
  /**
   * Create a chat completion (non-streaming).
   *
   * Streaming is forced off — pass `stream()` instead for incremental output.
   * With `platformTools`, the platform tool rounds run first (see there).
   */
  async create(params, init) {
    if (params.platformTools) return this.createWithTools(params, init);
    return this.createOnce(stripLoopOptions(params), init);
  }
  async createOnce(params, init) {
    const body = { ...params, stream: false };
    return wrapEvents(
      this.events,
      { model: params.model, capability: "text" },
      () => this.transport.postJSON(
        "/v1/chat/completions",
        body,
        init
      ),
      (r) => ({
        model: r.model,
        totalTokens: r.usage?.completion_tokens,
        costUSD: r.usage?.total_cost,
        finishReason: r.choices?.[0]?.finish_reason
      })
    );
  }
  /**
   * Create a streaming chat completion. Returns an async iterator over
   * `ChatCompletionChunk`. The final chunk carries `usage` (token / cost
   * totals) — `stream_options.include_usage` is set automatically.
   *
   * ```ts
   * let cost = 0;
   * for await (const chunk of client.chat.stream({ ... })) {
   *   for (const c of chunk.choices) process.stdout.write(c.delta.content ?? "");
   *   if (chunk.usage) cost = chunk.usage.total_cost;
   * }
   * ```
   *
   * Also fires `request:streamDelta` on `client.events` for each chunk
   * that carried text — drives the badge's tokens/sec rate display.
   */
  async *stream(params, init) {
    if (params.platformTools) {
      yield* this.streamWithTools(params, init);
      return;
    }
    yield* this.streamOnce(stripLoopOptions(params), init);
  }
  async *streamOnce(params, init) {
    const body = {
      ...params,
      stream: true,
      stream_options: params.stream_options ?? { include_usage: true }
    };
    const sourceGen = async function* () {
      const resp = await this.transport.postJSONStream(
        "/v1/chat/completions",
        body,
        init
      );
      if (!resp.body) {
        throw new Error("runapps: streaming response had no body");
      }
      yield* parseSSE(resp.body, init?.signal);
    }.bind(this);
    yield* wrapStream(
      this.events,
      { model: params.model, capability: "text" },
      sourceGen,
      (chunk) => ({
        model: chunk.model,
        deltaText: chunk.choices?.[0]?.delta?.content ?? "",
        completionTokens: chunk.usage?.completion_tokens,
        costUSD: chunk.usage?.total_cost,
        finishReason: chunk.choices?.[0]?.finish_reason ?? void 0
      })
    );
  }
  /** The tools offered and the loop's settings, for `platformTools`. */
  async toolSetup(params, signal) {
    if (!this.tools) throw new Error("runapps: platformTools needs a client with tools");
    const own = new Set((params.tools ?? []).map((t) => t.function.name));
    const offered = (await this.tools.definitions(params.platformTools ?? true, signal ? { signal } : {})).filter((d) => !own.has(d.function.name));
    return {
      offered,
      names: new Set(offered.map((d) => d.function.name)),
      rounds: Math.max(0, params.maxToolRounds ?? DEFAULT_TOOL_ROUNDS),
      base: stripLoopOptions(params)
    };
  }
  /** One round's request: the platform tools beside the caller's, none called on the last round. */
  roundParams(base, offered, messages, last) {
    const p = { ...base, messages, tools: [...base.tools ?? [], ...offered] };
    if (!p.tools.length) delete p.tools;
    if (last && p.tools) p.tool_choice = "none";
    return p;
  }
  async createWithTools(params, init) {
    const { offered, names, rounds, base } = await this.toolSetup(params, init?.signal);
    const messages = [...base.messages];
    const transcript = [];
    const total = new UsageSum();
    for (let round = 0; ; round++) {
      const completion = await this.createOnce(this.roundParams(base, offered, messages, round >= rounds), init);
      total.add(completion.usage);
      const msg = completion.choices[0]?.message;
      const reply = msg ? assistantTurn(msg) : null;
      if (reply) transcript.push(reply);
      const calls = msg?.tool_calls ?? [];
      const platform = calls.filter((c) => names.has(c.function.name));
      if (!platform.length || round >= rounds) {
        return { ...completion, usage: total.usage(), transcript };
      }
      messages.push(reply);
      const results = await this.tools.runCalls(platform, { onToolCall: total.counting(params.onToolCall), signal: init?.signal });
      messages.push(...results);
      transcript.push(...results);
      if (platform.length < calls.length) return { ...completion, usage: total.usage(), transcript };
    }
  }
  async *streamWithTools(params, init) {
    const { offered, names, rounds, base } = await this.toolSetup(params, init?.signal);
    const messages = [...base.messages];
    const transcript = [];
    const total = new UsageSum();
    let last;
    for (let round = 0; ; round++) {
      let content = "";
      let reasoning = "";
      const calls = /* @__PURE__ */ new Map();
      for await (const chunk of this.streamOnce(this.roundParams(base, offered, messages, round >= rounds), init)) {
        last = chunk;
        if (chunk.usage) total.add(chunk.usage);
        const choice2 = chunk.choices?.[0];
        if (!choice2) continue;
        const d = choice2.delta ?? {};
        content += d.content ?? "";
        reasoning += d.reasoning_content ?? d.reasoning ?? "";
        let ownDeltas = d.tool_calls;
        if (d.tool_calls?.length) {
          ownDeltas = [];
          for (const tc of d.tool_calls) {
            const i = tc.index ?? 0;
            const acc = calls.get(i) ?? { id: "", name: "", args: "" };
            if (tc.id) acc.id = tc.id;
            if (tc.function?.name) acc.name += tc.function.name;
            if (tc.function?.arguments) acc.args += tc.function.arguments;
            calls.set(i, acc);
            if (!names.has(acc.name)) ownDeltas.push(tc);
          }
        }
        const platformOnly = [...calls.values()].every((c) => names.has(c.name));
        const finish = choice2.finish_reason;
        const hideFinish = !!finish && calls.size > 0 && platformOnly && round < rounds;
        if (!d.content && !d.reasoning_content && !d.reasoning && !ownDeltas?.length && !(finish && !hideFinish) && !d.role) continue;
        const delta = { ...d };
        if (ownDeltas?.length) delta.tool_calls = ownDeltas;
        else delete delta.tool_calls;
        yield { ...chunk, usage: void 0, choices: [{ ...choice2, delta, finish_reason: hideFinish ? null : finish }] };
      }
      const all = [...calls.entries()].sort((a, b) => a[0] - b[0]).map(([, c]) => ({ id: c.id, type: "function", function: { name: c.name, arguments: c.args } }));
      const reply = { role: "assistant", content: content || null };
      if (all.length) reply.tool_calls = all;
      if (reasoning) reply.reasoning_content = reasoning;
      transcript.push(reply);
      const platform = all.filter((c) => names.has(c.function.name));
      if (!platform.length || round >= rounds) break;
      messages.push(reply);
      const results = await this.tools.runCalls(platform, { onToolCall: total.counting(params.onToolCall), signal: init?.signal });
      messages.push(...results);
      transcript.push(...results);
      if (platform.length < all.length) break;
    }
    yield {
      id: last?.id ?? "",
      object: "chat.completion.chunk",
      created: last?.created ?? Math.floor(Date.now() / 1e3),
      model: last?.model ?? params.model ?? "",
      choices: [],
      usage: total.usage(),
      transcript
    };
  }
  /**
   * A completion whose answer is a JSON value matching `schema`: asks for
   * it with `response_format: json_schema` and parses the reply, also
   * when a model wraps it in a code fence or adds a trailing comma.
   * Returns the parsed value with the completion it came from.
   */
  async structured(params, schema, init) {
    const completion = await this.create(
      {
        ...params,
        stream: false,
        response_format: {
          type: "json_schema",
          json_schema: { name: init?.name ?? "result", schema, strict: true }
        }
      },
      init
    );
    const text2 = completion.choices[0]?.message.content ?? "";
    const value = parseJSONLoose(typeof text2 === "string" ? text2 : "");
    if (value === void 0) {
      throw new Error(`runapps: the model's reply is not JSON: ${String(text2).slice(0, 200)}`);
    }
    return { value, completion };
  }
};
var DEFAULT_TOOL_ROUNDS = 8;
function stripLoopOptions(params) {
  const { platformTools: _p, onToolCall: _o, maxToolRounds: _m, ...rest } = params;
  return rest;
}
function assistantTurn(msg) {
  const out = { role: "assistant", content: msg.content ?? null };
  if (msg.tool_calls?.length) out.tool_calls = msg.tool_calls.map((c) => ({ id: c.id, type: "function", function: { name: c.function.name, arguments: c.function.arguments ?? "" } }));
  const reasoning = msg.reasoning_content ?? msg.reasoning;
  if (reasoning) out.reasoning_content = reasoning;
  return out;
}
var UsageSum = class {
  constructor() {
    __publicField(this, "u", { total_cost: 0 });
    __publicField(this, "tools", /* @__PURE__ */ new Map());
    /** The platform tools' cost, which no round's `total_cost` includes. */
    __publicField(this, "extra", 0);
  }
  add(u) {
    if (!u) return;
    this.u.total_cost += u.total_cost ?? 0;
    for (const k of ["prompt_tokens", "completion_tokens", "total_tokens"]) {
      if (typeof u[k] === "number") this.u[k] = (this.u[k] ?? 0) + u[k];
    }
    for (const t of u.tool_costs ?? []) this.bump(t.name, t.count, t.cost);
  }
  /** Wraps onToolCall so each finished call's cost is counted. */
  counting(fn) {
    return (ev) => {
      if (ev.status === "done") {
        this.bump(ev.name, 1, ev.cost ?? 0);
        this.extra += ev.cost ?? 0;
      }
      fn?.(ev);
    };
  }
  bump(name, count, cost) {
    const t = this.tools.get(name) ?? { count: 0, cost: 0 };
    t.count += count;
    t.cost += cost;
    this.tools.set(name, t);
  }
  usage() {
    const out = { ...this.u, total_cost: this.u.total_cost + this.extra };
    if (this.tools.size) out.tool_costs = [...this.tools.entries()].map(([name, t]) => ({ name, count: t.count, cost: t.cost }));
    return out;
  }
};
function parseJSONLoose(text2) {
  if (typeof text2 !== "string") return void 0;
  const attempts = [];
  const trimmed = text2.trim();
  attempts.push(trimmed);
  const fence = /```(?:json|JSON|javascript|js)?\s*\n?([\s\S]*?)```/.exec(trimmed);
  if (fence?.[1]) attempts.push(fence[1].trim());
  const first = trimmed.search(/[[{]/);
  if (first >= 0) {
    const open = trimmed[first];
    const close = open === "{" ? "}" : "]";
    const last = trimmed.lastIndexOf(close);
    if (last > first) attempts.push(trimmed.slice(first, last + 1));
  }
  for (const a of attempts) {
    for (const candidate of [a, repairJSON(a)]) {
      try {
        return JSON.parse(candidate);
      } catch {
      }
    }
  }
  return void 0;
}
function repairJSON(s) {
  let out = "";
  let inStr = false;
  let quote = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inStr) {
      if (c === "\\") {
        out += c + (s[i + 1] ?? "");
        i++;
        continue;
      }
      if (c === quote) {
        inStr = false;
        out += '"';
        continue;
      }
      if (c === '"') {
        out += '\\"';
        continue;
      }
      out += c;
      continue;
    }
    if (c === '"' || c === "\u201C" || c === "\u201D") {
      inStr = true;
      quote = c === '"' ? '"' : c === "\u201C" ? "\u201D" : "\u201C";
      out += '"';
      continue;
    }
    if (c === "'") {
      inStr = true;
      quote = "'";
      out += '"';
      continue;
    }
    if (c === "/" && s[i + 1] === "/") {
      while (i < s.length && s[i] !== "\n") i++;
      continue;
    }
    if (c === "/" && s[i + 1] === "*") {
      const end = s.indexOf("*/", i + 2);
      i = end < 0 ? s.length : end + 1;
      continue;
    }
    out += c;
  }
  return out.replace(/,\s*([}\]])/g, "$1");
}
function textReader(body) {
  if (typeof body.readAllText === "function") {
    let sent = false;
    return {
      async read() {
        if (sent) return { done: true, value: "" };
        sent = true;
        return { done: false, value: await body.readAllText() };
      },
      cancel: () => body.cancel(),
      releaseLock: () => void 0
    };
  }
  const decoder = new TextDecoder();
  const reader = body.getReader();
  return {
    async read() {
      const { value, done: done2 } = await reader.read();
      return { done: done2, value: done2 ? "" : decoder.decode(value, { stream: true }) };
    },
    cancel: () => reader.cancel(),
    releaseLock: () => reader.releaseLock()
  };
}
async function* parseSSE(body, signal) {
  const reader = textReader(body);
  let buffer = "";
  let finished = false;
  const aborted = new Promise((_, reject) => {
    if (!signal) return;
    const fail = () => reject(signal.reason instanceof Error ? signal.reason : new DOMException("The operation was aborted.", "AbortError"));
    if (signal.aborted) fail();
    else signal.addEventListener("abort", fail, { once: true });
  });
  aborted.catch(() => void 0);
  try {
    while (true) {
      const { value, done: done2 } = signal ? await Promise.race([reader.read(), aborted]) : await reader.read();
      if (done2) {
        finished = true;
        break;
      }
      const lines = (buffer + value).split("\n");
      buffer = lines.pop();
      for (const raw of lines) {
        const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
        if (!line.startsWith("data: ")) continue;
        const data = line.slice(6).trim();
        if (data === "[DONE]") {
          finished = true;
          return;
        }
        if (!data) continue;
        let parsed;
        try {
          parsed = JSON.parse(data);
        } catch (e) {
          throw new Error(
            `runapps: decode stream chunk: ${e.message}`
          );
        }
        const err = parsed.error;
        if (err) {
          throw new APIError(
            err.code ?? 0,
            err.type ?? "upstream_error",
            err.message ?? data
          );
        }
        yield parsed;
      }
    }
  } finally {
    if (!finished) {
      try {
        await reader.cancel();
      } catch {
      }
    }
    reader.releaseLock();
  }
}

// src/apps.ts
var SLUG = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;
var ID = /^[A-Za-z0-9_-]{8,64}$/;
var MAX_FILES = 20;
var HASH_PARAM = "runapps_handoff";
var INBOX_PREFIX = "runapps_inbox:";
var INBOX_CHANNEL = "runapps_inbox";
var INBOX_PATH = "/__runapps/handoff.html";
var KEEP_MS = 7 * 24 * 3600 * 1e3;
var SEND_LINK_SECONDS = 7 * 24 * 3600;
var SWEEP_KEY = "runapps_handoff_sweep";
var SWEEP_EVERY_MS = 24 * 3600 * 1e3;
function encodeHandoff(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function decodeHandoff(s) {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - b64.length % 4) % 4));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}
function appSlugOf(hostname) {
  const m = /^([a-z0-9-]+)\.(runapps\.dev|localhost)$/i.exec(hostname);
  return m && SLUG.test(m[1].toLowerCase()) ? m[1].toLowerCase() : "";
}
function appOriginFrom(pageOrigin, slug) {
  const u = new URL(pageOrigin);
  if (/\.localhost$/i.test(u.hostname) || u.hostname === "localhost") {
    return `http://${slug}.localhost${u.port ? ":" + u.port : ":8080"}`;
  }
  return `https://${slug}.runapps.dev`;
}
function isAppOrigin(origin) {
  return /^https:\/\/[a-z0-9-]+\.runapps\.dev$/.test(origin) || /^http:\/\/[a-z0-9-]+\.localhost(:\d+)?$/.test(origin);
}
function isFilesURL(url, local) {
  if (/^https:\/\/files\.runapps\.ai\/(f|s)\/[^\s]+$/.test(url)) return true;
  return local && /^http:\/\/localhost(:\d+)?\/(f|s)\/[^\s]+$/.test(url);
}
function cleanFiles(files, local) {
  if (!Array.isArray(files) || files.length === 0 || files.length > MAX_FILES) return null;
  const out = [];
  for (const f of files) {
    if (!f || typeof f !== "object") return null;
    const { url, name, type, size } = f;
    if (typeof url !== "string" || !isFilesURL(url, local)) return null;
    const safeName = typeof name === "string" ? name.replace(/[\\/\u0000-\u001f]/g, "_").slice(0, 200) : "";
    out.push({
      url,
      name: safeName || "file",
      type: typeof type === "string" ? type.slice(0, 120) : "",
      ...typeof size === "number" && size >= 0 ? { size } : {}
    });
  }
  return out;
}
function parseHandoffPayload(raw, local) {
  if (!raw || typeof raw !== "object") return null;
  const p = raw;
  if (p.v !== 2 || typeof p.id !== "string" || !ID.test(p.id)) return null;
  if (typeof p.from !== "string" || !SLUG.test(p.from)) return null;
  const action = p.action === "open" ? "open" : p.action === "edit" ? "edit" : null;
  if (!action) return null;
  const files = cleanFiles(p.files, local);
  if (!files) return null;
  return { v: 2, id: p.id, from: p.from, action, files };
}
function newId() {
  const b = new Uint8Array(12);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}
var offeredBlobs = /* @__PURE__ */ new WeakSet();
var SEND_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex:none"><path d="M14.5 21.7a.5.5 0 0 0 .9 0l6.6-19.2a.5.5 0 0 0-.6-.6L2.2 8.5a.5.5 0 0 0 0 .9l8 3.2a2 2 0 0 1 1.1 1.1z"/><path d="m21.9 2.1-10.9 11"/></svg>';
var EXT_TYPES = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  svg: "image/svg+xml",
  avif: "image/avif",
  bmp: "image/bmp",
  tif: "image/tiff",
  tiff: "image/tiff",
  psd: "image/vnd.adobe.photoshop",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
  flac: "audio/flac",
  aiff: "audio/aiff",
  mid: "audio/midi",
  midi: "audio/midi",
  pdf: "application/pdf",
  csv: "text/csv",
  tsv: "text/tab-separated-values",
  txt: "text/plain",
  md: "text/markdown",
  html: "text/html",
  json: "application/json",
  zip: "application/zip",
  ics: "text/calendar",
  vcf: "text/vcard",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
  dxf: "application/dxf",
  step: "model/step",
  stp: "model/step",
  stl: "model/stl",
  glb: "model/gltf-binary",
  gltf: "model/gltf+json"
};
function typeOf(blob, name) {
  const t = (blob.type || "").split(";")[0].trim();
  if (t && t !== "application/octet-stream") return t;
  return EXT_TYPES[/\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? ""] ?? t;
}
function lsGet(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function lsSet(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
  }
}
function lsDel(key) {
  try {
    localStorage.removeItem(key);
  } catch {
  }
}
function lsKeys(prefix) {
  const out = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(prefix)) out.push(k);
    }
  } catch {
  }
  return out;
}
var AppsService = class {
  constructor(transport, files, project, signedIn) {
    __publicField(this, "transport", transport);
    __publicField(this, "files", files);
    __publicField(this, "project", project);
    __publicField(this, "signedIn", signedIn);
    __publicField(this, "local");
    __publicField(this, "handlers", []);
    __publicField(this, "delivering", /* @__PURE__ */ new Set());
    __publicField(this, "listening", false);
    __publicField(this, "watchingDownloads", false);
    this.local = typeof location !== "undefined" && /\.localhost$/i.test(location.hostname);
    if (typeof localStorage !== "undefined") {
      this.prune();
      if (lsGet(SWEEP_KEY) !== null) setTimeout(() => void this.sweepSent(), 1e4);
    }
  }
  /** This app's slug: its host's subdomain, else the `project` option. */
  get self() {
    const fromHost = typeof location !== "undefined" ? appSlugOf(location.hostname) : "";
    return fromHost || this.project || "";
  }
  /**
   * The apps that take a file type, as their bundles declare, in library
   * order and the page's language; this app is left out. Signed in, the
   * list also has the unlisted apps the user has.
   */
  async receivers(opts) {
    const q = new URLSearchParams({ type: opts.type });
    if (opts.action) q.set("action", opts.action);
    const lang = typeof document !== "undefined" ? document.documentElement.lang || navigator.language || "" : "";
    if (/^zh/i.test(lang)) q.set("lang", "zh");
    const path = "/v1/apps/receivers?" + q.toString();
    const init = opts.signal ? { signal: opts.signal } : void 0;
    const r = this.signedIn() ? await this.transport.getJSON(path, init) : await this.transport.getPublicJSON(path, init);
    const self = this.self;
    return (r.data || []).filter((a) => a.slug !== self);
  }
  /**
   * Send files to another app. Call it straight from the click that asks
   * for it: the app's inbox opens in a new tab (that needs the user
   * gesture), so the window is opened first and pointed at the inbox once
   * the links are signed. If the app is already open in a tab, that tab
   * takes the files and the new tab says so; otherwise the new tab becomes
   * the app.
   */
  async send(to, opts) {
    if (!SLUG.test(to)) throw new Error("RunApps: send: not an app slug: " + to);
    if (!opts.files?.length || opts.files.length > MAX_FILES) throw new Error(`RunApps: send: 1\u2013${MAX_FILES} files`);
    const id = newId();
    const win = openBlank("_blank");
    try {
      const files = await this.prepare(id, opts.files);
      const payload = { v: 2, id, from: this.self || "app", action: opts.action ?? "edit", files };
      const q = new URLSearchParams();
      const lang = document.documentElement.lang || "";
      if (/^(zh|en)/i.test(lang)) q.set("lang", lang.slice(0, 2).toLowerCase());
      const target = appOriginFrom(location.origin, to) + INBOX_PATH + (q.toString() ? "?" + q : "") + "#" + HASH_PARAM + "=" + encodeHandoff(payload);
      await navigateOrOpen(win, target, "_blank");
      return { id };
    } catch (e) {
      try {
        win?.close();
      } catch {
      }
      throw e;
    }
  }
  /**
   * Receive what other apps send this one: each handoff once, whether it
   * arrives now (in this tab or, with the app open in several tabs, in one
   * of them) or arrived while the app was closed. Nothing is taken without
   * the app saying so: with `confirm: true` the SDK asks the user first;
   * otherwise the handler decides, and may answer "later" (the user put it
   * off: offered again at the next start) or "pass" (not here: another
   * tab may take it). A handoff leaves the inbox once a handler is done
   * with it; a handler that throws leaves it for later too.
   */
  onReceive(handler, opts = {}) {
    const fn = opts.confirm ? async (h) => {
      const choice2 = await confirmReceive(h);
      if (choice2 === "later") return "later";
      if (choice2 === "ignore") return void 0;
      return handler(h);
    } : handler;
    this.handlers.push(fn);
    this.listen();
    if (typeof localStorage !== "undefined") {
      queueMicrotask(() => {
        for (const k of lsKeys(INBOX_PREFIX)) void this.deliver(k.slice(INBOX_PREFIX.length), true);
      });
    }
    return () => {
      this.handlers = this.handlers.filter((h) => h !== fn);
    };
  }
  /**
   * The standard "Send to…" button, for an app's export panel (next to its
   * Download / Save buttons) — every app puts the same control in the same
   * kind of place. It lists the apps that take `type`, stays hidden when
   * there are none, and sends from the click (a new tab opens there).
   * `files` may be a function, read at click time, for a panel whose file
   * changes; it must return synchronously (the click must not await).
   * Pass `className` to look like the app's own buttons.
   */
  sendButton(opts) {
    const zh = /^zh/i.test(document.documentElement.lang || navigator.language || "");
    if (Array.isArray(opts.files)) {
      for (const f of opts.files) if ("blob" in f) offeredBlobs.add(f.blob);
    }
    const wrap = document.createElement("span");
    wrap.style.cssText = "position:relative;display:none";
    wrap.hidden = true;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = opts.className ?? "";
    btn.setAttribute("aria-haspopup", "menu");
    if (!opts.className) btn.style.cssText = "font:inherit;padding:6px 12px;border-radius:8px;border:1px solid rgba(127,127,127,.35);background:transparent;color:inherit;cursor:pointer";
    btn.style.display = "inline-flex";
    btn.style.alignItems = "center";
    btn.style.gap = "6px";
    if (opts.icon !== false) btn.insertAdjacentHTML("beforeend", SEND_ICON);
    btn.append(opts.label ?? (zh ? "\u53D1\u9001\u5230\u2026" : "Send to\u2026"));
    wrap.append(btn);
    let apps = [];
    void this.receivers({ type: opts.type.split(";")[0] }).then((list) => {
      apps = list;
      wrap.hidden = list.length === 0;
      wrap.style.display = list.length ? "inline-flex" : "none";
    }).catch(() => {
    });
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!apps.length) return;
      showSendMenu(btn, apps, zh, (app, action) => {
        const files = typeof opts.files === "function" ? opts.files() : opts.files;
        this.send(app.slug, { files, action: opts.action ?? action }).then(() => opts.onSent?.(app), (err) => {
          if (opts.onError) opts.onError(err);
          else console.warn("RunApps: send failed", err);
        });
      });
    });
    return wrap;
  }
  /**
   * After the app downloads a file (an export, a "Save to device"), offer
   * to send it on: a small card in the corner — "<file> · Send to… · ×" —
   * the same in every app, shown only when some app takes the file's type
   * and not for a file the app already shows a sendButton for. It notices
   * downloads made the usual way (a link with `download` to a blob: or
   * data: URL, clicked or dispatched), so an app needs only this call.
   */
  watchDownloads() {
    if (this.watchingDownloads || typeof window === "undefined" || typeof HTMLAnchorElement === "undefined") return;
    this.watchingDownloads = true;
    const blobs = /* @__PURE__ */ new Map();
    const create = URL.createObjectURL.bind(URL);
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (obj) => {
      const u = create(obj);
      if (obj instanceof Blob) blobs.set(u, obj);
      return u;
    };
    URL.revokeObjectURL = (u) => {
      setTimeout(() => blobs.delete(u), 6e4);
      revoke(u);
    };
    const seen = /* @__PURE__ */ new WeakSet();
    const offer = (a) => {
      const name = a.download;
      if (!name || !a.href) return;
      const fromBlob = blobs.get(a.href);
      const got = fromBlob ? Promise.resolve(fromBlob) : a.href.startsWith("data:") ? fetch(a.href).then((r) => r.blob()) : null;
      void got?.then((blob) => {
        if (seen.has(blob)) return;
        seen.add(blob);
        this.offer(blob, name);
      }).catch(() => {
      });
    };
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function() {
      offer(this);
      return click.call(this);
    };
    const dispatch = EventTarget.prototype.dispatchEvent;
    HTMLAnchorElement.prototype.dispatchEvent = function(ev) {
      if (ev.type === "click") offer(this);
      return dispatch.call(this, ev);
    };
    document.addEventListener("click", (e) => {
      const a = e.target?.closest?.("a[download]");
      if (a && !e.isTrusted) return;
      if (a) offer(a);
    }, true);
  }
  /**
   * Offer to send a file the app just made — saved to the user's storage,
   * say, rather than downloaded: the same corner card watchDownloads shows
   * after a download ("Exported <file> · Send to… · ×"), only when some
   * app takes the type, and not for a file a sendButton already offers.
   * Call it once the export has succeeded.
   */
  offer(blob, name) {
    if (typeof document === "undefined" || offeredBlobs.has(blob)) return;
    const type = typeOf(blob, name);
    if (!type) return;
    const button = this.sendButton({ type, files: [{ blob, name, type }], onSent: () => close() });
    const zh = /^zh/i.test(document.documentElement.lang || navigator.language || "");
    document.querySelector("[data-runapps-sendcard]")?.remove();
    const card = document.createElement("div");
    card.setAttribute("data-runapps-sendcard", "");
    card.setAttribute("role", "status");
    card.style.cssText = [
      "position:fixed",
      "right:16px",
      "bottom:16px",
      "z-index:2147483646",
      "display:none",
      "align-items:center",
      "gap:10px",
      "max-width:min(420px,calc(100vw - 32px))",
      "padding:10px 10px 10px 14px",
      "border-radius:12px",
      "border:1px solid rgba(127,127,127,.3)",
      "box-shadow:0 10px 30px rgba(0,0,0,.2)",
      "color-scheme:light dark",
      "background:Canvas",
      "color:CanvasText",
      "font:13px/1.4 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif"
    ].join(";");
    card.hidden = true;
    const label = document.createElement("span");
    label.style.cssText = "min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;opacity:.85";
    label.textContent = (zh ? "\u5DF2\u5BFC\u51FA " : "Exported ") + name;
    const x = document.createElement("button");
    x.type = "button";
    x.textContent = "\xD7";
    x.setAttribute("aria-label", zh ? "\u5173\u95ED" : "Close");
    x.style.cssText = "border:0;background:none;color:inherit;font:18px/1 inherit;cursor:pointer;opacity:.6;padding:2px 6px";
    x.addEventListener("click", () => close());
    card.append(label, button, x);
    const host = [...document.querySelectorAll("dialog[open]")].filter((d) => {
      try {
        return d.matches(":modal");
      } catch {
        return false;
      }
    }).pop() || document.body;
    host.append(card);
    const reveal = new MutationObserver(() => {
      if (!button.hidden) {
        card.hidden = false;
        card.style.display = "flex";
        reveal.disconnect();
      }
    });
    reveal.observe(button, { attributes: true, attributeFilter: ["hidden"] });
    const timer = setTimeout(() => close(), 2e4);
    function close() {
      clearTimeout(timer);
      reveal.disconnect();
      card.remove();
    }
  }
  /** Removes a handoff from the inbox without taking it. */
  dismiss(id) {
    lsDel(INBOX_PREFIX + id);
  }
  /** Handoffs waiting for this app (sent while it was closed, or not yet
   *  taken), without taking them. An app checks it at start, to skip its
   *  start screen or last document when it was opened to receive files. */
  waiting() {
    const out = [];
    for (const k of lsKeys(INBOX_PREFIX)) {
      try {
        const p = parseHandoffPayload(JSON.parse(lsGet(k) || "null")?.payload, this.local);
        if (p) out.push({ id: p.id, from: p.from, action: p.action, files: p.files });
      } catch {
      }
    }
    return out;
  }
  /** Hears the inbox page (BroadcastChannel) and other tabs (storage). */
  listen() {
    if (this.listening || typeof window === "undefined" || typeof window.addEventListener !== "function") return;
    this.listening = true;
    window.addEventListener("storage", (e) => {
      if (e.key && e.key.startsWith(INBOX_PREFIX) && e.newValue) void this.deliver(e.key.slice(INBOX_PREFIX.length));
    });
    if (typeof BroadcastChannel === "function") {
      const ch = new BroadcastChannel(INBOX_CHANNEL);
      ch.onmessage = (e) => {
        const d = e.data;
        if (d?.type !== "new" || typeof d.id !== "string" || !this.handlers.length) return;
        ch.postMessage({ type: "here", id: d.id });
        void this.deliver(d.id);
      };
    }
  }
  /**
   * Hands one inbox entry to the handlers. Every open tab hears of it, so
   * tabs take turns under a lock named after the handoff (Web Locks,
   * shared by the origin's tabs): the one holding it reads the entry again
   * — another tab may have taken it — and only a tab whose handlers all
   * succeed removes it.
   */
  async deliver(id, sweep = false) {
    if (!this.handlers.length || this.delivering.has(id) || !lsGet(INBOX_PREFIX + id)) return;
    this.delivering.add(id);
    try {
      await withLock(INBOX_PREFIX + id, () => this.deliverLocked(id, sweep));
    } finally {
      this.delivering.delete(id);
    }
  }
  /** `sweep`: the start-up pass, which also offers what was put off;
   *  live arrivals skip it, so "Later" in one tab is not asked in the
   *  next one. */
  async deliverLocked(id, sweep) {
    const raw = lsGet(INBOX_PREFIX + id);
    if (!raw) return;
    let entry = null;
    let p = null;
    try {
      entry = JSON.parse(raw);
      p = parseHandoffPayload(entry?.payload, this.local);
    } catch {
      p = null;
    }
    if (!p || p.id !== id || !entry) {
      lsDel(INBOX_PREFIX + id);
      return;
    }
    if (entry.deferred_at && !sweep) return;
    const h = this.received(p);
    try {
      for (const fn of this.handlers) {
        const answer2 = await fn(h);
        if (answer2 === "later") {
          lsSet(INBOX_PREFIX + id, JSON.stringify({ ...entry, deferred_at: Date.now() }));
          return;
        }
        if (answer2 === "pass") return;
      }
      lsDel(INBOX_PREFIX + id);
    } catch (e) {
      console.warn("RunApps: a handler could not take the files another app sent; kept for later", e);
    }
  }
  received(p) {
    const svc = this;
    const file = (i) => {
      const f = p.files[i];
      if (!f) throw new Error("RunApps: no sent file " + i);
      return f;
    };
    return {
      id: p.id,
      from: p.from,
      action: p.action,
      files: p.files,
      importTo(path, index = 0) {
        return svc.files.putFromURL(path, file(index).url);
      },
      async blob(index = 0) {
        const r = await fetch(file(index).url);
        if (!r.ok) throw new Error(`RunApps: sent file ${index}: HTTP ${r.status}`);
        return r.blob();
      },
      async fromApp() {
        try {
          const r = await svc.transport.getPublicJSON("/api/projects/" + p.from);
          return { name: r.data?.name || p.from, icon_url: r.data?.icon_url || "" };
        } catch {
          return { name: p.from, icon_url: "" };
        }
      }
    };
  }
  /** Drops inbox entries older than a week. */
  prune() {
    const cutoff = Date.now() - KEEP_MS;
    for (const k of lsKeys(INBOX_PREFIX)) {
      try {
        if ((JSON.parse(lsGet(k) || "{}").received_at ?? 0) < cutoff) lsDel(k);
      } catch {
        lsDel(k);
      }
    }
  }
  /**
   * Deletes what earlier sends stored under handoff/ once its link has
   * expired: the receiving app has its own copy by then, or never will.
   * At most once a day, and only in an app that has stored some.
   */
  async sweepSent() {
    const last = Number(lsGet(SWEEP_KEY) || 0);
    if (!this.signedIn() || Date.now() - last < SWEEP_EVERY_MS) return;
    lsSet(SWEEP_KEY, String(Date.now()));
    try {
      const cutoff = Date.now() - SEND_LINK_SECONDS * 1e3 - 36e5;
      const old = /* @__PURE__ */ new Set();
      let left = 0;
      let cursor;
      do {
        const r = await this.files.list({ prefix: "handoff/", limit: 1e3, ...cursor ? { cursor } : {} });
        for (const f of r.files) {
          const dir = f.path.split("/").slice(0, 2).join("/") + "/";
          if (Date.parse(f.last_modified ?? "") < cutoff) old.add(dir);
          else left++;
        }
        cursor = r.next_cursor;
      } while (cursor);
      for (const prefix of old) await this.files.deleteMany({ prefix });
      if (!left) lsDel(SWEEP_KEY);
    } catch (e) {
      console.warn("[RunApps] clearing sent files failed", e);
    }
  }
  /** Links for the files to send; paths are signed, blobs stored first. */
  async prepare(id, sources) {
    const out = [];
    const toSign = [];
    for (const [i, s] of sources.entries()) {
      if ("url" in s) {
        if (!isFilesURL(s.url, this.local)) throw new Error("RunApps: send files-host links only: " + s.url);
        out[i] = { url: s.url, name: s.name, type: s.type ?? "", ...s.size !== void 0 ? { size: s.size } : {} };
      } else if ("blob" in s) {
        const name = s.name.replace(/[\\/]/g, "_") || "file";
        const obj = await this.files.put(`handoff/${id}/${name}`, s.blob);
        if (lsGet(SWEEP_KEY) === null) lsSet(SWEEP_KEY, "0");
        out[i] = { url: "", name, type: s.type ?? s.blob.type ?? "", size: obj.size };
        toSign.push({ path: obj.path, i });
      } else {
        const st = await this.files.stat(s.path);
        out[i] = { url: "", name: s.name ?? s.path.split("/").pop() ?? "file", type: s.type ?? st.content_type ?? "", size: st.size };
        toSign.push({ path: s.path, i });
      }
    }
    if (toSign.length) {
      const urls = await this.files.urls(toSign.map((t) => t.path), { expiresIn: SEND_LINK_SECONDS });
      for (const t of toSign) {
        const u = urls[t.path];
        if (!u) throw new Error("RunApps: could not sign " + t.path);
        out[t.i].url = u;
      }
    }
    return out;
  }
};
function showSendMenu(anchor, apps, zh, pick) {
  document.querySelector("[data-runapps-sendmenu]")?.remove();
  const menu = document.createElement("div");
  menu.setAttribute("data-runapps-sendmenu", "");
  menu.setAttribute("role", "menu");
  menu.style.cssText = [
    "position:fixed",
    "z-index:2147483647",
    "min-width:220px",
    "max-height:300px",
    "overflow:auto",
    "padding:4px",
    "border:1px solid rgba(127,127,127,.3)",
    "border-radius:10px",
    "box-shadow:0 10px 30px rgba(0,0,0,.22)",
    "color-scheme:light dark",
    "background:Canvas",
    "color:CanvasText",
    "font:13px/1.4 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif"
  ].join(";");
  for (const app of apps) {
    const action = app.actions.includes("edit") ? "edit" : "open";
    const item = document.createElement("button");
    item.type = "button";
    item.setAttribute("role", "menuitem");
    item.style.cssText = "display:flex;align-items:center;gap:8px;width:100%;padding:7px 10px;border:0;border-radius:7px;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer";
    item.addEventListener("mouseenter", () => {
      item.style.background = "rgba(127,127,127,.14)";
    });
    item.addEventListener("mouseleave", () => {
      item.style.background = "none";
    });
    if (app.icon_url) {
      const img = document.createElement("img");
      img.src = app.icon_url;
      img.alt = "";
      img.style.cssText = "width:18px;height:18px;border-radius:4px;object-fit:cover;flex:none";
      item.append(img);
    }
    const text2 = document.createElement("span");
    text2.textContent = action === "edit" ? zh ? `\u7528 ${app.name} \u7F16\u8F91` : `Edit in ${app.name}` : zh ? `\u5728 ${app.name} \u4E2D\u6253\u5F00` : `Open in ${app.name}`;
    item.append(text2);
    item.addEventListener("click", (e) => {
      e.stopPropagation();
      close();
      pick(app, action);
    });
    menu.append(item);
  }
  const host = [...document.querySelectorAll("dialog[open]")].filter((d) => {
    try {
      return d.matches(":modal");
    } catch {
      return false;
    }
  }).pop() || document.body;
  host.append(menu);
  const r = anchor.getBoundingClientRect();
  const h = menu.offsetHeight;
  const below = r.bottom + 6 + h <= window.innerHeight;
  menu.style.top = `${below ? r.bottom + 6 : Math.max(8, r.top - 6 - h)}px`;
  menu.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - menu.offsetWidth - 8))}px`;
  const onDoc = (e) => {
    if (!menu.contains(e.target)) close();
  };
  const onKey = (e) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      close();
    }
  };
  function close() {
    menu.remove();
    document.removeEventListener("pointerdown", onDoc, true);
    document.removeEventListener("keydown", onKey, true);
  }
  setTimeout(() => {
    document.addEventListener("pointerdown", onDoc, true);
    document.addEventListener("keydown", onKey, true);
  }, 0);
}
async function confirmReceive(h) {
  if (typeof document === "undefined" || typeof HTMLDialogElement === "undefined") return "receive";
  const zh = /^zh/i.test(document.documentElement.lang || navigator.language || "");
  const from = (await h.fromApp().catch(() => null))?.name || h.from;
  const n = h.files.length;
  const t = zh ? { title: `${from} \u53D1\u6765 ${n} \u4E2A\u6587\u4EF6`, receive: "\u63A5\u6536", later: "\u7A0D\u540E", ignore: "\u5FFD\u7565" } : { title: `${from} sent you ${n} file${n === 1 ? "" : "s"}`, receive: "Receive", later: "Later", ignore: "Ignore" };
  const names = h.files.slice(0, 3).map((f) => f.name).join("\n") + (n > 3 ? zh ? `
\u2026\u7B49 ${n} \u4E2A` : `
\u2026 ${n} in all` : "");
  const d = document.createElement("dialog");
  d.setAttribute("style", [
    "border:1px solid rgba(127,127,127,.3)",
    "border-radius:12px",
    "padding:18px 18px 14px",
    "width:min(360px,calc(100vw - 32px))",
    "font:14px/1.45 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif",
    "color-scheme:light dark",
    "color:CanvasText",
    "background:Canvas",
    "box-shadow:0 12px 40px rgba(0,0,0,.25)"
  ].join(";"));
  const title = document.createElement("div");
  title.textContent = t.title;
  title.setAttribute("style", "font-weight:600;font-size:15px;margin-bottom:6px");
  const list = document.createElement("div");
  list.textContent = names;
  list.setAttribute("style", "white-space:pre-line;opacity:.75;font-size:13px;margin-bottom:14px;word-break:break-all");
  const row2 = document.createElement("div");
  row2.setAttribute("style", "display:flex;justify-content:flex-end;gap:8px");
  const button = (label, value, primary = false) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.value = value;
    b.setAttribute("style", "font:inherit;padding:6px 14px;border-radius:8px;cursor:pointer;" + (primary ? "border:0;background:#2563eb;color:#fff" : "border:1px solid rgba(127,127,127,.35);background:transparent;color:inherit"));
    b.addEventListener("click", () => d.close(value));
    return b;
  };
  row2.append(button(t.ignore, "ignore"), button(t.later, "later"), button(t.receive, "receive", true));
  d.append(title, list, row2);
  document.body.append(d);
  return new Promise((resolve) => {
    d.addEventListener("close", () => {
      const v = d.returnValue;
      d.remove();
      resolve(v === "receive" || v === "ignore" ? v : "later");
    }, { once: true });
    d.showModal();
    row2.lastElementChild?.focus();
  });
}
function withLock(name, fn) {
  const locks = typeof navigator !== "undefined" ? navigator.locks : void 0;
  return locks && typeof locks.request === "function" ? locks.request(name, fn) : fn();
}
function openBlank(name, features) {
  if (typeof window === "undefined") return null;
  const w = window.open("about:blank", name, features);
  if (w) {
    try {
      w.document.title = "RunApps";
      w.document.body.style.cssText = "margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh;font:15px -apple-system,BlinkMacSystemFont,sans-serif;color:#888";
      w.document.body.textContent = "\u2026";
    } catch {
    }
  }
  return w;
}
function navigateOrOpen(win, url, name, features) {
  if (win) {
    win.location.href = url;
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    const types = ["pointerdown", "keydown", "touchend"];
    const handler = () => {
      for (const t of types) window.removeEventListener(t, handler, true);
      const w = window.open(url, name, features);
      if (w) resolve();
      else reject(new Error("RunApps: the browser blocked the new window"));
    };
    for (const t of types) window.addEventListener(t, handler, true);
  });
}

// src/models.ts
var reasoningEffort = (model) => {
  const prop2 = model.input_schema?.properties?.reasoning_effort;
  const inputs = model.options?.inputs;
  const field2 = model.input_schema ? prop2 || void 0 : inputs?.reasoning_effort;
  if (!field2) return null;
  const levels = (field2.enum ?? []).filter((v) => typeof v === "string");
  const def = typeof field2.default === "string" ? field2.default : void 0;
  return def ? { levels, default: def } : { levels };
};
var hasCapabilityTag = (model, id) => Array.isArray(model.capability_tags) && model.capability_tags.some((t) => t.id === id);
var acceptsModality = (model, modality) => Array.isArray(model.input_modalities) && model.input_modalities.includes(modality);
function optBool(model, key) {
  const v = model.options?.[key];
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v !== 0;
  return false;
}
var supportsVoiceClone = (model) => optBool(model, "supports_voice_clone");
var supportsInstructText = (model) => optBool(model, "supports_instruct_text");
var defaultVoice = (model) => {
  const v = model.options?.["default_voice"];
  return typeof v === "string" ? v : null;
};
var defaultModel = (models, capability) => {
  const pool = capability ? models.filter((m) => m.capability === capability) : models;
  return pool.find((m) => m.is_default) ?? null;
};
var slotModel = (name) => "@" + name;
var ModelsService = class {
  constructor(transport, project) {
    __publicField(this, "transport", transport);
    __publicField(this, "project", project);
  }
  /**
   * List models available on the gateway. Pass `{ capability: "..." }` to
   * filter server-side. Needs no sign-in or key; a client already signed in
   * (or given a key) also gets the models an admin opened to that user only.
   */
  async list(opts = {}, init) {
    let path = "/v1/models";
    if (opts.capability) {
      path += `?capability=${encodeURIComponent(opts.capability)}`;
    }
    const resp = await this.transport.getPublicJSON(path, { ...init, withHeldToken: true });
    return resp.data;
  }
  /**
   * The app's model slots (bundle.json `"models"`), each with the model it
   * uses now: the platform's choice for that place of this app, else the
   * app's own default, else the platform default.
   * To use one, pass `model: "@<name>"` (any call that takes a model); to
   * let the user override it, show `model` preselected in a picker and
   * send what they picked instead. Like `list()` it needs no sign-in and
   * never starts one. Empty for an app that declares none.
   */
  async slots(init) {
    const fromHost = typeof location !== "undefined" ? appSlugOf(location.hostname) : "";
    const app = fromHost || this.project || "";
    const path = "/v1/models/slots" + (app ? `?app=${encodeURIComponent(app)}` : "");
    const resp = await this.transport.getPublicJSON(path, { ...init, withHeldToken: true });
    return resp.slots ?? [];
  }
  /**
   * The platform's default model for a capability (`"text"` unless given):
   * the admin-starred one, else the first. What a request without `model`
   * would use before the user's own preference. Null when the capability
   * has no models.
   */
  async default(capability = "text", init) {
    return defaultModel(await this.list({ capability }, init), capability);
  }
};

// src/poll.ts
var DEFAULT_POLL_RETRY = {
  delaysMs: [2e3, 4e3, 8e3, 15e3],
  maxFailures: 5,
  maxFailingMs: 6e4,
  maxRetryAfterMs: 3e4
};
function isTransient2(e) {
  if (e instanceof APIError) return e.statusCode >= 500 || e.statusCode === 429;
  if (e instanceof Error && e.name === "AbortError") return false;
  return e instanceof TypeError;
}
async function pollWithRetry(jobId, poll, signal, opts = DEFAULT_POLL_RETRY) {
  let failures = 0;
  let failingSince = 0;
  for (; ; ) {
    if (signal?.aborted) throw abortError2(signal);
    try {
      return await poll();
    } catch (e) {
      if (signal?.aborted || e instanceof Error && e.name === "AbortError") throw e;
      failures++;
      if (failures === 1) failingSince = Date.now();
      if (!isTransient2(e) || failures >= opts.maxFailures || Date.now() - failingSince >= opts.maxFailingMs) {
        throw withJobId(e, jobId);
      }
      const ra = e instanceof APIError && e.statusCode === 429 ? e.retryAfter : void 0;
      const wait = ra !== void 0 ? Math.min(Math.max(ra, 0) * 1e3, opts.maxRetryAfterMs) : opts.delaysMs[Math.min(failures - 1, opts.delaysMs.length - 1)] ?? 15e3;
      await sleep(wait, signal);
    }
  }
}
function withJobId(e, jobId) {
  if (e && typeof e === "object") {
    try {
      e.jobId = jobId;
    } catch {
    }
  }
  return e;
}
function abortError2(signal) {
  return signal.reason ?? new DOMException("aborted", "AbortError");
}
function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError2(signal));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError2(signal));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

// src/image.ts
var ImageService = class {
  constructor(transport, events) {
    __publicField(this, "transport", transport);
    __publicField(this, "events", events);
  }
  /** What `generate(model, params)` (or `generateAsync`) would cost, without running it. */
  async quote(model, params, init) {
    const r = await this.transport.postJSON(
      "/v1/quote/images/generations",
      { model, ...params },
      init
    );
    return r.quote;
  }
  /**
   * Generate images from a text prompt via the synchronous endpoint.
   * For long-running requests (large Seedream batches, slow upstreams)
   * use `generateAsync()` to avoid 100-second origin timeouts.
   */
  async generate(model, params, init) {
    return wrapEvents(
      this.events,
      { model, capability: "image_generation" },
      () => this.transport.postJSON(
        "/v1/images/generations",
        { model, ...params },
        init
      ),
      (r) => ({ costUSD: r.usage?.total_cost })
    );
  }
  /**
   * Async equivalent of `generate()`. Submits a job to
   * `/v1/async/images/generations`, polls `/v1/async/images/generations/:id`
   * until terminal, then resolves to a sync-shape `ImageResponse`. Use
   * this when a request may exceed the ~100s origin timeout (Cloudflare
   * otherwise replaces the real upstream error with its own 502 page).
   *
   * Implementation is `submitGenerate` + `getAsyncStatus` poll loop, so
   * the path layout matches the rest of the async API (`/v1/async/...`
   * everywhere). The caller's `signal` aborts both the submit and the
   * poll wait; `pollIntervalMs` defaults to 2s.
   *
   * `onProgress` is called whenever a poll's `progress`, `eta_s` or
   * `stage` differs from the last call (the final call has progress 100).
   * It is never called when the gateway sends no `progress` (gateways
   * older than 2026-12-01). An error thrown inside it is ignored, so a UI
   * bug can't lose a result that is already being paid for.
   *
   * A poll that fails on the network, with a 5xx or with a 429 is retried
   * (2, 4, 8, 15 s, or the 429's retry-after) up to 5 times in a row or
   * 60 s; the submit is never retried. If polling gives up, the error
   * carries `jobId`: the job is still running, so resume it with
   * `getAsyncStatus(jobId)`.
   */
  async generateAsync(model, params, init) {
    return wrapEvents(
      this.events,
      { model, capability: "image_generation" },
      () => this.runAsync(
        () => this.transport.postJSON(
          "/v1/async/images/generations",
          { model, ...params },
          { signal: init?.signal }
        ),
        (id) => this.getAsyncStatus(id, { signal: init?.signal }),
        "image generation failed",
        init
      ),
      (r) => ({ costUSD: r.usage?.total_cost })
    );
  }
  /**
   * Async equivalent of `edit()`: submits to `/v1/async/images/edits`,
   * polls `/v1/async/images/edits/:id` until the job ends, and resolves
   * to the same `ImageResponse`. Use it for any edit that may take over
   * ~100 s (GPT Image edits often do), which the sync `edit()` would
   * lose to the origin timeout. `signal`, `pollIntervalMs`, `onProgress`
   * and the poll retries work as in `generateAsync()`; a poll that gives
   * up throws an error carrying `jobId`, resumable with
   * `getAsyncStatus(jobId)`.
   */
  async editAsync(model, params, init) {
    const form = buildEditForm(model, params);
    return wrapEvents(
      this.events,
      { model, capability: "image_edit" },
      () => this.runAsync(
        () => this.transport.postMultipart(
          "/v1/async/images/edits",
          form,
          { signal: init?.signal }
        ),
        (id) => this.getAsyncEditStatus(id, { signal: init?.signal }),
        "image edit failed",
        init
      ),
      (r) => ({ costUSD: r.usage?.total_cost })
    );
  }
  /** submit, then poll until the job ends; see generateAsync. */
  async runAsync(submit, status, failure, init) {
    const interval = init?.pollIntervalMs ?? 2e3;
    const signal = init?.signal;
    const onProgress = init?.onProgress;
    let last = "";
    const report2 = (j) => {
      if (!onProgress || typeof j.progress !== "number") return;
      const p = { progress: j.progress };
      if (typeof j.eta_s === "number") p.eta_s = j.eta_s;
      if (typeof j.stage === "string" && j.stage) p.stage = j.stage;
      const key = JSON.stringify(p);
      if (key === last) return;
      last = key;
      try {
        onProgress(p);
      } catch {
      }
    };
    let current = await submit();
    report2(current);
    while (current.status !== "succeeded" && current.status !== "failed") {
      await sleep2(interval, signal);
      const id = current.id;
      current = await pollWithRetry(id, () => status(id), signal);
      report2(current);
    }
    if (current.status === "failed") {
      throw new Error(current.error ?? failure);
    }
    return {
      created: current.created_at ?? Math.floor(Date.now() / 1e3),
      data: current.data ?? [],
      usage: current.usage ?? { total_cost: 0 }
    };
  }
  /**
   * Submit-only variant of `generate()`. Returns the gateway's job
   * descriptor (`id`, `status`, `usage`) without polling. Use this
   * when you want to PERSIST the job id and resume polling later
   * (e.g. across page reloads, in a separate worker process). Pair
   * with `getAsyncStatus(id)` to drive the polling loop yourself.
   *
   * For a one-shot "submit and wait" call site, use `generateAsync()`
   * — that wraps the same underlying endpoint with a built-in poll.
   *
   * Telemetry note: only the SUBMIT step fires start/end on
   * `client.events` — the per-call latency reflects the gateway
   * accepting the job, NOT how long the upstream takes to render.
   * Track render progress via your own poll loop's status responses.
   */
  async submitGenerate(model, params, init) {
    return wrapEvents(
      this.events,
      { model, capability: "image_generation" },
      () => this.transport.postJSON(
        "/v1/async/images/generations",
        { model, ...params },
        init
      )
    );
  }
  /**
   * Single poll of an in-flight async image job. Returns the same
   * shape `submitGenerate()` returned, with `data[]` populated once
   * `status` flips to `succeeded`. Caller decides cadence + bail-out;
   * the gateway's per-poll `current_time` / `created_at` together
   * give a server-truth elapsed reading regardless of client clock skew.
   */
  async getAsyncStatus(id, init) {
    this.events.emit("job:poll", { id, capability: "image_generation" });
    return this.transport.getJSON(
      `/v1/async/images/generations/${encodeURIComponent(id)}`,
      init
    );
  }
  /** Submit-only `editAsync()`: returns the job at once; finish it with
   *  `waitEdit(id)` or poll `getAsyncEditStatus(id)`. */
  async submitEdit(model, params, init) {
    const form = buildEditForm(model, params);
    return wrapEvents(
      this.events,
      { model, capability: "image_edit" },
      () => this.transport.postMultipart("/v1/async/images/edits", form, init)
    );
  }
  /**
   * Waits for a generation job started earlier (`submitGenerate()`, or a
   * `generateAsync()` whose wait was cut short: its error carries `jobId`)
   * and resolves to the same `ImageResponse`. `signal`, `pollIntervalMs`
   * and `onProgress` as in `generateAsync()`.
   */
  async waitGenerate(id, init) {
    const status = (jid) => this.getAsyncStatus(jid, { signal: init?.signal });
    return this.runAsync(() => pollWithRetry(id, () => status(id), init?.signal), status, "image generation failed", init);
  }
  /** `waitGenerate()` for an edit job (`submitEdit()` / `editAsync()`). */
  async waitEdit(id, init) {
    const status = (jid) => this.getAsyncEditStatus(jid, { signal: init?.signal });
    return this.runAsync(() => pollWithRetry(id, () => status(id), init?.signal), status, "image edit failed", init);
  }
  /** Single poll of an async edit job (`editAsync`); same shape as `getAsyncStatus`. */
  async getAsyncEditStatus(id, init) {
    this.events.emit("job:poll", { id, capability: "image_edit" });
    return this.transport.getJSON(
      `/v1/async/images/edits/${encodeURIComponent(id)}`,
      init
    );
  }
  /**
   * Edit an image (inpaint / outpaint / variations) via multipart upload.
   * Provider-dependent — only available on `gpt-image-1` and similar.
   */
  async edit(model, params, init) {
    const form = buildEditForm(model, params);
    return wrapEvents(
      this.events,
      { model, capability: "image_edit" },
      () => this.transport.postMultipart(
        "/v1/images/edits",
        form,
        init
      ),
      (r) => ({ costUSD: r.usage?.total_cost })
    );
  }
};
function sleep2(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new Error("aborted"));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason ?? new Error("aborted"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}
function buildEditForm(model, params) {
  const form = new FormData();
  form.set("model", model);
  form.set("prompt", typeof params.prompt === "string" ? params.prompt : JSON.stringify(params.prompt));
  if (params.size) form.set("size", params.size);
  if (params.n !== void 0) form.set("n", String(params.n));
  if (params.user) form.set("user", params.user);
  form.set("image", toBlob(params.image), params.image.filename);
  if (params.mask) form.set("mask", toBlob(params.mask), params.mask.filename);
  return form;
}
function toBlob(input) {
  const ct = input.contentType ?? guessMime(input.filename);
  if (input.data instanceof Blob) {
    return input.data.type === ct ? input.data : new Blob([input.data], { type: ct });
  }
  if (typeof input.data === "string") {
    return new Blob([input.data], { type: ct });
  }
  return new Blob([input.data], { type: ct });
}
function guessMime(filename) {
  const ext = filename.toLowerCase().split(".").pop() ?? "";
  switch (ext) {
    case "png":
      return "image/png";
    case "jpg":
    case "jpeg":
      return "image/jpeg";
    case "webp":
      return "image/webp";
    case "gif":
      return "image/gif";
    default:
      return "application/octet-stream";
  }
}

// src/media.ts
function encodeImageUrl(bytes) {
  if (bytes instanceof Blob) {
    throw new Error(
      "encodeImageUrl: Blob input requires async; await blob.arrayBuffer() and pass the result instead"
    );
  }
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const mime = sniffImageMime(u8);
  const CHUNK = 32768;
  let binary = "";
  for (let i = 0; i < u8.length; i += CHUNK) {
    binary += String.fromCharCode.apply(
      null,
      Array.from(u8.subarray(i, i + CHUNK))
    );
  }
  const b64 = globalThis.btoa ? globalThis.btoa(binary) : Buffer.from(binary, "binary").toString("base64");
  return `data:${mime};base64,${b64}`;
}
async function decodeMediaUrl(url) {
  if (url.startsWith("data:")) {
    const rest = url.slice(5);
    const semi = rest.indexOf(";");
    const comma = rest.indexOf(",");
    if (semi === -1 || comma === -1 || comma < semi) {
      throw new Error("decodeMediaUrl: malformed data URI");
    }
    const mime = rest.slice(0, semi);
    const b64 = rest.slice(comma + 1);
    return { bytes: base64ToBytes(b64), contentType: mime };
  }
  if (url.startsWith("http://") || url.startsWith("https://")) {
    const resp = await fetch(url);
    if (!resp.ok) {
      throw new Error(`decodeMediaUrl: upstream ${resp.status}`);
    }
    const buf = await resp.arrayBuffer();
    return {
      bytes: new Uint8Array(buf),
      contentType: resp.headers.get("Content-Type") ?? ""
    };
  }
  throw new Error(`decodeMediaUrl: unsupported url scheme: ${url.slice(0, 32)}`);
}
function base64ToBytes(b64) {
  if (typeof Buffer !== "undefined") {
    return new Uint8Array(Buffer.from(b64, "base64"));
  }
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function sniffImageMime(b) {
  if (b.length >= 8 && b[0] === 137 && b[1] === 80 && b[2] === 78 && b[3] === 71) {
    return "image/png";
  }
  if (b.length >= 3 && b[0] === 255 && b[1] === 216 && b[2] === 255) {
    return "image/jpeg";
  }
  if (b.length >= 6 && b[0] === 71 && b[1] === 73 && b[2] === 70 && b[3] === 56) {
    return "image/gif";
  }
  if (b.length >= 12 && b[0] === 82 && b[1] === 73 && b[2] === 70 && b[3] === 70 && b[8] === 87 && b[9] === 69 && b[10] === 66 && b[11] === 80) {
    return "image/webp";
  }
  return "application/octet-stream";
}

// src/audio.ts
var LINK_TYPES = {
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  opus: "audio/ogg",
  flac: "audio/flac",
  aac: "audio/aac",
  m4a: "audio/mp4",
  pcm: "audio/pcm",
  webm: "audio/webm"
};
async function speechResult(audioURL, usage, metadata) {
  const meta = metadata && typeof metadata === "object" ? { metadata } : {};
  if (/^(data:|https?:\/\/)/i.test(audioURL)) {
    const { bytes, contentType } = await decodeMediaUrl(audioURL);
    return { data: bytes, contentType, usage, ...meta };
  }
  const ext = (/\.([a-z0-9]+)$/i.exec(audioURL)?.[1] ?? "").toLowerCase();
  const res = { contentType: LINK_TYPES[ext] ?? "", usage, url: audioURL, ...meta };
  Object.defineProperty(res, "data", {
    enumerable: false,
    get() {
      throw new Error(
        "runapps: this speech result is a link (result.url), not bytes. Keep it with files.putFromURL(path, result.url), return fetch(result.url), or read it with (await fetch(result.url)).arrayBuffer()"
      );
    }
  });
  return res;
}
var AudioService = class {
  constructor(transport, events) {
    __publicField(this, "transport", transport);
    __publicField(this, "events", events);
  }
  // (Removed: listVoices — fetch voice metadata via client.models.get /
  //  client.models.list and read model.options.voices /
  //  model.options.supported_emotions.)
  /** What `speech(model, params)` (or `speechAsync`) would cost, without running it. */
  async quoteSpeech(model, params, init) {
    const r = await this.transport.postJSON(
      "/v1/quote/audio/speech",
      buildSpeechBody(model, params),
      init
    );
    return r.quote;
  }
  /**
   * Generate speech from text. Output bytes are base64-decoded by the SDK
   * — `response.data` is a `Uint8Array` you can write directly to disk:
   *
   * ```ts
   * await fs.writeFile("out.mp3", await client.audio.speech("OpenAI/TTS", {
   *   input: "Hello!",
   *   voice: "nova",
   * }).then(r => r.data));
   * ```
   */
  async speech(model, params, init) {
    return wrapEvents(
      this.events,
      { model, capability: "text_to_speech" },
      async () => {
        const raw = await this.transport.postJSON(
          "/v1/audio/speech",
          buildSpeechBody(model, params),
          init
        );
        return speechResult(raw.audio_url, raw.usage, raw.metadata);
      },
      (r) => ({ costUSD: r.usage?.total_cost })
    );
  }
  /**
   * Async equivalent of `speech()`: submits the job to the async TTS
   * route, polls it to its end and decodes the clip, returning the same
   * `SpeechResponse`. Use it for anything that may run past the ~100 s
   * origin timeout (music, long narration, a model that queues).
   *
   * It waits as long as the job runs (a job may take up to a day); the
   * caller's `signal` stops the wait, not the job. To keep a job across a
   * page reload, use `submitSpeech()`, keep its `id`, and finish it with
   * `waitSpeech(id)`. A poll that gives up on the network throws an error
   * carrying `jobId`, resumable the same way.
   */
  async speechAsync(model, params, init) {
    return wrapEvents(
      this.events,
      { model, capability: "text_to_speech" },
      async () => {
        const job = await this.postSpeechJob(model, params, init);
        return this.pollSpeech(job.id, init, job);
      },
      (r) => ({ costUSD: r.usage?.total_cost })
    );
  }
  /**
   * Submit-only `speechAsync()`: starts the job and returns it
   * (`{ id, status }`) without waiting. Keep the `id` (localStorage, your
   * own files) and finish with `waitSpeech(id)`, or poll it yourself with
   * `getSpeechStatus(id)`. The job runs and is billed whether or not
   * anyone waits for it.
   */
  async submitSpeech(model, params, init) {
    return wrapEvents(
      this.events,
      { model, capability: "text_to_speech" },
      () => this.postSpeechJob(model, params, init)
    );
  }
  /** One poll of a speech job. `audio_url` (and `metadata`) are there once
   *  `status` is `succeeded`; `waitSpeech()` decodes them for you. */
  async getSpeechStatus(id, init) {
    this.events.emit("job:poll", { id, capability: "text_to_speech" });
    return this.transport.getJSON(
      `/v1/async/audio/speech/${encodeURIComponent(id)}`,
      init
    );
  }
  /**
   * Waits for a speech job started earlier (`submitSpeech()`, or one whose
   * wait was cut short) and resolves to the same `SpeechResponse` as
   * `speechAsync()`. Throws the job's error if it failed; a poll that
   * gives up on the network throws an error carrying `jobId`.
   */
  async waitSpeech(id, init) {
    return this.pollSpeech(id, init);
  }
  async postSpeechJob(model, params, init) {
    const job = await this.transport.postJSON(
      "/v1/async/audio/speech",
      buildSpeechBody(model, params),
      init?.signal ? { signal: init.signal } : void 0
    );
    if (!job || !job.id) throw new Error("runapps: speech submit response missing job id");
    return job;
  }
  /** Polls until the job ends; `job`, when given, is its last known state
   *  (the submit's answer), so the first poll waits a moment. */
  async pollSpeech(id, init, job) {
    const signal = init?.signal;
    const interval = init?.pollIntervalMs ?? 3e3;
    let wait = Math.min(2e3, interval);
    for (; ; ) {
      if (job?.status === "succeeded") {
        if (!job.audio_url) throw new Error("runapps: speech job succeeded but no audio_url returned");
        return speechResult(job.audio_url, job.usage ?? { total_cost: 0 }, job.metadata);
      }
      if (job?.status === "failed") throw new Error(job.error || "runapps: speech job failed");
      if (job) {
        await sleep3(wait, signal);
        wait = interval;
      }
      job = await pollWithRetry(id, () => this.getSpeechStatus(id, { signal }), signal);
    }
  }
  /** Transcribe audio to text via multipart upload. */
  async transcribe(model, params, init) {
    const form = buildTranscribeForm(model, params);
    return wrapEvents(
      this.events,
      { model, capability: "speech_to_text" },
      () => this.transport.postMultipart(
        "/v1/audio/transcriptions",
        form,
        init
      ),
      (r) => ({ costUSD: r.usage?.total_cost })
    );
  }
  /**
   * Async equivalent of `transcribe()`: submits the upload (or `url`),
   * polls the job to its end and returns the same `TranscribeResponse`.
   * Use it for long audio (lectures, podcasts) that may take minutes.
   * Waits as long as the job runs; `signal` stops the wait, not the job.
   * To keep a job across a page reload, use `submitTranscribe()` and
   * `waitTranscribe(id)`.
   */
  async transcribeAsync(model, params, init) {
    return wrapEvents(
      this.events,
      { model, capability: "speech_to_text" },
      async () => {
        const job = await this.postTranscribeJob(model, params, init);
        return this.pollTranscribe(job.id, init, job);
      },
      (r) => ({ costUSD: r.usage?.total_cost })
    );
  }
  /** Submit-only `transcribeAsync()`: returns the job (`{ id, status }`)
   *  at once; finish with `waitTranscribe(id)` or poll `getTranscribeStatus(id)`. */
  async submitTranscribe(model, params, init) {
    return wrapEvents(
      this.events,
      { model, capability: "speech_to_text" },
      () => this.postTranscribeJob(model, params, init)
    );
  }
  /** One poll of a transcription job; `text` and the model's own fields
   *  (segments, words, …) are there once `status` is `succeeded`. */
  async getTranscribeStatus(id, init) {
    this.events.emit("job:poll", { id, capability: "speech_to_text" });
    return this.transport.getJSON(
      `/v1/async/audio/transcriptions/${encodeURIComponent(id)}`,
      init
    );
  }
  /** Waits for a transcription job started earlier and resolves to the
   *  same `TranscribeResponse` as `transcribeAsync()`. */
  async waitTranscribe(id, init) {
    return this.pollTranscribe(id, init);
  }
  async postTranscribeJob(model, params, init) {
    const job = await this.transport.postMultipart(
      "/v1/async/audio/transcriptions",
      buildTranscribeForm(model, params),
      init?.signal ? { signal: init.signal } : void 0
    );
    if (!job || !job.id) throw new Error("runapps: transcribe submit response missing job id");
    return job;
  }
  async pollTranscribe(id, init, job) {
    const signal = init?.signal;
    const interval = init?.pollIntervalMs ?? 3e3;
    let wait = Math.min(2e3, interval);
    for (; ; ) {
      if (job?.status === "succeeded") return assembleTranscribeResponse(job);
      if (job?.status === "failed") throw new Error(job.error || "runapps: transcribe job failed");
      if (job) {
        await sleep3(wait, signal);
        wait = interval;
      }
      job = await pollWithRetry(id, () => this.getTranscribeStatus(id, { signal }), signal);
    }
  }
};
function assembleTranscribeResponse(payload) {
  const out = {
    text: payload.text ?? "",
    usage: payload.usage ?? { total_cost: 0 }
  };
  const raw = {};
  for (const [k, v] of Object.entries(payload)) {
    if (k === "text" || k === "usage" || k === "id" || k === "status") continue;
    raw[k] = v;
  }
  if (Object.keys(raw).length > 0) {
    out.raw = raw;
  }
  return out;
}
function sleep3(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("aborted", "AbortError"));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("aborted", "AbortError"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}
function buildSpeechBody(model, params) {
  const { extra, ...canonical } = params;
  const body = { model, ...canonical };
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      if (k in body) continue;
      body[k] = v;
    }
  }
  return body;
}
function buildTranscribeForm(model, params) {
  const form = new FormData();
  form.set("model", model);
  if (params.language) form.set("language", params.language);
  if (params.prompt) form.set("prompt", typeof params.prompt === "string" ? params.prompt : JSON.stringify(params.prompt));
  if (params.response_format) form.set("response_format", params.response_format);
  if (params.timestamp_granularities) {
    for (const g of params.timestamp_granularities) {
      form.append("timestamp_granularities[]", g);
    }
  }
  if (params.user) form.set("user", params.user);
  if (!params.file) {
    if (!params.url) throw new Error("runapps: transcribe needs `file` or `url`");
    form.set("url", params.url);
    return form;
  }
  const ct = params.file.contentType ?? guessAudioMime(params.file.filename);
  const blob = params.file.data instanceof Blob ? params.file.data : new Blob([params.file.data], { type: ct });
  form.set("file", blob, params.file.filename);
  return form;
}
function guessAudioMime(filename) {
  const ext = filename.toLowerCase().split(".").pop() ?? "";
  switch (ext) {
    case "mp3":
      return "audio/mpeg";
    case "wav":
      return "audio/wav";
    case "m4a":
      return "audio/mp4";
    case "flac":
      return "audio/flac";
    case "ogg":
      return "audio/ogg";
    case "webm":
      return "audio/webm";
    default:
      return "application/octet-stream";
  }
}

// src/realtime.ts
var OPEN = 1;
var CLOSE_TIMEOUT_MS = 1e4;
var RealtimeSession = class {
  /** @internal */
  constructor(ws) {
    __publicField(this, "ws", ws);
    /** The upstream session id (from `session.created`); pass it as
     *  `session.id` to a later session to continue the conversation. */
    __publicField(this, "sessionId", "");
    /** Settles when the socket closes, however that happens. */
    __publicField(this, "closed");
    __publicField(this, "handlers", /* @__PURE__ */ new Map());
    __publicField(this, "usage", null);
    __publicField(this, "resolveClosed");
    __publicField(this, "isClosed", false);
    __publicField(this, "queue", []);
    __publicField(this, "waiters", []);
    __publicField(this, "iterating", false);
    /** speak() calls whose response hasn't finished, oldest first. */
    __publicField(this, "speeches", []);
    this.closed = new Promise((resolve) => {
      this.resolveClosed = resolve;
    });
    ws.addEventListener("message", (ev) => {
      if (typeof ev.data !== "string") return;
      let event;
      try {
        event = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (!event || typeof event.type !== "string") return;
      if (event.type === "session.created") {
        const id = event.session?.id;
        if (typeof id === "string") this.sessionId = id;
      } else if (event.type === "gateway.usage") {
        this.usage = event.usage ?? null;
      } else if (event.type === "response.done" && this.speeches.length) {
        const p = this.speeches.shift();
        p.done = true;
        p.resolve(event.response ?? { id: "", status: "completed" });
      }
      this.dispatch(event);
    });
    ws.addEventListener("close", (ev) => {
      if (this.isClosed) return;
      this.isClosed = true;
      for (const w of this.waiters.splice(0)) w({ value: void 0, done: true });
      for (const p of this.speeches.splice(0)) {
        p.done = true;
        p.reject(new Error(`runapps: realtime session closed (${ev.code ?? 1006}) before the speech finished`));
      }
      this.resolveClosed({ code: ev.code ?? 1006, reason: ev.reason ?? "", usage: this.usage });
    });
  }
  /**
   * Subscribe to events of one type, or `"*"` for all of them. Returns
   * the unsubscribe function.
   */
  on(type, handler) {
    let set = this.handlers.get(type);
    if (!set) {
      set = /* @__PURE__ */ new Set();
      this.handlers.set(type, set);
    }
    set.add(handler);
    return () => set.delete(handler);
  }
  /** Send a raw protocol event. */
  send(event) {
    if (this.ws.readyState !== OPEN) throw new Error("runapps: realtime session is closed");
    this.ws.send(JSON.stringify(event));
  }
  /**
   * Stream a chunk of microphone audio: 16-bit little-endian PCM, 16 kHz
   * mono (`pcm16FromFloat32` converts Web Audio samples). Send ~20 ms
   * (640 bytes) at a time, as it is captured.
   */
  appendAudio(pcm16) {
    this.send({ type: "input_audio_buffer.append", audio: bytesToBase64(asBytes(pcm16)) });
  }
  /** Tell the model the user has finished speaking (skips end-of-speech
   *  detection). For a transcription model this ends the audio: the last
   *  sentence settles, then the session closes. */
  commitAudio() {
    this.send({ type: "input_audio_buffer.commit" });
  }
  /** The microphone is off: stops the model waiting on audio. */
  mute() {
    this.send({ type: "input_audio_mute.commit" });
  }
  /** The microphone is back on. */
  unmute() {
    this.send({ type: "input_audio_unmute.commit" });
  }
  /** Have the model speak `text` (a greeting, or a scripted line). */
  say(text2) {
    this.send({ type: "speech_text_buffer.commit", text: text2 });
  }
  /** Interrupt the model's current reply. On a text-to-speech session this
   *  also drops the responses queued behind it: their `speak()` calls
   *  resolve with status "cancelled" and stop reading their source. */
  cancelResponse() {
    const [open, ...queued] = this.speeches;
    this.speeches = open ? [open] : [];
    if (open) open.done = true;
    for (const p of queued) {
      p.done = true;
      p.resolve({ id: "", status: "cancelled", usage: { characters: 0 } });
    }
    this.send({ type: "response.cancel" });
  }
  /** Text-to-speech: send a piece of the text to speak (any size; the
   *  model finds the sentences). Opens a response if none is open. */
  appendText(text2) {
    if (text2) this.send({ type: "input_text.append", text: text2 });
  }
  /** Text-to-speech: the open response's text is complete — the rest of
   *  its audio follows, then `response.done`. */
  commitText() {
    this.send({ type: "input_text.commit" });
  }
  /**
   * Text-to-speech: speak `text` — a string, or an (async) iterable of
   * pieces such as `client.chat.stream()` itself, read as it arrives so the
   * audio starts with the first words. Resolves with the response once all
   * its audio has been sent (`status` "completed", or "cancelled" after
   * `cancelResponse()`, which also stops reading the source). Calls made
   * while a response is speaking queue behind it; don't run two at once
   * over the same session, or their text interleaves.
   */
  async speak(text2) {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => {
      resolve = res;
      reject = rej;
    });
    promise.catch(() => {
    });
    const p = { done: false, promise, resolve, reject };
    let started = false;
    const put = (piece) => {
      if (!piece) return;
      if (!started) {
        this.speeches.push(p);
        started = true;
      }
      this.appendText(piece);
    };
    if (typeof text2 === "string") {
      put(text2);
    } else {
      try {
        for await (const item of text2) {
          if (p.done) break;
          put(typeof item === "string" ? item : item?.choices?.[0]?.delta?.content ?? "");
        }
      } catch (err) {
        if (started && !p.done) this.commitText();
        throw err;
      }
    }
    if (!started) return { id: "", status: "completed", usage: { characters: 0 } };
    if (!p.done) this.commitText();
    return promise;
  }
  /** Change session settings mid-session (instructions, voice, tools, …). */
  update(session) {
    this.send({ type: "session.update", session });
  }
  /** Answer a `response.function_call_arguments.done` tool call. */
  sendFunctionResult(callId, output) {
    this.send({
      type: "conversation.item.create",
      items: [{ call_id: callId, role: "tool", content: [{ type: "input_text", text: output }] }]
    });
  }
  /**
   * End the session: asks the model to close, waits for the server to
   * hang up (so the closing `gateway.usage` arrives), and resolves with
   * how it ended, including the cost.
   */
  async close() {
    if (!this.isClosed && this.ws.readyState === OPEN) {
      try {
        this.send({ type: "session.close" });
      } catch {
      }
      const timer = setTimeout(() => this.ws.close(1e3, "client timeout"), CLOSE_TIMEOUT_MS);
      try {
        return await this.closed;
      } finally {
        clearTimeout(timer);
      }
    }
    if (!this.isClosed) this.ws.close(1e3);
    return this.closed;
  }
  /** Iterate events until the session closes. */
  [Symbol.asyncIterator]() {
    this.iterating = true;
    return {
      next: () => {
        const event = this.queue.shift();
        if (event) return Promise.resolve({ value: event, done: false });
        if (this.isClosed) return Promise.resolve({ value: void 0, done: true });
        return new Promise((resolve) => this.waiters.push(resolve));
      },
      return: () => {
        this.iterating = false;
        this.queue = [];
        return Promise.resolve({ value: void 0, done: true });
      }
    };
  }
  dispatch(event) {
    for (const type of [event.type, "*"]) {
      const set = this.handlers.get(type);
      if (!set) continue;
      for (const h of [...set]) {
        try {
          h(event);
        } catch (err) {
          setTimeout(() => {
            throw err;
          });
        }
      }
    }
    if (this.iterating) {
      const w = this.waiters.shift();
      if (w) w({ value: event, done: false });
      else this.queue.push(event);
    }
  }
};
var RealtimeService = class {
  constructor(transport, events) {
    __publicField(this, "transport", transport);
    __publicField(this, "events", events);
  }
  /**
   * Open a realtime voice session. Resolves once the model has accepted
   * it (`session.created`); rejects if the connection fails first.
   */
  async connect(options = {}) {
    const WS = options.WebSocket ?? globalThis.WebSocket;
    if (!WS) {
      throw new Error("runapps: no WebSocket available \u2014 pass `WebSocket` (e.g. from the `ws` package) on Node < 22");
    }
    const token = await this.transport.bearerToken();
    const ws = new WS(realtimeURL(this.transport.baseURL, options), ["realtime", "runapps-key." + token]);
    const session = new RealtimeSession(ws);
    const model = options.model ?? "";
    const id = newRequestId();
    const startedAt = Date.now();
    this.events.emit("request:start", { id, model, capability: "realtime", startedAt, streaming: true });
    try {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          fail(new Error("runapps: realtime session did not open in time"));
          ws.close(1e3, "open timeout");
        }, options.timeoutMs ?? 15e3);
        const onAbort = () => {
          fail(new Error("runapps: realtime connect aborted"));
          ws.close(1e3, "aborted");
        };
        options.signal?.addEventListener("abort", onAbort, { once: true });
        let settled = false;
        function fail(err) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          options.signal?.removeEventListener("abort", onAbort);
          reject(err);
        }
        const offCreated = session.on("session.created", () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          options.signal?.removeEventListener("abort", onAbort);
          offCreated();
          offError();
          resolve();
        });
        const offError = session.on("error", (ev) => {
          const e = ev.error ?? {};
          fail(new Error(`runapps: realtime error: ${e.message ?? JSON.stringify(ev)}`));
        });
        ws.addEventListener("open", () => {
          ws.send(JSON.stringify(openingEvent(options)));
        });
        void session.closed.then((info) => {
          const hint = info.code === 1006 ? " \u2014 check the API key, the model name and the account balance" : "";
          fail(new Error(`runapps: realtime connection closed (${info.code}${info.reason ? " " + info.reason : ""})${hint}`));
        });
      });
    } catch (err) {
      try {
        ws.close(1e3, "connect failed");
      } catch {
      }
      this.events.emit("request:error", {
        id,
        model,
        capability: "realtime",
        latencyMs: Date.now() - startedAt,
        error: err
      });
      throw err;
    }
    void session.closed.then((info) => {
      this.events.emit("request:end", {
        id,
        model,
        capability: "realtime",
        latencyMs: Date.now() - startedAt,
        totalTokens: info.usage?.output_tokens ?? 0,
        ...info.usage?.total_cost !== void 0 && { costUSD: info.usage.total_cost }
      });
    });
    return session;
  }
};
function openingEvent(options) {
  const event = { type: "session.create", session: options.session ?? {} };
  if (options.extension) event.extension = options.extension;
  return event;
}
function realtimeURL(baseURL, options) {
  const u = new URL(baseURL.replace(/\/+$/, "") + "/v1/realtime");
  u.protocol = u.protocol === "http:" ? "ws:" : "wss:";
  for (const [k, v] of Object.entries(options.query ?? {})) u.searchParams.set(k, v);
  if (options.model) u.searchParams.set("model", options.model);
  if (options.maxCost !== void 0 && options.maxCost > 0) u.searchParams.set("max_cost", String(options.maxCost));
  return u.toString();
}
function pcm16FromFloat32(samples, sampleRate, targetRate = 16e3) {
  const ratio = sampleRate / targetRate;
  const n = ratio === 1 ? samples.length : Math.floor(samples.length / ratio);
  const out = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    let s;
    if (ratio === 1) {
      s = samples[i];
    } else {
      const pos = i * ratio;
      const j = Math.floor(pos);
      const frac = pos - j;
      const a = samples[j];
      const b = samples[Math.min(j + 1, samples.length - 1)];
      s = a + (b - a) * frac;
    }
    s = Math.max(-1, Math.min(1, s));
    out[i] = s < 0 ? s * 32768 : s * 32767;
  }
  return out;
}
function float32FromPCM16(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Float32Array(bytes.byteLength >> 1);
  for (let i = 0; i < out.length; i++) out[i] = view.getInt16(i * 2, true) / 32768;
  return out;
}
function bytesToBase64(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 32768) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 32768));
  }
  return btoa(bin);
}
function base64ToBytes2(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function asBytes(v) {
  if (v instanceof Uint8Array) return v;
  if (v instanceof ArrayBuffer) return new Uint8Array(v);
  return new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
}

// src/video.ts
var FRAMES_SYNC_MAX = 4;
function framesBody(url, o) {
  const b = { url };
  if (o.at !== void 0) b.at = o.at;
  if (o.count !== void 0) b.count = o.count;
  if (o.format !== void 0) b.format = o.format;
  if (o.quality !== void 0) b.quality = o.quality;
  if (o.maxWidth !== void 0) b.max_width = o.maxWidth;
  if (o.maxHeight !== void 0) b.max_height = o.maxHeight;
  return b;
}
var frameFailureStatus = {
  unsupported_video: 422,
  video_too_large: 413,
  video_unreachable: 400,
  timeout: 504
};
function framesFailed(j) {
  const status = j.code && frameFailureStatus[j.code] || 502;
  const e = new APIError(status, "video_frames_failed", j.error ?? "taking the pictures failed", j.code);
  e.jobId = j.id;
  return e;
}
var VideoService = class {
  constructor(transport, events) {
    __publicField(this, "transport", transport);
    __publicField(this, "events", events);
  }
  /** Submit a video generation task.
   *
   * Telemetry note: only the submit step fires start/end on
   * `client.events` — the per-call latency reflects the gateway
   * accepting the job, NOT how long upstream takes to render. The
   * caller's poll loop sees status flips but the SDK doesn't emit
   * end events for those (would otherwise leave the badge "active"
   * for as long as the upstream renders, sometimes minutes). */
  async generate(model, params, init) {
    return wrapEvents(
      this.events,
      { model, capability: "video_generation" },
      () => this.transport.postJSON(
        "/v1/videos/generations",
        { model, ...params },
        init
      )
    );
  }
  /** What `generate(model, params)` would cost, without running it. */
  async quote(model, params, init) {
    const r = await this.transport.postJSON(
      "/v1/quote/videos/generations",
      { model, ...params },
      init
    );
    return r.quote;
  }
  /** Fetch the current status of a task. */
  async getStatus(taskID, init) {
    this.events.emit("job:poll", { id: taskID, capability: "video_generation" });
    return this.transport.getJSON(
      `/v1/videos/generations/${encodeURIComponent(taskID)}`,
      init
    );
  }
  /**
   * Poll `getStatus()` until the task reaches a terminal state
   * (`succeeded` / `failed`). Default poll interval is 5s. A poll that
   * fails on the network, with a 5xx or with a 429 is retried (up to 5
   * times in a row or 60 s); if it gives up, the error carries `jobId`
   * and the task is still running, so call `wait()` again later.
   */
  async wait(taskID, opts = {}) {
    const interval = opts.pollIntervalMs ?? 5e3;
    while (true) {
      const status = await pollWithRetry(
        taskID,
        () => this.getStatus(taskID, { signal: opts.signal }),
        opts.signal
      );
      if (status.status === "succeeded" || status.status === "failed") {
        return status;
      }
      await sleep4(interval, opts.signal);
    }
  }
  /**
   * Take pictures out of a video: at given times, the last picture, or
   * a number spread evenly. `url` is the video's address — a result's
   * `video_url`, a file's `url` or `files.url(path)`, or any public http(s)
   * address. Each picture comes back as a result link, to show or to keep
   * with `files.putFromURL(path, frame.url)`.
   *
   * ```ts
   * const { data } = await client.video.frames(status.video_url, { at: ["last"] });
   * // continue the clip from where it ended
   * await client.video.generate(model, { prompt, first_frame_url: data[0].url });
   * ```
   *
   * Only H.264 video in MP4 / MOV (what the platform's video models
   * make, and most cameras and browsers record) is read; anything else
   * fails with `code` "unsupported_video". Charged per picture.
   */
  async frames(url, opts = {}) {
    const n = opts.at?.length ?? opts.count ?? 0;
    const useJob = opts.async ?? n > FRAMES_SYNC_MAX;
    const init = opts.signal ? { signal: opts.signal } : void 0;
    if (!useJob) {
      return wrapEvents(
        this.events,
        { model: "video-frames", capability: "video_frames" },
        () => this.transport.postJSON("/v1/video/frames", framesBody(url, opts), init)
      );
    }
    const job = await this.submitFrames(url, opts);
    return this.waitFrames(job.id, opts, job);
  }
  /** Submit-only `frames()`: answers the job at once; finish it with
   *  `waitFrames(id)` or poll `getFramesStatus(id)` (a job survives a
   *  page reload and a server restart). */
  async submitFrames(url, opts = {}) {
    const init = opts.signal ? { signal: opts.signal } : void 0;
    return wrapEvents(
      this.events,
      { model: "video-frames", capability: "video_frames" },
      () => this.transport.postJSON("/v1/async/video/frames", framesBody(url, opts), init)
    );
  }
  /** One poll of a frames job. */
  async getFramesStatus(id, init) {
    this.events.emit("job:poll", { id, capability: "video_frames" });
    return this.transport.getJSON(
      `/v1/async/video/frames/${encodeURIComponent(id)}`,
      init
    );
  }
  /** Poll a frames job until it ends; throws an `APIError` with `code`
   *  (and `jobId`) when it failed. */
  async waitFrames(id, opts = {}, first) {
    const interval = opts.pollIntervalMs ?? 1e3;
    const signal = opts.signal;
    let last = "";
    const report2 = (j) => {
      if (!opts.onProgress || !j.progress) return;
      const key = `${j.progress.done}/${j.progress.total}`;
      if (key === last) return;
      last = key;
      try {
        opts.onProgress({ done: j.progress.done, total: j.progress.total });
      } catch {
      }
    };
    let current = first ?? await pollWithRetry(id, () => this.getFramesStatus(id, { signal }), signal);
    report2(current);
    while (current.status !== "succeeded" && current.status !== "failed") {
      await sleep4(interval, signal);
      current = await pollWithRetry(id, () => this.getFramesStatus(id, { signal }), signal);
      report2(current);
    }
    if (current.status === "failed") throw framesFailed(current);
    return {
      video: current.video,
      data: current.data ?? [],
      expires_at: current.expires_at ?? 0,
      usage: current.usage ?? { frames: 0, total_cost: 0 }
    };
  }
  /**
   * Download the raw video bytes for a completed task — only when the page
   * needs the bytes themselves (to edit or analyse them). To keep the
   * video, `client.files.putFromURL(path, status.video_url)` instead: no
   * download into the page and no upload back.
   */
  async getContent(taskID, init) {
    return this.transport.getRaw(
      `/v1/videos/${encodeURIComponent(taskID)}/content`,
      init
    );
  }
};
function sleep4(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new Error("aborted"));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason ?? new Error("aborted"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

// src/files.ts
function pathToURL(base, p) {
  const trimmed = p.replace(/^\/+/, "");
  return base + "/" + trimmed.split("/").map(encodeURIComponent).join("/");
}
function blobType(body) {
  return typeof Blob !== "undefined" && body instanceof Blob && body.type ? body.type : void 0;
}
var DIRECT_PAUSE_MS = 10 * 6e4;
var COMMIT_MS = 3e4;
var FilesService = class {
  constructor(transport, project, events, filesBase) {
    __publicField(this, "transport", transport);
    __publicField(this, "events", events);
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
    __publicField(this, "legacyBase");
    __publicField(this, "project");
    __publicField(this, "filesBase");
    __publicField(this, "baseCache", null);
    /** From this size files go straight to the storage near the user; 0 =
     *  the gateway named none. */
    __publicField(this, "directMin", 0);
    __publicField(this, "directPausedUntil", 0);
    __publicField(this, "basePending", null);
    this.project = project;
    this.filesBase = filesBase;
    this.legacyBase = project ? "/v1/p/" + encodeURIComponent(project) + "/files" : "/v1/files";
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
  async base() {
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
          const r = await this.transport.getJSON("/v1/files-base");
          this.directMin = r?.direct?.min_size ?? 0;
          if (r && typeof r.base === "string" && /^https?:\/\//i.test(r.base)) base = r.base.replace(/\/+$/, "") + tail;
        } catch {
        }
        this.baseCache = { fp, base };
        return base;
      })().finally(() => {
        this.basePending = null;
      });
    }
    return this.basePending;
  }
  /** Run one file call, with badge events when the service has a bus. */
  run(op, fn) {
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
  async put(path, body, opts) {
    const headers = {};
    if (opts?.ifNoneMatch) headers["If-None-Match"] = "*";
    if (opts?.ifMatch) headers["If-Match"] = `"${cleanETag(opts.ifMatch)}"`;
    const turn = this.turn(path);
    return this.run("files.put", async () => {
      const base = await this.base();
      const direct = await this.putDirect(base, path, body, turn, opts);
      if (direct) return direct;
      return this.transport.putBytes(pathToURL(base, path), body, {
        // A Blob knows its type; with neither, the gateway goes by the path.
        contentType: opts?.contentType ?? blobType(body),
        headers: Object.keys(headers).length ? headers : void 0,
        signal: opts?.signal,
        onProgress: opts?.onProgress,
        ...opts?.keepalive ? { keepalive: true } : {}
      });
    }).finally(() => turn.end());
  }
  /** This write's place among the page's writes of the same file. */
  turn(path) {
    return new WriteTurn(this.fileName(path));
  }
  fileName(path) {
    return this.legacyBase + "/" + path.replace(/^\/+/, "");
  }
  /** A write that is sent once: earlier ones are not sent again after it. */
  supersede(...paths) {
    for (const p of paths) this.turn(p).end();
  }
  /** The upload straight to the storage near the user. Null when there is
   *  none for this file, or it could not be reached: the caller then
   *  sends the file through the server. A write that is refused (no
   *  balance, a condition that fails) throws, as it would there; so does
   *  one that failed after a later write of the same file had begun. */
  async putDirect(base, path, body, turn, opts) {
    if (!this.directMin || opts?.keepalive || Date.now() < this.directPausedUntil) return null;
    if (typeof body === "string" && body.length * 3 < this.directMin) return null;
    const size = bodyByteLength(body);
    if (size === void 0 || size < this.directMin) return null;
    const contentType = opts?.contentType ?? blobType(body);
    const signal = opts?.signal;
    let up;
    try {
      up = (await this.transport.postJSON(base + "/upload", {
        path: path.replace(/^\/+/, ""),
        size,
        ...contentType ? { content_type: contentType } : {},
        ...opts?.ifNoneMatch ? { if_none_match: true } : {},
        ...opts?.ifMatch ? { if_match: cleanETag(opts.ifMatch) } : {}
      }, { signal })).upload;
    } catch (e) {
      if (e instanceof APIError && [400, 401, 402, 403, 409, 412, 413].includes(e.statusCode)) throw e;
      if (signal?.aborted || !turn.newest()) throw e;
      return null;
    }
    if (!up) return null;
    const { url, headers, ticket } = up;
    const blob = body instanceof Blob ? body : new Blob([body]);
    try {
      await retryTransient(async () => {
        const resp = await this.transport.putSigned(url, blob, headers, { signal, onProgress: opts?.onProgress });
        if (!resp.ok && resp.status !== 409) throw new APIError(resp.status, "error", "direct upload refused");
      }, [1e3], signal, () => turn.newest());
    } catch (e) {
      if (signal?.aborted) throw e;
      this.directPausedUntil = Date.now() + DIRECT_PAUSE_MS;
      if (!turn.newest()) throw e;
      return null;
    }
    report(opts?.onProgress, size, size);
    const until = Date.now() + COMMIT_MS;
    try {
      return await retryTransient(
        () => this.transport.postJSON(base + "/upload/commit", { ticket }, { signal }),
        [500, 1e3, 2e3, 4e3, 8e3],
        signal,
        () => turn.newest() && Date.now() < until
      );
    } catch (e) {
      if (signal?.aborted || !turn.newest()) throw e;
      if (e instanceof APIError && (e.statusCode === 410 || e.statusCode === 422)) return null;
      if (!isTransient(e)) throw e;
      this.directPausedUntil = Date.now() + DIRECT_PAUSE_MS;
      const undone = e instanceof APIError && e.code === "store_unavailable";
      if ((opts?.ifMatch || opts?.ifNoneMatch) && !undone) throw e;
      return null;
    }
  }
  /** Convenience: upload string content with sensible content-type. */
  async putString(path, content, opts) {
    return this.put(path, content, {
      ...opts,
      contentType: opts?.contentType ?? "text/plain; charset=utf-8"
    });
  }
  /**
   * Download the bytes at `path` as a Blob.  Use `URL.createObjectURL`
   * to get a temporary local URL, or persist the bytes elsewhere.
   * Bundles that just need to render an asset should use the FileObject's
   * `.url` directly instead — that's a stable public URL with no token.
   */
  async get(path, init) {
    return (await this.read(path, init)).blob;
  }
  /**
   * Like `get`, but also returns the ETag of the bytes, so a later
   * `put(path, body, { ifMatch: etag })` writes only if the file is
   * still the version that was read.
   */
  async read(path, init) {
    return this.run("files.read", () => this.readRaw(path, init));
  }
  async readRaw(path, init) {
    const { data, contentType, etag, notModified, serverTime } = await this.transport.getRaw(pathToURL(await this.base(), path), init);
    return {
      blob: new Blob([new Uint8Array(data)], { type: contentType || "application/octet-stream" }),
      contentType,
      etag,
      ...notModified ? { notModified: true } : {},
      ...serverTime !== void 0 ? { serverTime } : {}
    };
  }
  /**
   * Read a JSON file and its version in one call. A missing file is
   * `{ value: undefined, etag: undefined }`, so a first save can pass
   * `ifNoneMatch: true` and a later one `ifMatch: etag`.
   */
  async readJSON(path, init) {
    let r;
    try {
      r = await this.run("files.read", () => this.readRaw(path, init));
    } catch (e) {
      if (e?.statusCode === 404 || e?.status === 404) {
        return { value: void 0, etag: void 0 };
      }
      throw e;
    }
    const st = r.serverTime !== void 0 ? { serverTime: r.serverTime } : {};
    if (r.notModified) return { value: void 0, etag: r.etag, notModified: true, ...st };
    return { value: JSON.parse(await r.blob.text()), etag: r.etag, ...st };
  }
  /** Stat: HEAD-only object metadata. */
  async stat(path, init) {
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
      content_type: headers.get("content-type") ?? void 0,
      etag: (headers.get("etag") ?? "").replace(/"/g, "") || void 0,
      url: headers.get("x-file-url") ?? ""
    };
  }
  /** Returns true iff the path resolves to an existing object. */
  async exists(path, init) {
    const { status } = await this.run("files.exists", async () => this.transport.head(pathToURL(await this.base(), path), init));
    return status >= 200 && status < 400;
  }
  /** Delete the object at `path`.  Idempotent. */
  async del(path, init) {
    this.supersede(path);
    await this.run("files.del", async () => this.transport.deletePath(pathToURL(await this.base(), path), init));
  }
  /** List objects.  Pass an empty / omitted prefix for the root. */
  async list(opts) {
    const params = new URLSearchParams();
    if (opts?.prefix) params.set("prefix", opts.prefix);
    if (opts?.cursor) params.set("cursor", opts.cursor);
    if (opts?.limit) params.set("limit", String(opts.limit));
    if (opts?.glob) params.set("glob", opts.glob);
    const qs = params.toString();
    return this.run("files.list", async () => this.transport.getJSON(
      await this.base() + (qs ? "?" + qs : ""),
      opts?.signal ? { signal: opts.signal } : void 0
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
  async deleteMany(opts, init) {
    if (!opts.dryRun) WriteTurn.passUnder(this.fileName(opts.prefix ?? ""));
    return this.run("files.deleteMany", async () => this.transport.postJSON(
      await this.base() + "/delete",
      { prefix: opts.prefix ?? "", glob: opts.glob ?? "", ...opts.dryRun ? { dry_run: true } : {} },
      init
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
  async deleteDir(path, opts = {}) {
    const parts = String(path ?? "").split("/").filter((p) => p !== "" && p !== ".");
    if (parts.length === 0) {
      throw new Error(`files.deleteDir: name a folder ("drafts/old"); the app's root cannot be deleted this way`);
    }
    if (parts.includes("..")) throw new Error('files.deleteDir: the path must not contain ".."');
    return this.deleteMany(
      { prefix: parts.join("/") + "/", dryRun: opts.dryRun },
      opts.signal ? { signal: opts.signal } : void 0
    );
  }
  /** Atomic rename (copy + delete server-side). */
  async move(from, to, init) {
    this.supersede(from, to);
    return this.run("files.move", async () => this.transport.postJSON(await this.base() + "/move", { from, to }, init));
  }
  /** Server-side copy. */
  async copy(from, to, init) {
    this.supersede(to);
    return this.run("files.copy", async () => this.transport.postJSON(await this.base() + "/copy", { from, to }, init));
  }
  /**
   * A time-limited link to a private file that needs no token: put it in
   * `<img src>`, `<video src>` or `<a href download>`. The link is for
   * this user's copy of the file in this app; it expires after
   * `expiresIn` seconds (default one hour, at most seven days) and is
   * never cached, so it always shows the current bytes. For a permanent
   * public address use the FileObject's `url` instead.
   */
  async url(path, opts) {
    const urls = await this.urls([path], opts);
    const u = urls[path];
    if (!u) throw new Error("RunApps: no signed URL returned for " + path);
    return u;
  }
  /** Signed links for several paths at once (up to 200): `{ path: url }`. */
  async urls(paths, opts) {
    const body = { paths };
    if (opts?.expiresIn) body.expires_in = Math.floor(opts.expiresIn);
    const r = await this.run("files.sign", async () => this.transport.postJSON(
      await this.base() + "/sign",
      body,
      opts?.signal ? { signal: opts.signal } : void 0
    ));
    const out = {};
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
  async sign(opts) {
    const body = { rules: opts.rules };
    if (opts.server) body.server = true;
    if (opts.label) body.label = opts.label;
    if (opts.expiresIn) body.expires_in = Math.floor(opts.expiresIn);
    if (opts.limits) body.limits = { per_minute: opts.limits.perMinute, concurrent: opts.limits.concurrent };
    return this.run("files.sign", async () => this.transport.postJSON(
      await this.base() + "/sign",
      body,
      opts.signal ? { signal: opts.signal } : void 0
    ));
  }
  /** How often a token was used and refused since the platform last started (kept in memory only). */
  async tokenStats(id, init) {
    const base = this.project ? "/v1/p/" + encodeURIComponent(this.project) + "/file-tokens/" : "/v1/file-tokens/";
    return this.transport.getJSON(base + encodeURIComponent(id) + "/stats", init);
  }
  /**
   * Ask the gateway to fetch `srcURL` and store the body at `path`.
   * Saves a round trip vs downloading then re-uploading.  `srcURL`
   * must be a public http(s) URL (private/loopback hosts rejected).
   */
  async putFromURL(path, srcURL, opts) {
    this.supersede(path);
    return this.run("files.putFromURL", async () => this.transport.postJSON(
      await this.base() + "/put-url",
      {
        path,
        src_url: srcURL,
        content_type: opts?.contentType,
        if_none_match: opts?.ifNoneMatch,
        if_match: opts?.ifMatch
      },
      opts?.signal ? { signal: opts.signal } : void 0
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
  async batch(ops, init) {
    if (ops.length === 0) return [];
    return this.run("files.batch", () => this.batchRaw(ops, init));
  }
  async batchRaw(ops, init) {
    for (const o of ops) {
      if ("to" in o) this.supersede(o.from, o.to);
      else if (o.op === "put_url" || o.op === "del") this.supersede(o.path);
    }
    const chunkSize = 30;
    if (ops.length <= chunkSize) {
      const resp = await this.transport.postJSON(
        await this.base() + "/batch",
        { ops },
        init
      );
      return resp.results;
    }
    const all = [];
    for (let i = 0; i < ops.length; i += chunkSize) {
      const chunk = ops.slice(i, i + chunkSize);
      const resp = await this.transport.postJSON(
        await this.base() + "/batch",
        { ops: chunk },
        init
      );
      all.push(...resp.results);
    }
    return all;
  }
};

// src/embeddings.ts
var EmbeddingsService = class {
  constructor(transport, events) {
    __publicField(this, "transport", transport);
    __publicField(this, "events", events);
  }
  /**
   * Create one or more embeddings.
   *
   * ```ts
   * const r = await client.embeddings.create("text-embedding-3-small", {
   *   input: ["alpha", "beta"],
   *   dimensions: 1536,
   * });
   * for (const e of r.data) {
   *   console.log(e.index, (e.embedding as number[]).slice(0, 4));
   * }
   * console.log(`Cost: $${r.usage.total_cost.toFixed(6)}`);
   * ```
   */
  async create(model, params, init) {
    return wrapEvents(
      this.events,
      { model, capability: "embedding" },
      () => this.transport.postJSON(
        "/v1/embeddings",
        { model, ...params },
        init
      ),
      (r) => ({
        totalTokens: r.usage?.total_tokens,
        costUSD: r.usage?.total_cost
      })
    );
  }
};

// src/assets.ts
var AssetsService = class {
  constructor(transport) {
    __publicField(this, "transport", transport);
  }
  /** Verify a picture (an http(s) URL or a data: URI) for Seedance. */
  async verify(url, init) {
    return this.transport.postJSON("/v1/assets/verify", { url }, init);
  }
};

// src/activity-tracker.ts
var RATE_WINDOW_MS = 1500;
var RECENT_MAX = 20;
var ERROR_HIGHLIGHT_MS = 3e4;
var ActivityTracker = class {
  constructor() {
    __publicField(this, "active", /* @__PURE__ */ new Map());
    __publicField(this, "recent", []);
    __publicField(this, "session", {
      totalCalls: 0,
      totalCostUSD: 0,
      errorCount: 0,
      startedAt: Date.now()
    });
    /** Track most recent error wall-clock so the LED stays red for
     *  ERROR_HIGHLIGHT_MS even after the error scrolls out of recent. */
    __publicField(this, "lastErrorAt", 0);
    /** "Snapshot changed" listeners. Fired AFTER every event handler
     *  runs (start / delta / end / error), letting UIs re-render in
     *  push-mode instead of polling. Without this hook, the badge's
     *  ring/LED stayed idle until the user opened the popover —
     *  events landed in the tracker but nobody told the DOM. */
    __publicField(this, "changeListeners", /* @__PURE__ */ new Set());
    __publicField(this, "sync");
  }
  /**
   * Subscribe the tracker to a bus. Returns a single disposer that
   * unsubscribes all four handlers — callers (BrowserAuth in our
   * case) attach this on construction and dispose on teardown.
   */
  attach(events) {
    const offs = [
      events.on("request:start", (e) => {
        this.onStart(e);
        this.notify();
      }),
      events.on("request:streamDelta", (e) => {
        this.onDelta(e);
        this.notify();
      }),
      events.on("request:end", (e) => {
        this.onEnd(e);
        this.notify();
      }),
      events.on("request:error", (e) => {
        this.onError(e);
        this.notify();
      }),
      events.on("sync:state", (e) => {
        this.sync = { ...e };
        this.notify();
      })
    ];
    return () => {
      for (const o of offs) o();
    };
  }
  /**
   * Subscribe to "snapshot may have changed" notifications. Fires
   * synchronously after each event handler runs — typical consumer
   * is the badge's `requestRedraw()` which coalesces multiple
   * notifications into one rAF paint.
   *
   * Returns a disposer; call to unsubscribe.
   */
  onChange(handler) {
    this.changeListeners.add(handler);
    return () => this.changeListeners.delete(handler);
  }
  notify() {
    for (const h of this.changeListeners) {
      try {
        h();
      } catch (err) {
        console.error("[runapps sdk] ActivityTracker onChange listener threw:", err);
      }
    }
  }
  /** O(active+recent) — small in practice, fine on every frame. */
  snapshot() {
    const now = Date.now();
    return {
      active: Array.from(this.active.values()),
      recent: this.recent.slice(),
      session: { ...this.session },
      ...this.sync ? { sync: { ...this.sync } } : {},
      status: now - this.lastErrorAt < ERROR_HIGHLIGHT_MS ? "error" : this.active.size > 0 ? "active" : "idle"
    };
  }
  // ─── handlers ─────────────────────────────────────────────────
  onStart(e) {
    this.active.set(e.id, {
      id: e.id,
      model: e.model,
      capability: e.capability,
      startedAt: e.startedAt,
      streaming: e.streaming,
      tokensSoFar: 0,
      tokensPerSec: 0,
      rateSamples: []
    });
  }
  onDelta(e) {
    const call = this.active.get(e.id);
    if (!call) return;
    call.tokensSoFar = e.totalTokens;
    const now = Date.now();
    call.rateSamples.push({ t: now, tokens: e.deltaTokens });
    const cutoff = now - RATE_WINDOW_MS;
    while (call.rateSamples.length > 0 && call.rateSamples[0].t < cutoff) {
      call.rateSamples.shift();
    }
    if (call.rateSamples.length >= 2) {
      const sumTokens = call.rateSamples.reduce((s, x) => s + x.tokens, 0);
      const spanMs = now - call.rateSamples[0].t;
      call.tokensPerSec = spanMs > 0 ? sumTokens * 1e3 / spanMs : 0;
    }
  }
  onEnd(e) {
    const call = this.active.get(e.id);
    this.active.delete(e.id);
    if (e.capability === "files") return;
    this.pushRecent({
      id: e.id,
      model: e.model,
      capability: e.capability,
      latencyMs: e.latencyMs,
      totalTokens: e.totalTokens || call?.tokensSoFar || 0,
      ...e.costUSD !== void 0 && { costUSD: e.costUSD },
      ...e.finishReason !== void 0 && { finishReason: e.finishReason },
      ok: true,
      endedAt: Date.now()
    });
    this.session.totalCalls += 1;
    if (e.costUSD !== void 0) this.session.totalCostUSD += e.costUSD;
  }
  onError(e) {
    const call = this.active.get(e.id);
    this.active.delete(e.id);
    if (e.capability === "files") {
      if (e.statusCode !== 404) this.lastErrorAt = Date.now();
      return;
    }
    this.pushRecent({
      id: e.id,
      model: e.model,
      capability: e.capability,
      latencyMs: e.latencyMs,
      totalTokens: call?.tokensSoFar || 0,
      ok: false,
      errorMessage: e.error.message,
      endedAt: Date.now()
    });
    this.session.totalCalls += 1;
    this.session.errorCount += 1;
    this.lastErrorAt = Date.now();
  }
  pushRecent(c) {
    this.recent.unshift(c);
    if (this.recent.length > RECENT_MAX) this.recent.length = RECENT_MAX;
  }
};

// src/version.ts
var SDK_VERSION = "0.35.0";

// src/report.ts
var KEEP = 20;
var FRESH_ERROR_MS = 5 * 6e4;
var MAX_CONTEXT_BYTES = 6e4;
var clip = (s, n) => s.length > n ? `${s.slice(0, n)}\u2026` : s;
function withoutQueries(text2) {
  return text2.replace(/(\b[a-z][a-z0-9+.-]*:\/\/[^\s()?#]+)[?#][^\s()]*?(?=(?::\d+){0,2}(?:[\s()]|$))/gi, "$1");
}
function isNoise(name, message) {
  return name === "AbortError" || /^ResizeObserver loop/.test(message);
}
var ProblemRecorder = class {
  constructor() {
    __publicField(this, "errors", []);
    __publicField(this, "calls", []);
    __publicField(this, "lastErrorAt", 0);
    __publicField(this, "handledAt", 0);
    __publicField(this, "startedAt", Date.now());
    __publicField(this, "listeners", /* @__PURE__ */ new Set());
  }
  /** Listen to the page's uncaught errors. Returns the way to stop. */
  watch(target) {
    const onError = (e) => {
      const ev = e;
      if (typeof ev.message !== "string" || !ev.message) return;
      const err = ev.error;
      this.addError({
        kind: "error",
        name: typeof err?.name === "string" ? err.name : "",
        message: ev.message,
        ...typeof err?.stack === "string" && { stack: err.stack },
        ...ev.filename && { source: `${withoutQueries(ev.filename)}:${ev.lineno ?? 0}:${ev.colno ?? 0}` }
      });
    };
    const onRejection = (e) => {
      const reason = e.reason;
      const r = reason;
      let message;
      if (r && typeof r === "object" && typeof r.message === "string") message = r.message;
      else if (typeof reason === "string") message = reason;
      else {
        try {
          message = JSON.stringify(reason) ?? String(reason);
        } catch {
          message = String(reason);
        }
      }
      this.addError({
        kind: "rejection",
        name: r && typeof r === "object" && typeof r.name === "string" ? r.name : "",
        message,
        ...r && typeof r === "object" && typeof r.stack === "string" && { stack: r.stack }
      });
    };
    target.addEventListener("error", onError);
    target.addEventListener("unhandledrejection", onRejection);
    return () => {
      target.removeEventListener("error", onError);
      target.removeEventListener("unhandledrejection", onRejection);
    };
  }
  /** Listen to the SDK's own calls. Returns the way to stop. */
  attach(events) {
    const offs = [
      events.on("request:end", (e) => {
        if (e.capability === "files") return;
        this.addCall({ at: (/* @__PURE__ */ new Date()).toISOString(), capability: e.capability, model: e.model, ok: true, ms: Math.round(e.latencyMs) });
      }),
      events.on("request:error", (e) => {
        if (e.capability === "files" && e.statusCode === 404) return;
        this.addCall({
          at: (/* @__PURE__ */ new Date()).toISOString(),
          capability: e.capability,
          model: e.model,
          ok: false,
          ...e.statusCode !== void 0 && { status: e.statusCode },
          ms: Math.round(e.latencyMs),
          error: clip(withoutQueries(e.error?.message ?? ""), 300)
        });
      })
    ];
    return () => {
      for (const off of offs) off();
    };
  }
  /** Record an error (also what `watch` calls). */
  addError(e) {
    if (isNoise(e.name ?? "", e.message)) return;
    const message = clip(withoutQueries(e.message), 500);
    const at = (/* @__PURE__ */ new Date()).toISOString();
    const last = this.errors[this.errors.length - 1];
    if (last && last.message === message && last.kind === e.kind) {
      last.count = (last.count ?? 1) + 1;
      last.at = at;
    } else {
      this.errors.push({
        at,
        kind: e.kind,
        message,
        ...e.stack && { stack: clip(withoutQueries(e.stack), 1500) },
        ...e.source && { source: clip(withoutQueries(e.source), 300) }
      });
      if (this.errors.length > KEEP) this.errors.shift();
    }
    this.lastErrorAt = Date.now();
    this.notify();
  }
  addCall(c) {
    this.calls.push(c);
    if (this.calls.length > KEEP) this.calls.shift();
  }
  /** An uncaught error happened in the last few minutes and no report
   *  was opened since: the badge offers to report it. */
  hasFreshError(now = Date.now()) {
    return this.lastErrorAt > this.handledAt && now - this.lastErrorAt < FRESH_ERROR_MS;
  }
  /** The user opened the report window (or sent one): stop offering. */
  markHandled() {
    this.handledAt = Date.now();
    this.notify();
  }
  /** Oldest first. */
  snapshot() {
    return { errors: this.errors.map((e) => ({ ...e })), calls: this.calls.map((c) => ({ ...c })) };
  }
  /** What a report carries, small enough for the server to take. */
  context() {
    const { errors, calls } = this.snapshot();
    const w = typeof window !== "undefined" ? window : void 0;
    const nav = typeof navigator !== "undefined" ? navigator : void 0;
    const ctx = {
      sdk: SDK_VERSION,
      ...nav?.language && { lang: nav.language },
      ...w && typeof w.innerWidth === "number" && { viewport: [w.innerWidth, w.innerHeight] },
      ...w && typeof w.devicePixelRatio === "number" && { dpr: w.devicePixelRatio },
      ...nav && typeof nav.onLine === "boolean" && { online: nav.onLine },
      open_s: Math.round((Date.now() - this.startedAt) / 1e3),
      errors,
      calls
    };
    return fitContext(ctx);
  }
  onChange(cb) {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }
  notify() {
    for (const cb of this.listeners) {
      try {
        cb();
      } catch {
      }
    }
  }
};
var byteLength = (s) => typeof TextEncoder !== "undefined" ? new TextEncoder().encode(s).length : s.length * 3;
function fitContext(ctx, max = MAX_CONTEXT_BYTES) {
  const out = { ...ctx, errors: [...ctx.errors], calls: [...ctx.calls] };
  const tooBig = () => byteLength(JSON.stringify(out)) > max;
  while (tooBig() && out.errors.length > 3) out.errors.shift();
  if (tooBig()) out.errors = out.errors.map(({ stack: _stack, ...rest }) => rest);
  while (tooBig() && out.calls.length > 0) out.calls.shift();
  while (tooBig() && out.errors.length > 0) out.errors.shift();
  return out;
}
var ReportService = class {
  constructor(transport, recorder, opts = {}) {
    __publicField(this, "transport", transport);
    __publicField(this, "opts", opts);
    /** What the page remembers for a report. */
    __publicField(this, "recorder");
    this.recorder = recorder;
  }
  /** The app's build, as the client was told. */
  get appVersion() {
    return this.opts.appVersion ?? "";
  }
  /** The path a report says it came from. Never the query or the hash:
   *  they can hold what the user typed. */
  page() {
    try {
      return typeof location !== "undefined" ? location.pathname : "";
    } catch {
      return "";
    }
  }
  /** Open the SDK's report window. Does nothing outside a browser. */
  open(prefill) {
    this.opts.openDialog?.(this, prefill);
  }
  /** Send a report to the app's creator. Needs the app's own sign-in. */
  async send(input, init) {
    const message = input.message.trim();
    if (!message) throw new Error("runapps: a report needs a message");
    const form = new FormData();
    form.append("message", message);
    form.append("app_version", this.appVersion);
    form.append("page", input.page ?? this.page());
    form.append("context", JSON.stringify(this.recorder.context()));
    if (input.screenshot) {
      const ext = input.screenshot.type === "image/png" ? "png" : input.screenshot.type === "image/webp" ? "webp" : "jpg";
      form.append("screenshot", input.screenshot, `screenshot.${ext}`);
    }
    const res = await this.transport.postMultipart("/v1/reports", form, init);
    this.recorder.markHandled();
    return res;
  }
};

// src/sync/codec.ts
var TAG = "$rt";
var BIN_CTORS = {
  ArrayBuffer: (b) => b,
  Uint8Array: (b) => new Uint8Array(b),
  Int8Array: (b) => new Int8Array(b),
  Uint8ClampedArray: (b) => new Uint8ClampedArray(b),
  Int16Array: (b) => new Int16Array(b),
  Uint16Array: (b) => new Uint16Array(b),
  Int32Array: (b) => new Int32Array(b),
  Uint32Array: (b) => new Uint32Array(b),
  Float32Array: (b) => new Float32Array(b),
  Float64Array: (b) => new Float64Array(b),
  BigInt64Array: (b) => new BigInt64Array(b),
  BigUint64Array: (b) => new BigUint64Array(b),
  DataView: (b) => new DataView(b)
};
var F16 = globalThis.Float16Array;
if (F16) BIN_CTORS.Float16Array = (b) => new F16(b);
var ERROR_CTORS = {
  Error,
  EvalError,
  RangeError,
  ReferenceError,
  SyntaxError,
  TypeError,
  URIError
};
function bytesToBase642(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 32768) {
    s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  }
  return btoa(s);
}
function base64ToBytes3(b64) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
function isPlainObject(v) {
  if (v === null || typeof v !== "object") return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}
async function encodeValue(value, sink) {
  return encodeInner(value, sink, /* @__PURE__ */ new WeakSet());
}
function toStringTag(v) {
  return Object.prototype.toString.call(v).slice(8, -1);
}
async function encodeInner(value, sink, path) {
  if (value === void 0) return { [TAG]: "undef" };
  if (value === null) return null;
  switch (typeof value) {
    case "string":
    case "boolean":
      return value;
    case "number":
      if (Number.isNaN(value)) return { [TAG]: "num", v: "NaN" };
      if (value === Infinity) return { [TAG]: "num", v: "Infinity" };
      if (value === -Infinity) return { [TAG]: "num", v: "-Infinity" };
      if (Object.is(value, -0)) return { [TAG]: "num", v: "-0" };
      return value;
    case "bigint":
      return { [TAG]: "bigint", v: value.toString() };
    case "function":
    case "symbol":
      throw new TypeError(`runapps sync: ${typeof value} values cannot be stored`);
  }
  const obj = value;
  if (path.has(obj)) throw new TypeError("runapps sync: a value that contains itself cannot be synced");
  if (value instanceof Date) {
    const t = value.getTime();
    return { [TAG]: "date", v: Number.isNaN(t) ? "invalid" : t };
  }
  if (value instanceof RegExp) return { [TAG]: "re", s: value.source, f: value.flags };
  if (typeof Blob !== "undefined" && value instanceof Blob) {
    if (!sink) throw new TypeError("runapps sync: Blob values need a blob sink");
    const ref = await sink(value);
    const out = { [TAG]: "blob", r: ref.ref, t: ref.type, s: ref.size };
    const f = value;
    if (typeof File !== "undefined" && value instanceof File) {
      out.n = f.name;
      out.m = f.lastModified;
    }
    return out;
  }
  if (value instanceof Error) {
    const e = value;
    path.add(obj);
    try {
      const out = { [TAG]: "err", n: ERROR_CTORS[e.name] ? e.name : "Error", m: String(e.message) };
      if (typeof e.stack === "string") out.st = e.stack;
      if ("cause" in e) out.c = await encodeInner(e.cause, sink, path);
      return out;
    } finally {
      path.delete(obj);
    }
  }
  if (value instanceof Number || value instanceof String || value instanceof Boolean || typeof BigInt !== "undefined" && toStringTag(obj) === "BigInt") {
    return { [TAG]: "box", v: await encodeInner(value.valueOf(), sink, path) };
  }
  if (typeof ImageData !== "undefined" && value instanceof ImageData) {
    const out = { [TAG]: "img", w: value.width, h: value.height, v: bytesToBase642(new Uint8Array(value.data.buffer, value.data.byteOffset, value.data.byteLength)) };
    const cs = value.colorSpace;
    if (cs) out.cs = cs;
    return out;
  }
  if (value instanceof ArrayBuffer) {
    return { [TAG]: "bin", c: "ArrayBuffer", v: bytesToBase642(new Uint8Array(value)) };
  }
  if (ArrayBuffer.isView(value)) {
    const name = value.constructor.name;
    if (!(name in BIN_CTORS)) throw new TypeError(`runapps sync: unsupported binary type ${name}`);
    const bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    return { [TAG]: "bin", c: name, v: bytesToBase642(bytes) };
  }
  path.add(obj);
  try {
    return await encodeContainer(value, sink, path);
  } finally {
    path.delete(obj);
  }
}
async function encodeContainer(value, sink, path) {
  if (value instanceof Map) {
    const v = [];
    for (const [k, x] of value) v.push([await encodeInner(k, sink, path), await encodeInner(x, sink, path)]);
    return { [TAG]: "map", v };
  }
  if (value instanceof Set) {
    const v = [];
    for (const x of value) v.push(await encodeInner(x, sink, path));
    return { [TAG]: "set", v };
  }
  if (Array.isArray(value)) {
    const out2 = new Array(value.length);
    for (let i = 0; i < value.length; i++) out2[i] = await encodeInner(value[i], sink, path);
    return out2;
  }
  if (isPlainObject(value)) {
    const needsWrap = Object.prototype.hasOwnProperty.call(value, TAG);
    const out2 = {};
    for (const k of Object.keys(value)) defineOwn(out2, k, await encodeInner(value[k], sink, path));
    return needsWrap ? { [TAG]: "obj", v: out2 } : out2;
  }
  const tag = toStringTag(value);
  if (tag !== "Object" && tag !== "Arguments") {
    throw new TypeError(`runapps sync: ${tag} values cannot be synced`);
  }
  const out = {};
  for (const k of Object.keys(value)) defineOwn(out, k, await encodeInner(value[k], sink, path));
  return out;
}
function defineOwn(o, k, v) {
  Object.defineProperty(o, k, { value: v, writable: true, enumerable: true, configurable: true });
}
async function decodeValue(value, source) {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) {
    const out2 = new Array(value.length);
    for (let i = 0; i < value.length; i++) out2[i] = await decodeValue(value[i], source);
    return out2;
  }
  const obj = value;
  const tag = obj[TAG];
  if (typeof tag === "string") {
    const t = obj;
    switch (t[TAG]) {
      case "undef":
        return void 0;
      case "date":
        return t.v === "invalid" ? /* @__PURE__ */ new Date(NaN) : new Date(t.v);
      case "num":
        return t.v === "NaN" ? NaN : t.v === "Infinity" ? Infinity : t.v === "-Infinity" ? -Infinity : -0;
      case "bigint":
        return BigInt(t.v);
      case "re":
        return new RegExp(t.s, t.f);
      case "bin": {
        const bytes = base64ToBytes3(t.v);
        const buf = new ArrayBuffer(bytes.byteLength);
        new Uint8Array(buf).set(bytes);
        const make = BIN_CTORS[t.c];
        if (!make) throw new TypeError(`runapps sync: unsupported binary type ${t.c}`);
        return make(buf);
      }
      case "map": {
        const m = /* @__PURE__ */ new Map();
        for (const pair of t.v) {
          m.set(await decodeValue(pair[0], source), await decodeValue(pair[1], source));
        }
        return m;
      }
      case "set": {
        const s = /* @__PURE__ */ new Set();
        for (const x of t.v) s.add(await decodeValue(x, source));
        return s;
      }
      case "blob": {
        if (!source) throw new TypeError("runapps sync: Blob values need a blob source");
        const blob = await source({ ref: t.r, type: t.t, size: t.s });
        if (t.n !== void 0 && typeof File !== "undefined") {
          return new File([blob], t.n, { type: t.t, lastModified: t.m ?? Date.now() });
        }
        return blob;
      }
      case "err": {
        const C = ERROR_CTORS[t.n] ?? Error;
        const e = new C(t.m);
        if (t.st !== void 0) defineOwn(e, "stack", t.st);
        if ("c" in t) defineOwn(e, "cause", await decodeValue(t.c, source));
        return e;
      }
      case "box":
        return Object(await decodeValue(t.v, source));
      case "img": {
        const bytes = base64ToBytes3(t.v);
        const data = new Uint8ClampedArray(new ArrayBuffer(bytes.byteLength));
        data.set(bytes);
        if (typeof ImageData === "undefined") return { width: t.w, height: t.h, data };
        return new ImageData(data, t.w, t.h, t.cs ? { colorSpace: t.cs } : void 0);
      }
      case "obj":
        return decodeValue(t.v, source);
    }
  }
  const out = {};
  for (const k of Object.keys(obj)) defineOwn(out, k, await decodeValue(obj[k], source));
  return out;
}
function encodeKey(key) {
  if (typeof key === "number") {
    if (Number.isNaN(key)) throw new TypeError("runapps sync: NaN is not a valid key");
    return key;
  }
  if (typeof key === "string") return key;
  if (key instanceof Date) return { [TAG]: "date", v: key.getTime() };
  if (key instanceof ArrayBuffer) return { [TAG]: "bin", c: "ArrayBuffer", v: bytesToBase642(new Uint8Array(key)) };
  if (ArrayBuffer.isView(key)) {
    return {
      [TAG]: "bin",
      c: "ArrayBuffer",
      v: bytesToBase642(new Uint8Array(key.buffer, key.byteOffset, key.byteLength))
    };
  }
  if (Array.isArray(key)) return key.map((k) => encodeKey(k));
  throw new TypeError("runapps sync: invalid IndexedDB key");
}
function decodeKey(encoded) {
  if (typeof encoded === "number" || typeof encoded === "string") return encoded;
  if (Array.isArray(encoded)) return encoded.map(decodeKey);
  if (encoded && typeof encoded === "object") {
    const t = encoded;
    if (t[TAG] === "date") return new Date(t.v);
    if (t[TAG] === "bin") {
      const bytes = base64ToBytes3(t.v);
      const buf = new ArrayBuffer(bytes.byteLength);
      new Uint8Array(buf).set(bytes);
      return buf;
    }
  }
  throw new TypeError("runapps sync: invalid encoded key");
}
function keyId(key) {
  return JSON.stringify(encodeKey(key));
}
function hash32(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function deepEqual(a, b, depth = 0) {
  if (Object.is(a, b)) return true;
  if (depth > 200) throw new RangeError("runapps sync: value too deep to compare");
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return false;
  if (a instanceof Date || b instanceof Date) {
    return a instanceof Date && b instanceof Date && Object.is(a.getTime(), b.getTime());
  }
  if (typeof Blob !== "undefined" && (a instanceof Blob || b instanceof Blob)) return false;
  if (ArrayBuffer.isView(a) || a instanceof ArrayBuffer || ArrayBuffer.isView(b) || b instanceof ArrayBuffer) {
    const toBytes = (x) => x instanceof ArrayBuffer ? new Uint8Array(x) : ArrayBuffer.isView(x) ? new Uint8Array(x.buffer, x.byteOffset, x.byteLength) : null;
    const ba = toBytes(a);
    const bb = toBytes(b);
    if (!ba || !bb || ba.length !== bb.length || a.constructor !== b.constructor) return false;
    for (let i = 0; i < ba.length; i++) if (ba[i] !== bb[i]) return false;
    return true;
  }
  if (a instanceof Map || b instanceof Map) {
    if (!(a instanceof Map && b instanceof Map) || a.size !== b.size) return false;
    for (const [k, v] of a) if (!b.has(k) || !deepEqual(v, b.get(k), depth + 1)) return false;
    return true;
  }
  if (a instanceof Set || b instanceof Set) {
    if (!(a instanceof Set && b instanceof Set) || a.size !== b.size) return false;
    for (const v of a) if (!b.has(v)) return false;
    return true;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!(Array.isArray(a) && Array.isArray(b)) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!deepEqual(a[i], b[i], depth + 1)) return false;
    return true;
  }
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (const k of ka) {
    if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
    if (!deepEqual(a[k], b[k], depth + 1)) return false;
  }
  return true;
}
function changedFields(prior, value) {
  if (!isPlainObject(prior) || !isPlainObject(value)) return void 0;
  const out = [];
  try {
    for (const k of /* @__PURE__ */ new Set([...Object.keys(prior), ...Object.keys(value)])) {
      const inP = Object.prototype.hasOwnProperty.call(prior, k);
      const inV = Object.prototype.hasOwnProperty.call(value, k);
      if (inP !== inV || !deepEqual(prior[k], value[k])) out.push(k);
    }
  } catch {
    return void 0;
  }
  return out;
}
function injectKey(value, keyPath, key) {
  if (value === null || typeof value !== "object") return false;
  const parts = keyPath.split(".");
  let cur = value;
  for (let i = 0; i < parts.length - 1; i++) {
    const p = parts[i];
    if (cur[p] === void 0) cur[p] = {};
    const next = cur[p];
    if (next === null || typeof next !== "object") return false;
    cur = next;
  }
  cur[parts[parts.length - 1]] = key;
  return true;
}
function extractKey(value, keyPath) {
  if (keyPath === null || keyPath === void 0) return void 0;
  const one = (path) => {
    let cur = value;
    if (path === "") return cur;
    for (const part of path.split(".")) {
      if (cur === null || typeof cur !== "object") return void 0;
      cur = cur[part];
    }
    return cur;
  };
  if (Array.isArray(keyPath)) {
    const parts = keyPath.map(one);
    return parts.some((p) => p === void 0) ? void 0 : parts;
  }
  const k = one(keyPath);
  return k === void 0 ? void 0 : k;
}

// src/ui-text.ts
var EN = {
  signedIn: "Signed in",
  signedInWith: "Signed in with RunApps",
  dashboard: "Open dashboard \u2192",
  signOut: "Sign out",
  active: "Active",
  inFlight: "{n} in flight",
  noneInFlight: "No calls in flight.",
  recent: "Recent",
  lastN: "last {n}",
  nothingYet: "Nothing yet this session.",
  sync: "Sync",
  synced: "synced {time}",
  syncOff: "Not signed in",
  syncIdle: "Up to date",
  syncing: "Syncing\u2026",
  syncOffline: "Offline",
  syncRetrying: "Retrying",
  pending: "{n} pending",
  session: "Session",
  calls: "{n} calls",
  call: "1 call",
  errors: "{n} errors",
  error: "1 error",
  justNow: "just now",
  secondsAgo: "{n}s ago",
  minutesAgo: "{n}m ago",
  hoursAgo: "{n}h ago",
  report: "Report a problem",
  reportAfterError: "Report this error",
  reportTitle: "Report a problem",
  reportIntro: "Goes to the people who make this app.",
  reportPlaceholder: "What happened? What were you doing when it did?",
  reportMessageLabel: "What went wrong",
  capture: "Capture this page",
  capturing: "Capturing\u2026",
  choose: "Choose a picture",
  pasteHint: "or paste one",
  screenshot: "Screenshot",
  removeScreenshot: "Remove the screenshot",
  notAPicture: "That file is not a picture.",
  captureFailed: "The page could not be captured. Choose or paste a picture instead.",
  alsoSent: "Also sent",
  alsoSentHint: "to help find the cause",
  sentVersion: "App version",
  sentPage: "Page",
  sentBrowser: "Browser",
  sentErrors: "Errors in this page",
  sentCalls: "Last calls",
  none: "none",
  failed: "failed",
  ok: "ok",
  cancel: "Cancel",
  send: "Send",
  sending: "Sending\u2026",
  sent: "Sent. Thank you.",
  needMessage: "Say what went wrong first.",
  sendFailed: "The report was not sent: {error}",
  tooMany: "You have sent many reports in the last hour. Try again later.",
  signInFirst: "Sign in to send a report.",
  close: "Close"
};
var ZH = {
  signedIn: "\u5DF2\u767B\u5F55",
  signedInWith: "\u5DF2\u901A\u8FC7 RunApps \u767B\u5F55",
  dashboard: "\u6253\u5F00\u540E\u53F0 \u2192",
  signOut: "\u9000\u51FA\u767B\u5F55",
  active: "\u8FDB\u884C\u4E2D",
  inFlight: "{n} \u4E2A\u8FDB\u884C\u4E2D",
  noneInFlight: "\u6CA1\u6709\u8FDB\u884C\u4E2D\u7684\u8C03\u7528\u3002",
  recent: "\u6700\u8FD1",
  lastN: "\u6700\u8FD1 {n} \u6B21",
  nothingYet: "\u672C\u6B21\u6253\u5F00\u8FD8\u6CA1\u6709\u8C03\u7528\u3002",
  sync: "\u540C\u6B65",
  synced: "{time}\u540C\u6B65",
  syncOff: "\u672A\u767B\u5F55",
  syncIdle: "\u5DF2\u662F\u6700\u65B0",
  syncing: "\u540C\u6B65\u4E2D\u2026",
  syncOffline: "\u79BB\u7EBF",
  syncRetrying: "\u91CD\u8BD5\u4E2D",
  pending: "{n} \u9879\u5F85\u540C\u6B65",
  session: "\u672C\u6B21",
  calls: "{n} \u6B21\u8C03\u7528",
  call: "1 \u6B21\u8C03\u7528",
  errors: "{n} \u6B21\u5931\u8D25",
  error: "1 \u6B21\u5931\u8D25",
  justNow: "\u521A\u521A",
  secondsAgo: "{n} \u79D2\u524D",
  minutesAgo: "{n} \u5206\u949F\u524D",
  hoursAgo: "{n} \u5C0F\u65F6\u524D",
  report: "\u62A5\u544A\u95EE\u9898",
  reportAfterError: "\u62A5\u544A\u521A\u624D\u7684\u9519\u8BEF",
  reportTitle: "\u62A5\u544A\u95EE\u9898",
  reportIntro: "\u4F1A\u53D1\u7ED9\u8FD9\u4E2A\u5E94\u7528\u7684\u4F5C\u8005\u3002",
  reportPlaceholder: "\u53D1\u751F\u4E86\u4EC0\u4E48\uFF1F\u5F53\u65F6\u4F60\u5728\u505A\u4EC0\u4E48\uFF1F",
  reportMessageLabel: "\u95EE\u9898\u63CF\u8FF0",
  capture: "\u622A\u53D6\u5F53\u524D\u9875\u9762",
  capturing: "\u6B63\u5728\u622A\u53D6\u2026",
  choose: "\u9009\u62E9\u56FE\u7247",
  pasteHint: "\u4E5F\u53EF\u4EE5\u76F4\u63A5\u7C98\u8D34",
  screenshot: "\u622A\u56FE",
  removeScreenshot: "\u79FB\u9664\u622A\u56FE",
  notAPicture: "\u8FD9\u4E2A\u6587\u4EF6\u4E0D\u662F\u56FE\u7247\u3002",
  captureFailed: "\u6CA1\u80FD\u622A\u5230\u9875\u9762\uFF0C\u8BF7\u6539\u7528\u9009\u62E9\u56FE\u7247\u6216\u7C98\u8D34\u3002",
  alsoSent: "\u4E00\u5E76\u53D1\u9001",
  alsoSentHint: "\u7528\u6765\u67E5\u627E\u539F\u56E0",
  sentVersion: "\u5E94\u7528\u7248\u672C",
  sentPage: "\u9875\u9762",
  sentBrowser: "\u6D4F\u89C8\u5668",
  sentErrors: "\u9875\u9762\u91CC\u7684\u62A5\u9519",
  sentCalls: "\u6700\u8FD1\u7684\u8C03\u7528",
  none: "\u65E0",
  failed: "\u5931\u8D25",
  ok: "\u6210\u529F",
  cancel: "\u53D6\u6D88",
  send: "\u53D1\u9001",
  sending: "\u6B63\u5728\u53D1\u9001\u2026",
  sent: "\u5DF2\u53D1\u9001\uFF0C\u8C22\u8C22\u3002",
  needMessage: "\u8BF7\u5148\u5199\u4E0B\u9047\u5230\u7684\u95EE\u9898\u3002",
  sendFailed: "\u6CA1\u6709\u53D1\u51FA\u53BB\uFF1A{error}",
  tooMany: "\u4F60\u5728\u4E00\u5C0F\u65F6\u5185\u53D1\u9001\u7684\u62A5\u544A\u592A\u591A\u4E86\uFF0C\u8BF7\u7A0D\u540E\u518D\u8BD5\u3002",
  signInFirst: "\u767B\u5F55\u540E\u624D\u80FD\u53D1\u9001\u62A5\u544A\u3002",
  close: "\u5173\u95ED"
};
function uiLang() {
  let lang = "";
  try {
    lang = typeof document !== "undefined" && document.documentElement?.lang || typeof navigator !== "undefined" && navigator.language || "";
  } catch {
  }
  return /^zh\b/i.test(lang) ? "zh" : "en";
}
function ui(key, vars) {
  let s = (uiLang() === "zh" ? ZH : EN)[key];
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

// src/browser-auth.ts
var TOKEN_REFRESH_MARGIN_S = 60;
var STORAGE_KEY_BASE = "__runapps_auth_v1__";
var POPUP_NAME = "runapps-signin";
var POPUP_PARAM = "runapps_popup";
var POPUP_CALLBACK_PATH = "/__runapps/signin.html";
var hasCallbackPage = (hostname) => /\.runapps\.dev$/i.test(hostname) || /\.localhost$/i.test(hostname);
var LEGACY_STORAGE_KEY_BASE = "__runjobs_auth_v1__";
var SIGNED_OUT_KEY_BASE = "__runapps_signed_out_v1__";
var LEGACY_SIGNED_OUT_KEY_BASE = "__runjobs_signed_out_v1__";
function storageKey(project) {
  return project ? `${STORAGE_KEY_BASE}:${project}` : STORAGE_KEY_BASE;
}
function signedOutKey(project) {
  return project ? `${SIGNED_OUT_KEY_BASE}:${project}` : SIGNED_OUT_KEY_BASE;
}
function legacyStorageKey(project) {
  return project ? `${LEGACY_STORAGE_KEY_BASE}:${project}` : LEGACY_STORAGE_KEY_BASE;
}
function legacySignedOutKey(project) {
  return project ? `${LEGACY_SIGNED_OUT_KEY_BASE}:${project}` : LEGACY_SIGNED_OUT_KEY_BASE;
}
var BrowserAuth = class {
  constructor(opts = {}) {
    __publicField(this, "origin");
    __publicField(this, "hideBadge");
    __publicField(this, "project");
    __publicField(this, "events");
    /** Lazily-constructed when events are present — drives the badge's
     *  activity ring / LED / popover. nullable for tests / non-browser. */
    __publicField(this, "tracker");
    __publicField(this, "badgePosition");
    __publicField(this, "report");
    __publicField(this, "token", null);
    __publicField(this, "expiresAt", 0);
    __publicField(this, "signInMode");
    __publicField(this, "popupWait", null);
    __publicField(this, "popupOpenedAt", 0);
    __publicField(this, "userInfo", null);
    __publicField(this, "listeners", []);
    __publicField(this, "identityListeners", []);
    __publicField(this, "parentHandshake", null);
    __publicField(this, "signingIn", false);
    /** The token held now, if fresh — never signs in. */
    __publicField(this, "peekToken", () => this.tokenIsFresh() ? this.token : null);
    /** Public token-fetcher; pass to RunApps as `apiKeyResolver`. */
    __publicField(this, "getToken", async () => {
      if (this.tokenIsFresh()) return this.token;
      if (this.isSignedOut() && !(this.signInMode === "popup" && !this.inIframe())) {
        throw new Error("RunApps: signed out \u2014 call client.signIn() to authenticate");
      }
      if (this.inIframe()) {
        try {
          if (this.parentHandshake) {
            await this.parentHandshake;
            this.parentHandshake = null;
          }
          if (!this.tokenIsFresh()) {
            await this.requestTokenFromParent();
          }
        } catch {
        }
        if (this.tokenIsFresh()) return this.token;
        throw new Error("RunApps: could not obtain a token from the dashboard");
      }
      if (this.parentHandshake) {
        await this.parentHandshake;
        if (this.tokenIsFresh()) return this.token;
      }
      if (this.signInMode === "popup") {
        await this.signInPopup();
        if (this.tokenIsFresh()) return this.token;
        throw new Error("RunApps: sign-in did not complete");
      }
      this.signIn();
      return new Promise(() => {
      });
    });
    this.origin = (opts.origin ?? "https://www.runapps.ai").replace(/\/$/, "");
    this.hideBadge = !!opts.hideBadge;
    this.project = opts.project ?? null;
    this.events = opts.events ?? null;
    this.badgePosition = opts.badgePosition ?? "bottom-right";
    this.report = opts.report ?? null;
    this.signInMode = opts.signInMode ?? "redirect";
    if (this.events && !this.hideBadge) {
      this.tracker = new ActivityTracker();
      this.tracker.attach(this.events);
    } else {
      this.tracker = null;
    }
    if (typeof window === "undefined") return;
    this.loadPersisted();
    if (typeof window.addEventListener === "function") window.addEventListener("storage", (e) => {
      if (e.key !== storageKey(this.project)) return;
      if (e.newValue) {
        const before = this.token;
        const beforeUser = this.userInfo?.id;
        this.loadPersisted();
        if (this.tokenIsFresh() && (this.token !== before || this.userInfo?.id !== beforeUser)) {
          if (this.userInfo && !this.hideBadge) this.renderBadge();
          this.notifyTokenChange();
        }
      } else if (this.token) {
        this.token = null;
        this.expiresAt = 0;
        this.userInfo = null;
        this.parentHandshake = null;
        this.removeBadge();
        this.notifyTokenChange();
      }
    });
    if (this.consumeFragment()) {
      this.clearSignedOut();
      if (new URLSearchParams(location.search).has(POPUP_PARAM)) {
        this.finishPopup();
        return;
      }
    }
    if (this.isSignedOut()) {
    } else if (this.inIframe() && !this.tokenIsFresh()) {
      this.parentHandshake = this.requestTokenFromParent().catch(() => {
      });
    } else if (this.tokenIsFresh() && this.userInfo && !this.hideBadge) {
      this.renderBadge();
    }
  }
  /** Subscribe to (re)acquisition events. Returns an unsubscribe fn. */
  onTokenChange(handler) {
    this.listeners.push(handler);
    return () => {
      const i = this.listeners.indexOf(handler);
      if (i >= 0) this.listeners.splice(i, 1);
    };
  }
  /** @internal Subscribe to any change of who is signed in, including
   *  a sign-in or sign-out in another tab. */
  onIdentityChange(handler) {
    this.identityListeners.push(handler);
    return () => {
      const i = this.identityListeners.indexOf(handler);
      if (i >= 0) this.identityListeners.splice(i, 1);
    };
  }
  /** Currently-authenticated user, or null. */
  get user() {
    return this.userInfo;
  }
  /**
   * True iff a cached bearer token is present AND not within the
   * 60-second pre-expiry refresh margin.  Use this — not `user !==
   * null` — to decide whether to show "please sign in" UI: the user
   * metadata is only populated when the SDK was fed fresh user info
   * (post-redirect fragment carries it; iframe handshake carries it;
   * an older localStorage save format may have persisted only the
   * token).  A token without metadata is still a fully-usable
   * session — every gateway call will succeed — and prompting the
   * user to sign in there causes a redirect that loses session
   * continuity for no reason.
   */
  hasFreshToken() {
    return this.tokenIsFresh();
  }
  /**
   * A stable id for whose data is on this browser, or null when nobody
   * is signed in. The user's id when the grant carried one; otherwise
   * derived from the token, which is bound to one user and one app and
   * never rotates. Used by Sync to tell an account switch.
   */
  ownerId() {
    if (!this.tokenIsFresh()) return null;
    if (this.userInfo?.id) return this.userInfo.id;
    return "t" + hash32(this.token).toString(36);
  }
  /**
   * Clear the cached token / user / badge and the persisted copy in
   * localStorage.  Next gateway call will trigger a redirect to the
   * grant page — i.e. the standard sign-in flow.  Wire this to a
   * "Sign out" button in the bundle's settings UI.
   *
   * Does NOT redirect on its own; the bundle decides whether to
   * also navigate the user (e.g. to a logged-out splash page) or
   * just refresh state and let the next API call re-prompt.
   */
  signOut() {
    this.token = null;
    this.expiresAt = 0;
    this.userInfo = null;
    this.parentHandshake = null;
    this.signingIn = false;
    this.clearPersisted();
    this.markSignedOut();
    this.removeBadge();
  }
  /**
   * Drop the in-memory + persisted token without setting the sticky
   * "signed out" flag.  Used by the transport layer when the gateway
   * returns 401 (token revoked server-side, e.g. user unsubscribed in
   * another tab).  The next `getToken()` will trigger the standard
   * `signIn()` redirect-grant flow and the user re-auths transparently.
   */
  invalidate() {
    this.token = null;
    this.expiresAt = 0;
    this.userInfo = null;
    this.parentHandshake = null;
    this.signingIn = false;
    this.clearPersisted();
  }
  /** Start the grant flow: a redirect (default) or, in popup mode, a
   *  popup window — then the returned promise resolves once the token
   *  has arrived (and rejects if the popup is closed first). */
  signIn() {
    if (typeof window === "undefined") return;
    if (this.signInMode === "popup") return this.signInPopup();
    if (this.signingIn) return;
    this.clearSignedOut();
    this.signingIn = true;
    location.href = this.grantUrlForThisPage();
  }
  grantUrlForThisPage(popup = false) {
    let ret = location.href.split("#")[0] ?? location.href;
    if (popup) {
      if (hasCallbackPage(location.hostname)) {
        const q = new URLSearchParams({ key: storageKey(this.project), origin: this.origin });
        ret = location.origin + POPUP_CALLBACK_PATH + "?" + q.toString();
      } else {
        const u = new URL(ret);
        u.searchParams.set(POPUP_PARAM, "1");
        ret = u.toString();
      }
    }
    const scheme = window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    return this.buildGrantUrl({
      pageOrigin: location.origin,
      app: location.host,
      redirectTo: ret,
      scheme
    });
  }
  /** Popup grant flow. One popup at a time; concurrent callers share it. */
  signInPopup() {
    const now = Date.now();
    if (this.popupWait && now - this.popupOpenedAt < 3e3) return this.popupWait;
    this.clearSignedOut();
    const key = storageKey(this.project);
    const open = () => window.open(this.grantUrlForThisPage(true), POPUP_NAME, "popup=yes,width=520,height=700");
    let win = open();
    if (!win) {
      if (this.popupWait) return this.popupWait;
      this.popupWait = this.waitForUserGesture().then(() => {
        this.popupWait = null;
        win = open();
        if (!win) {
          this.signingIn = true;
          location.href = this.grantUrlForThisPage();
          return new Promise(() => {
          });
        }
        return this.waitForPopupToken(key, Date.now());
      });
      return this.popupWait;
    }
    if (this.popupWait) {
      this.popupOpenedAt = now;
      return this.popupWait;
    }
    return this.waitForPopupToken(key, now);
  }
  /** Resolves on the next click, tap or key press anywhere in the page. */
  waitForUserGesture() {
    return new Promise((resolve) => {
      const types = ["pointerdown", "keydown", "touchend"];
      const handler = () => {
        for (const t of types) window.removeEventListener(t, handler, true);
        resolve();
      };
      for (const t of types) window.addEventListener(t, handler, true);
    });
  }
  waitForPopupToken(key, openedAt) {
    this.popupOpenedAt = openedAt;
    this.popupWait = new Promise((resolve) => {
      let timer = 0;
      const adopt = () => {
        const before = this.token;
        this.loadPersisted();
        if (!this.tokenIsFresh()) return false;
        if (this.token !== before) this.setToken(this.token, this.expiresAt, this.userInfo ?? void 0);
        else if (this.userInfo && !this.hideBadge) this.renderBadge();
        window.removeEventListener("storage", onStorage);
        window.clearInterval(timer);
        this.popupWait = null;
        resolve();
        return true;
      };
      const onStorage = (e) => {
        if (e.key === key && e.newValue) adopt();
      };
      window.addEventListener("storage", onStorage);
      timer = window.setInterval(adopt, 1e3);
    });
    return this.popupWait;
  }
  /** Inside the popup, after the token landed: close, or say so. */
  finishPopup() {
    try {
      window.close();
    } catch {
    }
    if (window.closed) return;
    try {
      window.stop();
    } catch {
    }
    try {
      document.open();
      document.write(
        '<!doctype html><html><head><meta charset="utf-8"><title>Signed in</title></head><body style="margin:0;display:flex;align-items:center;justify-content:center;height:100vh;font:15px/1.5 -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;color:#333;background:#fafafa;text-align:center"><div><p>Signed in. You can go back to the app.</p><button onclick="window.close()" style="padding:8px 16px;font:inherit;border:1px solid #ccc;border-radius:8px;background:#fff;cursor:pointer">Close this window</button></div></body></html>'
      );
      document.close();
    } catch {
    }
  }
  /**
   * Build the `/api/sdk/grant?…` URL the user is redirected to.  Split
   * out so tests can assert URL formation without a `window` context;
   * `signIn` is the only production caller.
   *
   * Public surface, but namespaced under `_buildGrantUrlForTest` so it
   * doesn't show up in IntelliSense as a normal API.
   */
  _buildGrantUrlForTest(args) {
    return this.buildGrantUrl(args);
  }
  /**
   * Return the localStorage keys this instance reads / writes for its
   * persisted token + sign-out flag.  Exposed for tests so we can
   * assert per-project namespacing without a real DOM; not part of
   * the public API surface (the leading underscore + `ForTest` suffix
   * is the SDK's convention for this).
   */
  _storageKeysForTest() {
    return {
      auth: storageKey(this.project),
      signedOut: signedOutKey(this.project)
    };
  }
  buildGrantUrl(args) {
    const params = new URLSearchParams();
    params.set("origin", args.pageOrigin);
    params.set("app", args.app);
    params.set("redirect_to", args.redirectTo);
    params.set("scheme", args.scheme);
    if (this.project) params.set("project_id", this.project);
    params.set("token_name", "runapps_token");
    return this.origin + "/api/sdk/grant?" + params.toString();
  }
  // ── Internals ────────────────────────────────────────────────────
  nowSec() {
    return Math.floor(Date.now() / 1e3);
  }
  tokenIsFresh() {
    return !!this.token && this.nowSec() < this.expiresAt - TOKEN_REFRESH_MARGIN_S;
  }
  inIframe() {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  }
  setToken(token, expiresAt, user) {
    this.token = token;
    this.expiresAt = expiresAt || this.nowSec() + 3600;
    if (user) {
      this.userInfo = user;
      if (!this.hideBadge) this.renderBadge();
    }
    this.savePersisted();
    this.notifyTokenChange();
  }
  /** Tell the subscribers: onTokenChange for a token acquired,
   *  onIdentityChange for any change (also signing out in another tab). */
  notifyTokenChange() {
    const fns = [...this.identityListeners];
    const token = this.token;
    if (token) for (const fn of this.listeners) fns.push(() => fn(token));
    for (const fn of fns) {
      try {
        fn();
      } catch (err) {
        console.warn("[runapps] onTokenChange handler threw", err);
      }
    }
  }
  savePersisted() {
    if (typeof localStorage === "undefined" || !this.token) return;
    try {
      const data = {
        token: this.token,
        expiresAt: this.expiresAt,
        origin: this.origin,
        ...this.userInfo ? { user: this.userInfo } : {}
      };
      localStorage.setItem(storageKey(this.project), JSON.stringify(data));
    } catch {
    }
  }
  loadPersisted() {
    if (typeof localStorage === "undefined") return;
    try {
      let raw = localStorage.getItem(storageKey(this.project));
      if (!raw) {
        raw = localStorage.getItem(legacyStorageKey(this.project));
        if (!raw) return;
        localStorage.setItem(storageKey(this.project), raw);
        localStorage.removeItem(legacyStorageKey(this.project));
      }
      const data = JSON.parse(raw);
      if (!data.token || !data.origin) return;
      if (data.origin !== this.origin) return;
      if (typeof data.expiresAt === "number" && data.expiresAt > 0 && this.nowSec() >= data.expiresAt - TOKEN_REFRESH_MARGIN_S) {
        this.clearPersisted();
        return;
      }
      this.token = data.token;
      this.expiresAt = data.expiresAt ?? 0;
      if (data.user) this.userInfo = data.user;
    } catch {
      this.clearPersisted();
    }
  }
  clearPersisted() {
    if (typeof localStorage === "undefined") return;
    try {
      localStorage.removeItem(storageKey(this.project));
      localStorage.removeItem(legacyStorageKey(this.project));
    } catch {
    }
  }
  isSignedOut() {
    if (typeof localStorage === "undefined") return false;
    try {
      return localStorage.getItem(signedOutKey(this.project)) === "1" || localStorage.getItem(legacySignedOutKey(this.project)) === "1";
    } catch {
      return false;
    }
  }
  markSignedOut() {
    if (typeof localStorage === "undefined") return;
    try {
      localStorage.setItem(signedOutKey(this.project), "1");
    } catch {
    }
  }
  clearSignedOut() {
    if (typeof localStorage === "undefined") return;
    try {
      localStorage.removeItem(signedOutKey(this.project));
      localStorage.removeItem(legacySignedOutKey(this.project));
    } catch {
    }
  }
  removeBadge() {
    if (typeof document === "undefined") return;
    document.getElementById("__runapps_identity__")?.remove();
  }
  /** Parse the #runapps_token=… fragment (or the older #runjobs_token=…),
   *  install, then strip it. */
  consumeFragment() {
    if (!location.hash || !/(^#|&)run(apps|jobs)_token=/.test(location.hash))
      return false;
    const params = {};
    location.hash.replace(/^#/, "").split("&").forEach((kv) => {
      const i = kv.indexOf("=");
      if (i >= 0) params[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1).replace(/\+/g, " "));
    });
    const token = params.runapps_token || params.runjobs_token;
    if (!token) return false;
    let user;
    if (params.user) {
      try {
        user = JSON.parse(params.user);
      } catch {
      }
    }
    this.setToken(
      token,
      parseInt(params.expires_at ?? "", 10) || 0,
      user
    );
    try {
      history.replaceState(null, "", location.pathname + location.search);
    } catch {
    }
    return true;
  }
  /** postMessage handshake with the dashboard parent (iframe path). */
  requestTokenFromParent() {
    return new Promise((resolve, reject) => {
      let done2 = false;
      const timers = [];
      const cleanup = () => {
        done2 = true;
        window.removeEventListener("message", onMessage);
        for (const t of timers) clearTimeout(t);
      };
      const onMessage = (e) => {
        if (e.origin !== this.origin) return;
        const data = e.data;
        if (data && (data.type === "runapps:token" || data.type === "runjobs:token") && data.token) {
          this.setToken(data.token, data.expires_at ?? 0, data.user);
          cleanup();
          resolve();
        }
      };
      window.addEventListener("message", onMessage);
      const post = () => {
        if (done2) return;
        try {
          window.parent.postMessage({ type: "runapps:request-token" }, this.origin);
          window.parent.postMessage({ type: "runjobs:request-token" }, this.origin);
        } catch (err) {
          cleanup();
          reject(err);
        }
      };
      post();
      for (const d of [250, 750, 1500, 3e3]) timers.push(setTimeout(post, d));
      timers.push(
        setTimeout(() => {
          if (done2) return;
          cleanup();
          reject(new Error("runapps: parent handshake timeout"));
        }, 5e3)
      );
    });
  }
  /** Floating identity badge — bottom-right pill showing the user.
   *  Click opens the runapps.ai dashboard in a new tab so the user
   *  can manage their account / billing without losing the bundle's
   *  in-flight state.  Uses `noopener,noreferrer` so the new tab
   *  can't reach back into the bundle window via `window.opener`. */
  renderBadge() {
    if (typeof document === "undefined" || !this.userInfo) return;
    const ID2 = "__runapps_identity__";
    const dashboardUrl = `${this.origin}/dashboard`;
    const ready = (cb) => document.body ? cb() : document.addEventListener("DOMContentLoaded", cb);
    ready(() => {
      document.getElementById(ID2)?.remove();
      const root = mountActivityBadge({
        id: ID2,
        user: this.userInfo,
        dashboardUrl,
        tracker: this.tracker,
        position: this.badgePosition,
        report: this.report,
        // Bind through `this` so the popover's Sign-out button runs
        // BrowserAuth.signOut (clears token cache + flips signed-out
        // flag + dispatches the auth event); a plain method reference
        // would lose `this`.
        //
        // Then hard-reload the page. signOut() deliberately doesn't
        // navigate (its contract leaves that to the host bundle), but
        // the badge IS the SDK's own UI, and a user clicking its
        // "Sign out" expects to land back on the app's signed-out /
        // login view — not keep staring at a now-stale authed page.
        // The reload re-runs the bundle's bootstrap against a cleared
        // token + the sticky signed-out flag, so the app naturally
        // shows its login state. Guard window for non-browser hosts.
        onSignOut: () => {
          this.signOut();
          if (typeof window !== "undefined") window.location.reload();
        }
      });
      document.body.appendChild(root);
    });
  }
};
function ensurePulseKeyframes() {
  if (typeof document === "undefined") return;
  if (document.getElementById("__runapps_kf__")) return;
  const style = document.createElement("style");
  style.id = "__runapps_kf__";
  style.textContent = "@keyframes __runapps_led_pulse__ {  0%   { box-shadow: 0 0 0 0   rgba(59,130,246,0.7); }  70%  { box-shadow: 0 0 0 6px rgba(59,130,246,0);   }  100% { box-shadow: 0 0 0 0   rgba(59,130,246,0);   }}@keyframes __runapps_sync_ping__ {  0%   { transform: scale(1);   opacity: 0.9; }  100% { transform: scale(2.1); opacity: 0;   }}";
  (document.head ?? document.documentElement).appendChild(style);
}
function badgeCornerStyles(position) {
  const v = position.startsWith("top") ? "top" : "bottom";
  const h = position.endsWith("right") ? "right" : "left";
  const popoverVerticalAnchor = v === "bottom" ? "bottom:calc(100% + 8px);top:auto" : "top:calc(100% + 8px);bottom:auto";
  const popoverHorizontalAnchor = h === "right" ? "right:0;left:auto" : "left:0;right:auto";
  return {
    badge: `${v}:16px;${h}:16px`,
    popover: `${popoverVerticalAnchor};${popoverHorizontalAnchor}`
  };
}
var BADGE_POS_COOKIE = "__runapps_badge_pos__";
var LEGACY_BADGE_POS_COOKIE = "__runjobs_badge_pos__";
var BADGE_DRAG_THRESHOLD_PX = 5;
var BADGE_EDGE_INSET_PX = 8;
function viewportSize() {
  if (typeof window === "undefined") return { vw: 1024, vh: 768 };
  const de = document.documentElement;
  return {
    vw: de?.clientWidth || window.innerWidth,
    vh: de?.clientHeight || window.innerHeight
  };
}
function readBadgePosCookie() {
  if (typeof document === "undefined") return null;
  const cookies = document.cookie.split(";").map((s) => s.trim());
  let name = BADGE_POS_COOKIE;
  let raw = cookies.find((s) => s.startsWith(name + "="));
  if (!raw) {
    name = LEGACY_BADGE_POS_COOKIE;
    raw = cookies.find((s) => s.startsWith(name + "="));
  }
  if (!raw) return null;
  const parts = decodeURIComponent(raw.slice(name.length + 1)).split(",");
  if (parts.length !== 2) return null;
  const mh = /^([lr]?)(-?\d+)$/.exec(parts[0] ?? "");
  const mv = /^([tb]?)(-?\d+)$/.exec(parts[1] ?? "");
  if (!mh || !mv) return null;
  return {
    h: mh[1] === "r" ? "r" : "l",
    x: Number.parseInt(mh[2], 10),
    v: mv[1] === "b" ? "b" : "t",
    y: Number.parseInt(mv[2], 10)
  };
}
function writeBadgePosCookie(spot) {
  if (typeof document === "undefined") return;
  const maxAge = 60 * 60 * 24 * 365;
  const secure = typeof window !== "undefined" && window.location?.protocol === "https:" ? ";Secure" : "";
  const value = `${spot.h}${Math.round(spot.x)},${spot.v}${Math.round(spot.y)}`;
  document.cookie = `${BADGE_POS_COOKIE}=${encodeURIComponent(value)};path=/;max-age=${maxAge};SameSite=Lax${secure}`;
}
function spotOfRect(rect) {
  const { vw, vh } = viewportSize();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  return {
    h: cx < vw / 2 ? "l" : "r",
    x: cx < vw / 2 ? rect.left : vw - rect.left - rect.width,
    v: cy < vh / 2 ? "t" : "b",
    y: cy < vh / 2 ? rect.top : vh - rect.top - rect.height
  };
}
function clampSpot(spot, w, h) {
  const { vw, vh } = viewportSize();
  const maxX = Math.max(BADGE_EDGE_INSET_PX, vw - w - BADGE_EDGE_INSET_PX);
  const maxY = Math.max(BADGE_EDGE_INSET_PX, vh - h - BADGE_EDGE_INSET_PX);
  return {
    ...spot,
    x: Math.min(Math.max(BADGE_EDGE_INSET_PX, spot.x), maxX),
    y: Math.min(Math.max(BADGE_EDGE_INSET_PX, spot.y), maxY)
  };
}
function clampToViewport(x, y, w, h) {
  const { vw, vh } = viewportSize();
  const maxX = Math.max(BADGE_EDGE_INSET_PX, vw - w - BADGE_EDGE_INSET_PX);
  const maxY = Math.max(BADGE_EDGE_INSET_PX, vh - h - BADGE_EDGE_INSET_PX);
  return {
    x: Math.min(Math.max(BADGE_EDGE_INSET_PX, x), maxX),
    y: Math.min(Math.max(BADGE_EDGE_INSET_PX, y), maxY)
  };
}
function popoverCssForRect(rect) {
  const { vw, vh } = viewportSize();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const verticalAnchor = cy < vh / 2 ? "top:calc(100% + 8px);bottom:auto" : "bottom:calc(100% + 8px);top:auto";
  const horizontalAnchor = cx < vw / 2 ? "left:0;right:auto" : "right:0;left:auto";
  return `${verticalAnchor};${horizontalAnchor}`;
}
function mountActivityBadge(opts) {
  const { id, user, dashboardUrl, tracker, position, report: report2, onSignOut } = opts;
  const corners = badgeCornerStyles(position);
  let currentPopoverCss = corners.popover;
  ensurePulseKeyframes();
  const el2 = document.createElement("button");
  el2.id = id;
  el2.type = "button";
  el2.setAttribute("aria-label", "RunApps activity status");
  el2.style.cssText = [
    "position:fixed",
    corners.badge,
    "z-index:2147483647",
    "display:flex",
    "align-items:center",
    "justify-content:center",
    "padding:5px",
    "border-radius:50%",
    "font:500 12px/1 -apple-system,BlinkMacSystemFont,'Segoe UI',system-ui,sans-serif",
    "color:#fff",
    "background:rgba(15,15,20,0.55)",
    "backdrop-filter:blur(10px) saturate(1.2)",
    "-webkit-backdrop-filter:blur(10px) saturate(1.2)",
    "border:1px solid rgba(255,255,255,0.12)",
    "box-shadow:0 4px 16px rgba(0,0,0,0.15)",
    "user-select:none",
    "-webkit-user-select:none",
    // Touch: without this the browser claims the first finger move as a
    // page scroll and fires pointercancel, so the badge could not be
    // dragged on phones. No callout either: a long press is a drag.
    "touch-action:none",
    "-webkit-touch-callout:none",
    "overflow:visible",
    // popover spills out the top
    "cursor:pointer",
    "appearance:none",
    "-webkit-appearance:none",
    "transition:background-color 120ms ease-out, box-shadow 120ms ease-out"
  ].join(";");
  el2.addEventListener("mouseenter", () => {
    el2.style.backgroundColor = "rgba(30,30,40,0.7)";
    el2.style.boxShadow = "0 6px 20px rgba(0,0,0,0.22)";
  });
  el2.addEventListener("mouseleave", () => {
    el2.style.backgroundColor = "rgba(15,15,20,0.55)";
    el2.style.boxShadow = "0 4px 16px rgba(0,0,0,0.15)";
  });
  const avatarWrap = document.createElement("span");
  avatarWrap.style.cssText = [
    "position:relative",
    "width:26px;height:26px",
    "flex-shrink:0",
    "display:inline-flex;align-items:center;justify-content:center"
  ].join(";");
  const ringNS = "http://www.w3.org/2000/svg";
  const ring = document.createElementNS(ringNS, "svg");
  ring.setAttribute("viewBox", "0 0 26 26");
  ring.setAttribute("width", "26");
  ring.setAttribute("height", "26");
  ring.style.cssText = [
    "position:absolute;inset:0",
    "pointer-events:none",
    "opacity:0",
    "transition:opacity 200ms ease-out"
  ].join(";");
  const ringTrack = document.createElementNS(ringNS, "circle");
  ringTrack.setAttribute("cx", "13");
  ringTrack.setAttribute("cy", "13");
  ringTrack.setAttribute("r", "12");
  ringTrack.setAttribute("fill", "none");
  ringTrack.setAttribute("stroke", "rgba(255,255,255,0.08)");
  ringTrack.setAttribute("stroke-width", "1.5");
  const ringArc = document.createElementNS(ringNS, "circle");
  ringArc.setAttribute("cx", "13");
  ringArc.setAttribute("cy", "13");
  ringArc.setAttribute("r", "12");
  ringArc.setAttribute("fill", "none");
  ringArc.setAttribute("stroke", "#3b82f6");
  ringArc.setAttribute("stroke-width", "2");
  ringArc.setAttribute("stroke-linecap", "round");
  ringArc.setAttribute("transform", "rotate(-90 13 13)");
  const RING_CIRC = 2 * Math.PI * 12;
  ringArc.setAttribute("stroke-dasharray", String(RING_CIRC));
  ringArc.setAttribute("stroke-dashoffset", String(RING_CIRC));
  ring.appendChild(ringTrack);
  ring.appendChild(ringArc);
  const avatar = document.createElement("div");
  avatar.textContent = (user.name || "?").charAt(0).toUpperCase();
  avatar.style.cssText = [
    "width:22px;height:22px;border-radius:50%;flex-shrink:0",
    "display:flex;align-items:center;justify-content:center",
    "background:linear-gradient(135deg,#3b82f6,#8b5cf6)",
    "font-size:11px;font-weight:600;color:#fff",
    "position:relative"
  ].join(";");
  const led = document.createElement("span");
  led.style.cssText = [
    "position:absolute",
    "bottom:-1px;right:-1px",
    "width:7px;height:7px;border-radius:50%",
    "background:rgba(255,255,255,0.2)",
    "border:1.5px solid rgba(15,15,20,1)",
    "box-shadow:0 0 0 0 transparent",
    // Hidden at rest: it only appears while something is happening
    // (syncing, offline, an error, the green flash after a sync).
    "opacity:0",
    "transition:background-color 150ms ease-out, box-shadow 200ms ease-out, opacity 200ms ease-out",
    "pointer-events:none"
  ].join(";");
  avatarWrap.appendChild(ring);
  avatarWrap.appendChild(avatar);
  avatarWrap.appendChild(led);
  el2.appendChild(avatarWrap);
  let popover = null;
  let popoverOpen = false;
  let popoverOpenedBy = null;
  let openTimer = null;
  let closeTimer = null;
  const cancelOpen = () => {
    if (openTimer !== null) {
      window.clearTimeout(openTimer);
      openTimer = null;
    }
  };
  const cancelClose = () => {
    if (closeTimer !== null) {
      window.clearTimeout(closeTimer);
      closeTimer = null;
    }
  };
  const scheduleClose = () => {
    cancelClose();
    closeTimer = window.setTimeout(() => {
      if (popoverOpenedBy === "hover") closePopover();
    }, 300);
  };
  const openPopover = (by) => {
    cancelOpen();
    cancelClose();
    if (popoverOpen) {
      if (by === "click") popoverOpenedBy = "click";
      return;
    }
    if (!popover) {
      popover = createPopover(user, dashboardUrl, currentPopoverCss, () => {
        closePopover();
        onSignOut();
      }, report2 ? () => {
        closePopover();
        report2.open();
      } : null);
      popover.addEventListener("mouseenter", cancelClose);
      popover.addEventListener("mouseleave", () => {
        if (popoverOpenedBy === "hover") scheduleClose();
      });
    }
    el2.appendChild(popover);
    popoverOpen = true;
    popoverOpenedBy = by;
    requestRedraw();
  };
  const closePopover = () => {
    cancelClose();
    if (!popoverOpen) return;
    popover?.remove();
    popoverOpen = false;
    popoverOpenedBy = null;
  };
  el2.addEventListener("click", (e) => {
    e.stopPropagation();
    popoverOpen ? closePopover() : openPopover("click");
  });
  el2.addEventListener("mouseenter", () => {
    cancelClose();
    cancelOpen();
    openTimer = window.setTimeout(() => {
      if (!popoverOpen) openPopover("hover");
    }, 400);
  });
  el2.addEventListener("mouseleave", () => {
    cancelOpen();
    if (popoverOpenedBy === "hover") scheduleClose();
  });
  document.addEventListener("click", (e) => {
    if (popoverOpen && !el2.contains(e.target)) closePopover();
  });
  let dragStartClientX = 0;
  let dragStartClientY = 0;
  let dragStartBadgeLeft = 0;
  let dragStartBadgeTop = 0;
  let pointerDown = false;
  let isDragging = false;
  let suppressNextClick = false;
  const applyAbsolutePos = (x, y) => {
    el2.style.left = `${x}px`;
    el2.style.top = `${y}px`;
    el2.style.right = "auto";
    el2.style.bottom = "auto";
  };
  let spot = null;
  const applySpot = (sp) => {
    const r = el2.getBoundingClientRect();
    const c = r.width > 0 ? clampSpot(sp, r.width, r.height) : sp;
    el2.style.left = c.h === "l" ? `${c.x}px` : "auto";
    el2.style.right = c.h === "r" ? `${c.x}px` : "auto";
    el2.style.top = c.v === "t" ? `${c.y}px` : "auto";
    el2.style.bottom = c.v === "b" ? `${c.y}px` : "auto";
  };
  const recomputePopoverAnchor = () => {
    const r = el2.getBoundingClientRect();
    currentPopoverCss = popoverCssForRect({
      left: r.left,
      top: r.top,
      width: r.width,
      height: r.height
    });
    if (popover) {
      popover.style.top = "";
      popover.style.bottom = "";
      popover.style.left = "";
      popover.style.right = "";
      for (const decl of currentPopoverCss.split(";")) {
        const [prop2, val] = decl.split(":");
        if (prop2 && val) popover.style.setProperty(prop2.trim(), val.trim());
      }
    }
  };
  el2.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    pointerDown = true;
    isDragging = false;
    dragStartClientX = e.clientX;
    dragStartClientY = e.clientY;
    const r = el2.getBoundingClientRect();
    dragStartBadgeLeft = r.left;
    dragStartBadgeTop = r.top;
  });
  el2.addEventListener("pointermove", (e) => {
    if (!pointerDown) return;
    const dx = e.clientX - dragStartClientX;
    const dy = e.clientY - dragStartClientY;
    if (!isDragging) {
      if (Math.abs(dx) < BADGE_DRAG_THRESHOLD_PX && Math.abs(dy) < BADGE_DRAG_THRESHOLD_PX) {
        return;
      }
      isDragging = true;
      try {
        el2.setPointerCapture(e.pointerId);
      } catch {
      }
      el2.style.cursor = "grabbing";
      if (popoverOpen) closePopover();
    }
    const rect = el2.getBoundingClientRect();
    const clamped = clampToViewport(
      dragStartBadgeLeft + dx,
      dragStartBadgeTop + dy,
      rect.width,
      rect.height
    );
    applyAbsolutePos(clamped.x, clamped.y);
  });
  const endDrag = (e) => {
    if (!pointerDown) return;
    pointerDown = false;
    if (!isDragging) return;
    isDragging = false;
    el2.style.cursor = "pointer";
    try {
      if (el2.hasPointerCapture(e.pointerId)) el2.releasePointerCapture(e.pointerId);
    } catch {
    }
    spot = spotOfRect(el2.getBoundingClientRect());
    writeBadgePosCookie(spot);
    applySpot(spot);
    recomputePopoverAnchor();
    suppressNextClick = true;
  };
  el2.addEventListener("pointerup", endDrag);
  el2.addEventListener("pointercancel", endDrag);
  el2.addEventListener(
    "click",
    (e) => {
      if (suppressNextClick) {
        suppressNextClick = false;
        e.stopPropagation();
        e.preventDefault();
      }
    },
    true
  );
  spot = readBadgePosCookie();
  if (spot) {
    applySpot(spot);
    requestAnimationFrame(() => {
      if (spot) applySpot(spot);
      recomputePopoverAnchor();
    });
  }
  const onResize = () => {
    if (!el2.isConnected) {
      window.removeEventListener("resize", onResize);
      return;
    }
    if (pointerDown) return;
    if (spot) applySpot(spot);
    recomputePopoverAnchor();
  };
  window.addEventListener("resize", onResize);
  let rafScheduled = false;
  let intervalHandle = null;
  let seenChangeAt = void 0;
  const reconcile = () => {
    rafScheduled = false;
    const troubled = !!report2?.recorder.hasFreshError();
    if (popoverOpen && popover) updateReportRow(popover, troubled);
    if (!tracker) {
      ring.style.opacity = "0";
      led.style.background = "rgba(255,255,255,0.2)";
      led.style.opacity = "0";
      if (troubled) showTroubleLED(led);
      return;
    }
    const snap = tracker.snapshot();
    const changeAt = snap.sync?.lastChangeAt;
    if (changeAt && changeAt !== seenChangeAt) {
      seenChangeAt = changeAt;
      syncedPing(avatarWrap, led);
    }
    updateRing(ring, ringArc, RING_CIRC, snap);
    updateLED(led, snap);
    if (troubled && snap.status !== "active") showTroubleLED(led);
    if (popoverOpen && popover) updatePopover(popover, snap);
    const needsLoop = snap.status !== "idle" || popoverOpen;
    if (needsLoop && intervalHandle === null) {
      intervalHandle = window.setInterval(requestRedraw, 160);
    } else if (!needsLoop && intervalHandle !== null) {
      window.clearInterval(intervalHandle);
      intervalHandle = null;
    }
  };
  function requestRedraw() {
    if (rafScheduled) return;
    rafScheduled = true;
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(reconcile);
    } else {
      setTimeout(reconcile, 0);
    }
  }
  if (tracker) {
    tracker.onChange(requestRedraw);
  }
  if (report2) {
    report2.recorder.onChange(() => {
      requestRedraw();
      window.setTimeout(requestRedraw, FRESH_ERROR_MS + 1e3);
    });
  }
  requestRedraw();
  return el2;
}
function updateRing(ring, arc, circ, snap) {
  if (snap.active.length === 0) {
    ring.style.opacity = "0";
    return;
  }
  ring.style.opacity = "1";
  const primary = snap.active.reduce((best, c) => c.tokensPerSec > best.tokensPerSec ? c : best, snap.active[0]);
  if (primary.streaming && primary.tokensPerSec > 0) {
    const fraction = Math.min(primary.tokensPerSec / 60, 1);
    arc.setAttribute("stroke-dashoffset", String(circ * (1 - fraction)));
    arc.setAttribute("stroke", "#3b82f6");
  } else if (snap.status === "error") {
    arc.setAttribute("stroke-dashoffset", "0");
    arc.setAttribute("stroke", "#ef4444");
  } else {
    arc.setAttribute("stroke-dashoffset", String(circ * 0.75));
    arc.setAttribute("stroke", "#a78bfa");
  }
}
var syncFlashUntil = 0;
function syncedPing(avatarWrap, led) {
  const ping = document.createElement("span");
  ping.style.cssText = [
    "position:absolute;inset:0",
    "border-radius:50%",
    "border:2px solid #10b981",
    "pointer-events:none",
    "animation:__runapps_sync_ping__ 700ms ease-out forwards"
  ].join(";");
  ping.addEventListener("animationend", () => ping.remove());
  avatarWrap.appendChild(ping);
  setTimeout(() => ping.remove(), 1e3);
  syncFlashUntil = Date.now() + 1200;
  led.style.opacity = "1";
  led.style.background = "#10b981";
  led.style.boxShadow = "0 0 0 2px rgba(16,185,129,0.35)";
  led.style.animation = "";
  setTimeout(() => {
    if (Date.now() >= syncFlashUntil) {
      led.style.background = "rgba(255,255,255,0.2)";
      led.style.opacity = "0";
      led.style.boxShadow = "0 0 0 0 transparent";
    }
  }, 1250);
}
function showTroubleLED(led) {
  led.style.opacity = "1";
  led.style.background = "#ef4444";
  led.style.boxShadow = "0 0 0 2px rgba(239,68,68,0.3)";
  led.style.animation = "";
}
function updateLED(led, snap) {
  led.style.opacity = "1";
  switch (snap.status) {
    case "idle": {
      const sync = snap.sync;
      if (Date.now() < syncFlashUntil) {
        led.style.background = "#10b981";
        led.style.boxShadow = "0 0 0 2px rgba(16,185,129,0.35)";
        led.style.animation = "";
      } else if (sync && sync.state === "syncing") {
        led.style.background = "#3b82f6";
        led.style.boxShadow = "0 0 0 0 rgba(59,130,246,0.7)";
        led.style.animation = "__runapps_led_pulse__ 1.2s ease-out infinite";
      } else if (sync && (sync.state === "offline" || sync.state === "error")) {
        led.style.background = "#f59e0b";
        led.style.boxShadow = "0 0 0 2px rgba(245,158,11,0.3)";
        led.style.animation = "";
      } else {
        led.style.background = "rgba(255,255,255,0.2)";
        led.style.opacity = "0";
        led.style.boxShadow = "0 0 0 0 transparent";
        led.style.animation = "";
      }
      break;
    }
    case "active":
      led.style.background = "#3b82f6";
      led.style.boxShadow = "0 0 0 0 rgba(59,130,246,0.7)";
      led.style.animation = "__runapps_led_pulse__ 1.2s ease-out infinite";
      break;
    case "error":
      led.style.background = "#ef4444";
      led.style.boxShadow = "0 0 0 2px rgba(239,68,68,0.3)";
      led.style.animation = "";
      break;
  }
}
function createPopover(user, dashboardUrl, anchorCss, onSignOut, onReport) {
  const pop = document.createElement("div");
  pop.style.cssText = [
    "position:absolute",
    // Anchor varies by badge corner — see badgeCornerStyles. Splits
    // top/bottom + left/right so the popover always grows TOWARDS
    // the viewport interior.
    anchorCss,
    "min-width:280px;max-width:340px",
    "padding:10px 12px",
    "border-radius:10px",
    "background:rgba(15,15,20,0.92)",
    "backdrop-filter:blur(20px) saturate(1.3)",
    "-webkit-backdrop-filter:blur(20px) saturate(1.3)",
    "border:1px solid rgba(255,255,255,0.12)",
    "box-shadow:0 10px 30px rgba(0,0,0,0.4)",
    "color:#fff",
    "font:400 11px/1.4 -apple-system,BlinkMacSystemFont,'Segoe UI',system-ui,sans-serif",
    "cursor:default",
    "text-align:left"
  ].join(";");
  pop.setAttribute("data-runapps-popover", "1");
  pop.addEventListener("click", (e) => e.stopPropagation());
  const header = document.createElement("div");
  header.style.cssText = [
    "display:flex;align-items:center;gap:8px",
    "margin-bottom:10px;padding-bottom:8px",
    "border-bottom:1px solid rgba(255,255,255,0.08)"
  ].join(";");
  const headAvatar = document.createElement("div");
  headAvatar.textContent = (user.name || "?").charAt(0).toUpperCase();
  headAvatar.style.cssText = [
    "width:24px;height:24px;border-radius:50%;flex-shrink:0",
    "display:flex;align-items:center;justify-content:center",
    "background:linear-gradient(135deg,#3b82f6,#8b5cf6)",
    "font-size:11px;font-weight:600;color:#fff"
  ].join(";");
  const headName = document.createElement("div");
  headName.textContent = user.name || ui("signedIn");
  headName.title = user.name || "";
  headName.style.cssText = "font-size:12px;font-weight:500;color:#fff;overflow:hidden;text-overflow:ellipsis;white-space:nowrap";
  const headSub = document.createElement("div");
  headSub.textContent = ui("signedInWith");
  headSub.style.cssText = "font-size:10px;color:rgba(255,255,255,0.5)";
  const headText = document.createElement("div");
  headText.style.cssText = "min-width:0";
  headText.appendChild(headName);
  headText.appendChild(headSub);
  header.appendChild(headAvatar);
  header.appendChild(headText);
  pop.appendChild(header);
  const inner = document.createElement("div");
  inner.setAttribute("data-runapps-popover-content", "1");
  pop.appendChild(inner);
  const footer = document.createElement("div");
  footer.style.cssText = [
    "margin-top:10px;padding-top:8px",
    "border-top:1px solid rgba(255,255,255,0.08)",
    "display:flex;justify-content:space-between;align-items:center",
    "font-size:10px;color:rgba(255,255,255,0.6)"
  ].join(";");
  const dash = document.createElement("a");
  dash.textContent = ui("dashboard");
  dash.href = dashboardUrl;
  dash.target = "_blank";
  dash.rel = "noopener noreferrer";
  dash.style.cssText = "color:#a78bfa;text-decoration:none";
  footer.appendChild(dash);
  const signOutBtn = document.createElement("button");
  signOutBtn.type = "button";
  signOutBtn.textContent = ui("signOut");
  signOutBtn.style.cssText = [
    "background:none;border:0;padding:0;margin:0",
    "font:inherit;cursor:pointer",
    "color:rgba(255,255,255,0.55)",
    "transition:color 120ms ease"
  ].join(";");
  signOutBtn.addEventListener("mouseenter", () => {
    signOutBtn.style.color = "#f87171";
  });
  signOutBtn.addEventListener("mouseleave", () => {
    signOutBtn.style.color = "rgba(255,255,255,0.55)";
  });
  signOutBtn.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    onSignOut();
  });
  const right = document.createElement("div");
  right.style.cssText = "display:flex;align-items:center;gap:12px";
  if (onReport) {
    const reportBtn = document.createElement("button");
    reportBtn.type = "button";
    reportBtn.setAttribute("data-runapps-report", "1");
    reportBtn.textContent = ui("report");
    reportBtn.style.cssText = [
      "background:none;border:0;padding:0;margin:0",
      "font:inherit;cursor:pointer",
      "color:rgba(255,255,255,0.75)",
      "transition:color 120ms ease"
    ].join(";");
    const rest = () => reportBtn.getAttribute("data-troubled") ? "#f87171" : "rgba(255,255,255,0.75)";
    reportBtn.addEventListener("mouseenter", () => {
      reportBtn.style.color = reportBtn.getAttribute("data-troubled") ? "#fca5a5" : "#fff";
    });
    reportBtn.addEventListener("mouseleave", () => {
      reportBtn.style.color = rest();
    });
    reportBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      onReport();
    });
    right.appendChild(reportBtn);
  }
  right.appendChild(signOutBtn);
  footer.appendChild(right);
  pop.appendChild(footer);
  return pop;
}
function updateReportRow(pop, troubled) {
  const btn = pop.querySelector("[data-runapps-report]");
  if (!btn || !!btn.getAttribute("data-troubled") === troubled) return;
  if (troubled) btn.setAttribute("data-troubled", "1");
  else btn.removeAttribute("data-troubled");
  btn.textContent = ui(troubled ? "reportAfterError" : "report");
  btn.style.color = troubled ? "#f87171" : "rgba(255,255,255,0.75)";
}
function updatePopover(pop, snap) {
  const inner = pop.querySelector("[data-runapps-popover-content]");
  if (!inner) return;
  inner.innerHTML = "";
  const now = Date.now();
  inner.appendChild(renderActiveSection(snap, now));
  inner.appendChild(renderRecentSection(snap, now));
  if (snap.sync) inner.appendChild(renderSyncSection(snap.sync, now));
  inner.appendChild(renderSessionSection(snap.session, now));
}
function renderSyncSection(sync, now) {
  const sec = document.createElement("div");
  sec.style.marginBottom = "10px";
  const hint = sync.lastSyncedAt ? ui("synced", { time: relativeTime(now - sync.lastSyncedAt) }) : "\u2014";
  sec.appendChild(sectionLabel(ui("sync"), hint));
  const row2 = document.createElement("div");
  row2.style.cssText = "display:flex;justify-content:space-between;gap:8px;padding:3px 0;font-size:10px";
  const left = document.createElement("span");
  const dot = document.createElement("span");
  dot.textContent = "\u25CF ";
  const label = {
    off: [ui("syncOff"), "rgba(255,255,255,0.4)"],
    idle: [ui("syncIdle"), "#10b981"],
    syncing: [ui("syncing"), "#3b82f6"],
    offline: [ui("syncOffline"), "#f59e0b"],
    error: [ui("syncRetrying"), "#f59e0b"]
  };
  const [text2, color] = label[sync.state] ?? ["", "#fff"];
  dot.style.color = color;
  left.style.color = "#fff";
  left.appendChild(dot);
  left.appendChild(document.createTextNode(text2));
  const right = document.createElement("span");
  right.style.cssText = "color:rgba(255,255,255,0.7);font-variant-numeric:tabular-nums";
  right.textContent = sync.pending > 0 ? ui("pending", { n: sync.pending }) : "";
  right.title = sync.error ?? "";
  row2.appendChild(left);
  row2.appendChild(right);
  sec.appendChild(row2);
  return sec;
}
function renderActiveSection(snap, now) {
  const sec = document.createElement("div");
  sec.style.marginBottom = "10px";
  sec.appendChild(sectionLabel(ui("active"), snap.active.length > 0 ? ui("inFlight", { n: snap.active.length }) : "\u2014"));
  if (snap.active.length === 0) {
    const empty = document.createElement("div");
    empty.style.cssText = "color:rgba(255,255,255,0.4);font-size:10px;padding:2px 0";
    empty.textContent = ui("noneInFlight");
    sec.appendChild(empty);
    return sec;
  }
  for (const c of snap.active) {
    const row2 = document.createElement("div");
    row2.style.cssText = "display:flex;justify-content:space-between;gap:8px;padding:3px 0";
    const left = document.createElement("span");
    left.style.cssText = "color:#fff;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:180px";
    left.textContent = c.model;
    const right = document.createElement("span");
    right.style.cssText = "color:rgba(255,255,255,0.7);font-variant-numeric:tabular-nums;font-size:10px";
    const elapsed = ((now - c.startedAt) / 1e3).toFixed(1);
    const rate = c.tokensPerSec > 0 ? ` \xB7 ${Math.round(c.tokensPerSec)} tok/s` : "";
    right.textContent = `${elapsed}s${rate}`;
    row2.appendChild(left);
    row2.appendChild(right);
    sec.appendChild(row2);
  }
  return sec;
}
function renderRecentSection(snap, now) {
  const sec = document.createElement("div");
  sec.style.marginBottom = "10px";
  sec.appendChild(sectionLabel(ui("recent"), snap.recent.length > 0 ? ui("lastN", { n: Math.min(snap.recent.length, 5) }) : "\u2014"));
  if (snap.recent.length === 0) {
    const empty = document.createElement("div");
    empty.style.cssText = "color:rgba(255,255,255,0.4);font-size:10px;padding:2px 0";
    empty.textContent = ui("nothingYet");
    sec.appendChild(empty);
    return sec;
  }
  for (const c of snap.recent.slice(0, 5)) {
    const row2 = document.createElement("div");
    row2.style.cssText = "display:flex;justify-content:space-between;gap:8px;padding:3px 0";
    const left = document.createElement("span");
    left.style.cssText = "color:#fff;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:180px";
    const bullet = document.createElement("span");
    bullet.textContent = c.ok ? "\u2713 " : "\u2717 ";
    bullet.style.color = c.ok ? "#10b981" : "#ef4444";
    left.appendChild(bullet);
    left.appendChild(document.createTextNode(c.model));
    const right = document.createElement("span");
    right.style.cssText = "color:rgba(255,255,255,0.7);font-variant-numeric:tabular-nums;font-size:10px";
    const latency = `${(c.latencyMs / 1e3).toFixed(1)}s`;
    const cost = c.costUSD !== void 0 ? ` \xB7 $${c.costUSD.toFixed(4)}` : "";
    const ago = ` \xB7 ${relativeTime(now - c.endedAt)}`;
    right.textContent = `${latency}${cost}${ago}`;
    row2.appendChild(left);
    row2.appendChild(right);
    sec.appendChild(row2);
  }
  return sec;
}
function renderSessionSection(s, now) {
  const sec = document.createElement("div");
  sec.appendChild(sectionLabel(ui("session"), relativeTime(now - s.startedAt)));
  const row2 = document.createElement("div");
  row2.style.cssText = "display:flex;justify-content:space-between;gap:12px;color:rgba(255,255,255,0.85);font-size:10px";
  const calls = document.createElement("span");
  calls.textContent = s.totalCalls === 1 ? ui("call") : ui("calls", { n: s.totalCalls });
  const cost = document.createElement("span");
  cost.textContent = `$${s.totalCostUSD.toFixed(4)}`;
  const errors = document.createElement("span");
  errors.textContent = s.errorCount === 1 ? ui("error") : ui("errors", { n: s.errorCount });
  if (s.errorCount > 0) errors.style.color = "#ef4444";
  row2.appendChild(calls);
  row2.appendChild(cost);
  row2.appendChild(errors);
  sec.appendChild(row2);
  return sec;
}
function sectionLabel(title, hint) {
  const lbl = document.createElement("div");
  lbl.style.cssText = [
    "display:flex;justify-content:space-between;align-items:baseline",
    "margin-bottom:4px",
    "color:rgba(255,255,255,0.55)",
    "font-size:10px;text-transform:uppercase;letter-spacing:0.05em"
  ].join(";");
  const t = document.createElement("span");
  t.textContent = title;
  const h = document.createElement("span");
  h.textContent = hint;
  h.style.cssText = "font-size:9px;letter-spacing:0";
  lbl.appendChild(t);
  lbl.appendChild(h);
  return lbl;
}
function relativeTime(ms) {
  if (ms < 1500) return ui("justNow");
  if (ms < 6e4) return ui("secondsAgo", { n: Math.round(ms / 1e3) });
  if (ms < 36e5) return ui("minutesAgo", { n: Math.round(ms / 6e4) });
  return ui("hoursAgo", { n: Math.round(ms / 36e5) });
}

// src/shared.ts
var PUBLIC_DIR = "_public/";
function encodePath(path) {
  return path.replace(/^\/+/, "").split("/").map(encodeURIComponent).join("/");
}
var SharedService = class _SharedService {
  constructor(transport, files, project, fixedSlug) {
    __publicField(this, "transport", transport);
    __publicField(this, "files", files);
    __publicField(this, "project", project);
    __publicField(this, "fixedSlug", fixedSlug);
  }
  /** The public folder of another app, to read. */
  of(slug) {
    return new _SharedService(this.transport, this.files, this.project, slug);
  }
  slug() {
    const fromHost = typeof location !== "undefined" ? appSlugOf(location.hostname) : "";
    const slug = this.fixedSlug || fromHost || this.project;
    if (!slug) throw new Error("client.shared: name the app with the `project` option or .of(slug)");
    return slug;
  }
  /** The address of a file; it needs no token. */
  url(path) {
    return `${this.transport.baseURL}/v1/apps/${encodeURIComponent(this.slug())}/public/${encodePath(path)}`;
  }
  async fetchFile(path, init) {
    return this.transport.fetchPublic(this.url(path), init);
  }
  /** The folder's files in path order, a page at a time. */
  async list(opts) {
    const q = new URLSearchParams();
    if (opts?.prefix) q.set("prefix", opts.prefix);
    if (opts?.cursor) q.set("cursor", opts.cursor);
    if (opts?.limit) q.set("limit", String(opts.limit));
    const qs = q.toString() ? `?${q}` : "";
    const resp = await this.transport.fetchPublic(
      `${this.transport.baseURL}/v1/apps/${encodeURIComponent(this.slug())}/public${qs}`,
      opts?.signal ? { signal: opts.signal } : void 0
    );
    return await resp.json();
  }
  async get(path, init) {
    return (await this.fetchFile(path, init)).blob();
  }
  async text(path, init) {
    return (await this.fetchFile(path, init)).text();
  }
  async json(path, init) {
    return (await this.fetchFile(path, init)).json();
  }
  /**
   * Copy a file into the signed-in user's own files for this app. The
   * platform does the copying, so nothing goes through the page; it is
   * billed to the user like any other write. Their copy is theirs: a later
   * update of the original does not touch it.
   */
  copy(path, to, opts) {
    return this.files.putFromURL(to, this.url(path), opts);
  }
  /** Whether the signed-in user created this app, so may publish to its
   *  folder. For showing the publishing controls to the right person. */
  async canPublish(init) {
    const me = await this.transport.getJSON(
      `/v1/me?app=${encodeURIComponent(this.slug())}`,
      init
    );
    return me.is_creator === true;
  }
  /**
   * Publish a file: for the app's creator, signed in to this app. These
   * are the ordinary file calls on `_public/<path>`, so `ifMatch` guards a
   * read-modify-write as usual. In anyone else's hands the same write only
   * lands in their own files, where nobody reads it.
   */
  put(path, body, opts) {
    return this.files.put(PUBLIC_DIR + path.replace(/^\/+/, ""), body, opts);
  }
  /** Remove a published file. */
  remove(path, init) {
    return this.files.del(PUBLIC_DIR + path.replace(/^\/+/, ""), init);
  }
};

// src/server-runs.ts
var WAIT_SECONDS = 50;
var ServerRun = class {
  constructor(transport, base, id) {
    __publicField(this, "transport", transport);
    __publicField(this, "base", base);
    __publicField(this, "id", id);
  }
  path(suffix = "") {
    return `${this.base}/runs/${encodeURIComponent(this.id)}${suffix}`;
  }
  /** Where it stands now. */
  async status(init) {
    return answer(this.transport, await retrying(() => this.transport.fetchAuthed(this.path(), signalOf(init)), init?.signal));
  }
  /** Follow its events: those that have happened, then each as it comes. */
  subscribe(opts = {}) {
    let cursor = opts.cursor ?? "";
    let ended = false, closed = false;
    const queue = [];
    const stop = new AbortController();
    opts.signal?.addEventListener("abort", () => stop.abort(opts.signal?.reason), { once: true });
    const keep = typeof opts.filter === "function" ? opts.filter : opts.filter ? /* @__PURE__ */ ((list) => (e) => list.includes(e.type))(opts.filter) : () => true;
    const fetchMore = async () => {
      const q = `?cursor=${encodeURIComponent(cursor)}&wait=${WAIT_SECONDS}`;
      const r = await answer(
        this.transport,
        await retrying(() => this.transport.fetchAuthed(this.path("/events" + q), { signal: stop.signal }), stop.signal)
      );
      for (const e of r.events) {
        const ev = { instanceId: this.id, ...e };
        if (keep(ev)) queue.push(ev);
      }
      cursor = r.cursor;
      ended = r.done;
    };
    const sub = {
      get cursor() {
        return cursor;
      },
      close() {
        closed = true;
        stop.abort();
      },
      async next() {
        for (; ; ) {
          if (queue.length) return { done: false, value: queue.shift() };
          if (ended || closed || stop.signal.aborted) return { done: true, value: void 0 };
          try {
            await fetchMore();
          } catch (e) {
            if (closed || stop.signal.aborted) return { done: true, value: void 0 };
            throw e;
          }
        }
      },
      [Symbol.asyncIterator]() {
        return { next: () => sub.next(), return: async () => {
          sub.close();
          return { done: true, value: void 0 };
        } };
      }
    };
    return sub;
  }
  /** Give a waiting `step.waitForEvent` its event. An event no wait has
   *  asked for yet is kept for the first that does (up to 20, 64 KB each). */
  async sendEvent(event) {
    return this.act("/events", { type: event.type, payload: event.payload ?? null });
  }
  /** Pause it, as `instance.pause()` of Cloudflare Workflows: nothing is
   *  interrupted — what it has in hand finishes (`waitingForPause`), a sleep
   *  or a wait goes on counting — and it stands still before its next
   *  request (`paused`, reason `user`) until `resume()`. It spends nothing
   *  while paused, holds across restarts and may stay paused as long as the
   *  run may last. */
  async pause() {
    return this.act("/pause", {});
  }
  /** Let a paused run go on: after `pause()`, after a top-up, or with a
   *  higher `maxCost` (up to the app's limit) when its spending limit
   *  stopped it. */
  async resume(opts = {}) {
    return this.act("/resume", opts.maxCost !== void 0 ? { maxCost: opts.maxCost } : {});
  }
  /** Run a failed run's failed step again; what came before it is kept,
   *  not redone and not paid for again. Only while `retryable`. */
  async retry() {
    return this.act("/retry", {});
  }
  /** End it. What it spent stays spent; what it wrote stays written. */
  async terminate() {
    return this.act("/terminate", {});
  }
  /** End it if need be and forget it: `get` and `list` no longer find it. */
  async delete() {
    await answer(this.transport, await retrying(() => this.transport.fetchAuthed(this.path(), { method: "DELETE" }), void 0, true));
  }
  async act(suffix, body) {
    const r = await retrying(
      () => this.transport.fetchAuthed(this.path(suffix), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
      void 0,
      true
    );
    return answer(this.transport, r);
  }
};
var ServerRuns = class {
  constructor(transport, base) {
    __publicField(this, "transport", transport);
    __publicField(this, "base", base);
  }
  async create(name, opts = {}) {
    const body = JSON.stringify({
      fn: name,
      ...opts.id !== void 0 ? { id: opts.id } : {},
      ...opts.params !== void 0 ? { params: opts.params } : {},
      ...opts.maxCost !== void 0 ? { maxCost: opts.maxCost } : {}
    });
    const start = () => this.transport.fetchAuthed(`${this.base()}/runs`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      ...signalOf(opts)
    });
    const r = await answer(this.transport, await retrying(start, opts.signal, opts.id === void 0));
    return new ServerRun(this.transport, this.base(), r.id);
  }
  /** A run by its id. Throws `APIError` (`no_run`, 404) when there is none. */
  async get(id, init) {
    const run = new ServerRun(this.transport, this.base(), id);
    await run.status(init);
    return run;
  }
  /** This user's runs in this app, newest first: going, and ended ones for
   *  30 days unless deleted. Without `steps`, `output` or `logs`. */
  async list(init) {
    const r = await answer(this.transport, await retrying(() => this.transport.fetchAuthed(`${this.base()}/runs`, signalOf(init)), init?.signal));
    return r.runs ?? [];
  }
};
function signalOf(init) {
  return init?.signal ? { signal: init.signal } : {};
}
async function answer(transport, resp) {
  if (!resp.ok) throw await transport.errorOf(resp);
  return await resp.json();
}
async function retrying(run, signal, offlineOnly = false) {
  const delays = [1e3, 2e3, 4e3, 8e3, 15e3, 15e3, 15e3];
  for (let i = 0; ; i++) {
    try {
      const r = await run();
      const away = offlineOnly ? r.status === 503 : r.status === 502 || r.status === 503 || r.status === 504;
      if (!away || i >= delays.length) return r;
      const t = await r.clone().text();
      if (/"code"\s*:/.test(t)) return r;
    } catch (e) {
      if (offlineOnly || signal?.aborted || e instanceof Error && e.name === "AbortError" || e instanceof APIError || i >= delays.length) throw e;
    }
    await new Promise((resolve, reject) => {
      const t = setTimeout(resolve, delays[i]);
      signal?.addEventListener("abort", () => {
        clearTimeout(t);
        reject(signal.reason ?? new DOMException("aborted", "AbortError"));
      }, { once: true });
    });
  }
}

// src/server.ts
var ServerFunctionError = class extends Error {
  constructor(code, message, extra = {}) {
    super(message);
    /** "error" (the function threw), "timeout", "cancelled", "call_lost",
     *  "limit_…" (which limit), "load", "not_json", "stalled", "nondeterminism". */
    __publicField(this, "code");
    /** The call's id. */
    __publicField(this, "call");
    /** The function's console output; only the app's creator receives it. */
    __publicField(this, "logs");
    /** The error's name inside the function, e.g. "TypeError". */
    __publicField(this, "errorName");
    /** The function's stack; only the app's creator receives it. */
    __publicField(this, "remoteStack");
    this.name = "ServerFunctionError";
    this.code = code;
    if (extra.call !== void 0) this.call = extra.call;
    if (extra.logs !== void 0) this.logs = extra.logs;
    if (extra.name !== void 0) this.errorName = extra.name;
    if (extra.stack !== void 0) this.remoteStack = extra.stack;
  }
};
var WAIT_SECONDS2 = 50;
var ServerService = class {
  constructor(transport, project) {
    __publicField(this, "transport", transport);
    __publicField(this, "project", project);
    __publicField(this, "runs");
    this.runs = new ServerRuns(transport, () => this.base());
  }
  /**
   * Start a run of a durable function (declared `"durable": true`) and
   * return it at once. With an `id`, a run of that id still going is
   * answered instead of a second one being started.
   */
  create(name, opts) {
    return this.runs.create(name, opts);
  }
  /** A run by its id: after a reload, on another device. */
  get(id, init) {
    return this.runs.get(id, init);
  }
  /** This user's runs in this app, going and recently ended. */
  list(init) {
    return this.runs.list(init);
  }
  base() {
    return this.project ? `/v1/p/${encodeURIComponent(this.project)}/fn` : "/v1/fn";
  }
  /**
   * Call a function the bundle lists under `server.functions`, wait for it
   * to end and return what it returned (any JSON value). Throws
   * `ServerFunctionError` when the call fails, `APIError` when it could
   * not be started (not signed in, no such function, the platform busy).
   */
  async call(name, data, opts = {}) {
    const start = () => this.transport.fetchAuthed(`${this.base()}/run/${name.split("/").map(encodeURIComponent).join("/")}?wait=${WAIT_SECONDS2}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data: data === void 0 ? null : data, ...opts.key ? { key: opts.key } : {} }),
      ...opts.signal ? { signal: opts.signal } : {}
    });
    let env = await this.envelope(opts.key ? await retrying(start, opts.signal) : await start());
    let seen = 0;
    for (; ; ) {
      if (env.progress_n > seen && env.progress !== void 0) {
        seen = env.progress_n;
        try {
          opts.onProgress?.(env.progress);
        } catch {
        }
      }
      if (env.status !== "running") break;
      const id = env.call, n = env.progress_n;
      env = await this.envelope(
        await retrying(
          () => this.transport.fetchAuthed(`${this.base()}/calls/${encodeURIComponent(id)}?wait=${WAIT_SECONDS2}&progress_n=${n}`, opts.signal ? { signal: opts.signal } : {}),
          opts.signal
        ),
        id
      );
    }
    if (env.logs?.length) {
      try {
        opts.onLogs?.(env.logs);
      } catch {
      }
    }
    if (env.status === "done") return env.result;
    const e = env.error ?? { code: env.status, message: "the call " + env.status };
    throw new ServerFunctionError(e.code, e.message, {
      call: env.call,
      ...env.logs ? { logs: env.logs } : {},
      ...e.name ? { name: e.name } : {},
      ...e.stack ? { stack: e.stack } : {}
    });
  }
  /** A response as a call's state, or the error it is. */
  async envelope(resp, call) {
    const text2 = await resp.clone().text();
    let body = {};
    try {
      body = JSON.parse(text2);
    } catch {
    }
    if (typeof body.call === "string" && typeof body.status === "string" && body.code !== "call_lost") {
      return body;
    }
    if (body.code === "call_lost") {
      throw new ServerFunctionError("call_lost", typeof body.error === "string" ? body.error : "this call is gone", call ? { call } : {});
    }
    throw await this.transport.errorOf(resp);
  }
  /** This user's running calls in this app (those started by `call`). */
  async running(init) {
    const r = await this.transport.getJSON(`${this.base()}/calls`, init);
    return r.calls ?? [];
  }
  /** End a running call. False when it had already ended. */
  async cancel(id) {
    const r = await this.transport.postJSON(`${this.base()}/calls/${encodeURIComponent(id)}/cancel`, {});
    return !!r.cancelled;
  }
  /**
   * The address of a path on the app's own host, where its routes are:
   * `client.server.url("/p/42")`. Relative on the app's own page.
   */
  url(path) {
    const p = path.startsWith("/") ? path : "/" + path;
    const here = typeof location !== "undefined" ? location.origin : "";
    if (/^https:\/\/[a-z0-9-]+\.runapps\.dev$/.test(here) || /^http:\/\/[a-z0-9-]+\.localhost(:\d+)?$/.test(here)) return here + p;
    if (!this.project) throw new Error("runapps: off the app's own address, server.fetch needs the client's `project` option");
    const local = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(this.transport.baseURL);
    return (local ? `http://${this.project}.localhost:8080` : `https://${this.project}.runapps.dev`) + p;
  }
  /**
   * Request one of the app's routes. The user's token goes along when the
   * client already holds one, so a route with `auth: "optional"` knows the
   * user and a public one works signed out; `auth: true` signs the user in
   * first (for a route declared `auth: "required"`). `token` sends a file
   * token (`client.files.sign`) as `X-RunApps-Token`, for a route declared
   * `auth: "token"`; then no user token goes along.
   */
  async fetch(path, init = {}) {
    const { auth, token: fileToken, headers, ...rest } = init;
    const h = new Headers(headers);
    if (fileToken) {
      h.set("X-RunApps-Token", fileToken);
      return fetch(this.url(path), { ...rest, headers: h });
    }
    const token = auth ? await this.transport.bearerToken() : this.transport.heldToken();
    if (token && !h.has("Authorization")) h.set("Authorization", `Bearer ${token}`);
    return fetch(this.url(path), { ...rest, headers: h });
  }
};

// src/tools.ts
var MEMORY_TTL_MS = 10 * 6e4;
var STORED_TTL_MS = 60 * 6e4;
var memo = /* @__PURE__ */ new Map();
function storageKey2(baseURL) {
  return `runapps_tools:${baseURL}`;
}
function readStored(baseURL) {
  try {
    const raw = globalThis.localStorage?.getItem(storageKey2(baseURL));
    if (!raw) return void 0;
    const v = JSON.parse(raw);
    if (Date.now() - v.at > STORED_TTL_MS || !Array.isArray(v.tools)) return void 0;
    return v.tools;
  } catch {
    return void 0;
  }
}
function writeStored(baseURL, tools) {
  try {
    globalThis.localStorage?.setItem(storageKey2(baseURL), JSON.stringify({ at: Date.now(), tools }));
  } catch {
  }
}
var ToolsService = class {
  constructor(transport, events) {
    __publicField(this, "transport", transport);
    __publicField(this, "events", events);
  }
  /**
   * The tools the platform runs now (cached: 10 minutes in memory, an
   * hour in localStorage; `refresh: true` asks again). Needs no sign-in.
   */
  async list(opts = {}) {
    const key = this.transport.baseURL;
    const hit = memo.get(key);
    if (!opts.refresh) {
      if (hit?.tools && Date.now() - hit.at < MEMORY_TTL_MS) return hit.tools;
      if (hit?.pending) return hit.pending;
      const stored = readStored(key);
      if (stored) {
        memo.set(key, { at: Date.now(), tools: stored });
        return stored;
      }
    }
    const pending = this.transport.getPublicJSON("/v1/tools", opts.signal ? { signal: opts.signal } : void 0).then((r) => {
      const tools = Array.isArray(r.data) ? r.data : [];
      memo.set(key, { at: Date.now(), tools });
      writeStored(key, tools);
      return tools;
    }).catch((err) => {
      memo.delete(key);
      throw err;
    });
    memo.set(key, { at: Date.now(), pending, ...hit?.tools ? { tools: hit.tools } : {} });
    return pending;
  }
  /** The tools as chat `tools` entries; `which` picks them (default all). Names the platform does not offer are left out. */
  async definitions(which = true, opts = {}) {
    const tools = await this.list(opts);
    const want = which === true ? null : new Set(which);
    return tools.filter((t) => !want || want.has(t.name)).map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.parameters } }));
  }
  /** Runs one tool. Throws an `APIError` when it fails (not charged) or the balance is short (402). */
  async call(name, args = {}, init) {
    const run = () => this.transport.postJSON(`/v1/tools/${encodeURIComponent(name)}`, args, init);
    if (!this.events) return run();
    return wrapEvents(this.events, { model: name, capability: "tool" }, run, (r) => ({ model: name, costUSD: r.usage?.total_cost }));
  }
  /**
   * Answers a model's calls of platform tools, in order: one tool message
   * per call (an error becomes `[error] …` for the model to read, as a
   * failed call costs nothing). `onToolCall` sees each start and end.
   */
  async runCalls(calls, opts = {}) {
    const out = [];
    for (const tc of calls) {
      const id = tc.id ?? "";
      const name = tc.function.name;
      let args = {};
      try {
        const parsed = tc.function.arguments ? JSON.parse(tc.function.arguments) : {};
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) args = parsed;
      } catch {
      }
      safely(opts.onToolCall, { id, name, args, status: "running" });
      try {
        const r = await this.call(name, args, opts.signal ? { signal: opts.signal } : void 0);
        out.push({ role: "tool", tool_call_id: id, content: r.content });
        safely(opts.onToolCall, { id, name, args, status: "done", content: r.content, data: r.data, cost: r.usage?.total_cost });
      } catch (err) {
        if (opts.signal?.aborted) throw err;
        const content = `[error] ${(err instanceof Error ? err.message : String(err)).replace(/^runapps: \d+ [\w-]+: /, "")}`;
        out.push({ role: "tool", tool_call_id: id, content });
        safely(opts.onToolCall, { id, name, args, status: "error", content });
      }
    }
    return out;
  }
};
function safely(fn, ev) {
  if (!fn) return;
  try {
    fn(ev);
  } catch (err) {
    console.warn("runapps: onToolCall threw", err);
  }
}
var WebService = class {
  constructor(tools) {
    __publicField(this, "tools", tools);
  }
  /** Searches the web (charged per call). */
  async search(query, opts = {}) {
    const { signal, ...rest } = opts;
    const r = await this.tools.call("web_search", { query, ...rest }, signal ? { signal } : void 0);
    return r.data?.results ?? [];
  }
  /** Reads a page: its main content as text (`format: "html"` for the HTML as it is). */
  async fetch(url, opts = {}) {
    const args = { url };
    if (opts.format) args.format = opts.format;
    if (opts.maxChars) args.max_chars = opts.maxChars;
    const r = await this.tools.call("web_fetch", args, opts.signal ? { signal: opts.signal } : void 0);
    return r.data;
  }
};

// src/sync/hook.ts
var txState = /* @__PURE__ */ new WeakMap();
var observedDbs = /* @__PURE__ */ new WeakMap();
var upgradeTx = /* @__PURE__ */ new WeakMap();
var internalDbs = /* @__PURE__ */ new WeakSet();
var lazyChecked = /* @__PURE__ */ new WeakSet();
var subscribers = /* @__PURE__ */ new Set();
var originals = null;
function clone(v) {
  try {
    return typeof structuredClone === "function" ? structuredClone(v) : v;
  } catch {
    return v;
  }
}
function isPlainObject2(v) {
  if (v === null || typeof v !== "object") return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}
function makeEvent(type, init, target) {
  let ev;
  if (init && typeof IDBVersionChangeEvent === "function") {
    ev = new IDBVersionChangeEvent(type, { oldVersion: init.oldVersion, newVersion: init.newVersion ?? null });
  } else {
    ev = new Event(type, { bubbles: false, cancelable: type === "error" });
    if (init) Object.assign(ev, init);
  }
  if (target) {
    for (const p of ["target", "currentTarget", "srcElement"]) {
      try {
        Object.defineProperty(ev, p, { value: target, configurable: true });
      } catch {
      }
    }
  }
  return ev;
}
var HookedOpenRequest = class {
  constructor(real, name, subs) {
    __publicField(this, "readyState", "pending");
    __publicField(this, "result");
    __publicField(this, "error", null);
    __publicField(this, "transaction", null);
    __publicField(this, "source", null);
    __publicField(this, "listeners", /* @__PURE__ */ new Map());
    __publicField(this, "handlers", { success: null, error: null, blocked: null, upgradeneeded: null });
    real.addEventListener("upgradeneeded", (ev) => {
      const e = ev;
      this.result = real.result;
      this.transaction = real.transaction;
      observedDbs.set(real.result, { name, subs });
      if (real.transaction) {
        track(real.transaction, name, subs);
        upgradeTx.set(real.result, real.transaction);
      }
      this.dispatch(makeEvent("upgradeneeded", { oldVersion: e.oldVersion, newVersion: e.newVersion }, this));
    });
    real.addEventListener("blocked", (ev) => {
      const e = ev;
      this.dispatch(makeEvent("blocked", { oldVersion: e.oldVersion, newVersion: e.newVersion }, this));
    });
    real.addEventListener("error", () => {
      this.error = real.error;
      this.readyState = "done";
      this.transaction = null;
      this.dispatch(makeEvent("error", void 0, this));
    });
    real.addEventListener("success", () => {
      const db = real.result;
      observedDbs.set(db, { name, subs });
      this.transaction = null;
      let settled = false;
      const deliver = () => {
        if (settled) return;
        settled = true;
        this.result = db;
        this.readyState = "done";
        this.dispatch(makeEvent("success", void 0, this));
      };
      const waits = [];
      let timeout = 0;
      for (const s of subs) {
        try {
          const p = s.opts.onOpen(db, name);
          if (p && typeof p.then === "function") {
            waits.push(p.catch(() => {
            }));
            timeout = Math.max(timeout, s.opts.openTimeoutMs);
          }
        } catch {
        }
      }
      if (waits.length === 0) {
        deliver();
        return;
      }
      const timer = setTimeout(deliver, timeout);
      Promise.all(waits).then(() => {
        clearTimeout(timer);
        deliver();
      });
    });
  }
  addEventListener(type, listener) {
    if (!listener) return;
    const fn = typeof listener === "function" ? listener : (ev) => listener.handleEvent(ev);
    let set = this.listeners.get(type);
    if (!set) this.listeners.set(type, set = /* @__PURE__ */ new Set());
    set.add(fn);
    listener.__rtFn = fn;
  }
  removeEventListener(type, listener) {
    if (!listener) return;
    const fn = typeof listener === "function" ? listener : listener.__rtFn;
    if (fn) this.listeners.get(type)?.delete(fn);
  }
  dispatchEvent(ev) {
    this.dispatch(ev);
    return !ev.defaultPrevented;
  }
  dispatch(ev) {
    const h = this.handlers[ev.type];
    if (h) {
      try {
        h.call(this, ev);
      } catch (err) {
        reportListenerError(err);
      }
    }
    for (const fn of this.listeners.get(ev.type) ?? []) {
      try {
        fn.call(this, ev);
      } catch (err) {
        reportListenerError(err);
      }
    }
  }
  get onsuccess() {
    return this.handlers.success ?? null;
  }
  set onsuccess(h) {
    this.handlers.success = h;
  }
  get onerror() {
    return this.handlers.error ?? null;
  }
  set onerror(h) {
    this.handlers.error = h;
  }
  get onblocked() {
    return this.handlers.blocked ?? null;
  }
  set onblocked(h) {
    this.handlers.blocked = h;
  }
  get onupgradeneeded() {
    return this.handlers.upgradeneeded ?? null;
  }
  set onupgradeneeded(h) {
    this.handlers.upgradeneeded = h;
  }
};
function reportListenerError(err) {
  setTimeout(() => {
    throw err;
  }, 0);
}
if (typeof IDBOpenDBRequest === "function") {
  Object.setPrototypeOf(HookedOpenRequest.prototype, IDBOpenDBRequest.prototype);
}
function cursorStore(cursor) {
  const src = cursor.source;
  return typeof IDBIndex === "function" && src instanceof IDBIndex ? src.objectStore : src;
}
function subscribersFor(factory, name) {
  if (name.startsWith("__runapps")) return [];
  const out = [];
  for (const s of subscribers) {
    if ((s.factory === null || s.factory === factory) && s.opts.include(name)) out.push(s);
  }
  return out;
}
function track(tx, dbName, subs) {
  if (txState.has(tx)) return;
  const st = { db: dbName, subs, ops: [] };
  txState.set(tx, st);
  tx.addEventListener("complete", () => {
    if (st.ops.length === 0) return;
    const ops = st.ops;
    st.ops = [];
    for (const s of st.subs) {
      const mine = ops.filter((op) => !s.opts.excludeStore(st.db, op.store));
      if (mine.length === 0) continue;
      try {
        s.opts.onCommit(st.db, mine);
      } catch (err) {
        reportListenerError(err);
      }
    }
  });
}
function lazyObserve(db) {
  if (lazyChecked.has(db) || internalDbs.has(db)) return void 0;
  lazyChecked.add(db);
  if (typeof indexedDB === "undefined") return void 0;
  const subs = subscribersFor(indexedDB, db.name);
  if (subs.length === 0) return void 0;
  const info = { name: db.name, subs };
  observedDbs.set(db, info);
  for (const s of subs) {
    try {
      void Promise.resolve(s.opts.onOpen(db, db.name)).catch(() => {
      });
    } catch {
    }
  }
  return info;
}
function withGeneratedKey(store, snapshot, key) {
  if (!store.autoIncrement || typeof store.keyPath !== "string" || store.keyPath === "") return snapshot;
  if (extractKey(snapshot, store.keyPath) !== void 0) return snapshot;
  injectKey(snapshot, store.keyPath, key);
  return snapshot;
}
function patchPrototypes() {
  const F = IDBFactory.prototype;
  const D = IDBDatabase.prototype;
  const S = IDBObjectStore.prototype;
  const C = IDBCursor.prototype;
  const o = originals = {
    open: F.open,
    deleteDatabase: F.deleteDatabase,
    transaction: D.transaction,
    put: S.put,
    add: S.add,
    get: S.get,
    delete: S.delete,
    clear: S.clear,
    deleteObjectStore: D.deleteObjectStore,
    getAllKeys: S.getAllKeys,
    cursorUpdate: C.update,
    cursorDelete: C.delete
  };
  const tracked = (store) => txState.get(store.transaction) ?? null;
  F.open = function(name, version) {
    const real = version === void 0 ? o.open.call(this, name) : o.open.call(this, name, version);
    const subs = subscribersFor(this, name);
    if (subs.length === 0) return real;
    return new HookedOpenRequest(real, name, subs);
  };
  F.deleteDatabase = function(name) {
    const subs = subscribersFor(this, name);
    const r = o.deleteDatabase.call(this, name);
    if (subs.length > 0) {
      r.addEventListener("success", () => {
        for (const s of subs) {
          try {
            s.opts.onDeleteDatabase(name);
          } catch {
          }
        }
      });
    }
    return r;
  };
  D.deleteObjectStore = function(name) {
    const info = observedDbs.get(this);
    o.deleteObjectStore.call(this, name);
    if (!info) return;
    const tx = upgradeTx.get(this);
    const st = tx ? txState.get(tx) : void 0;
    if (st) st.ops.push({ store: name, kind: "clear" });
  };
  D.transaction = function(storeNames, mode, options) {
    const tx = options !== void 0 ? o.transaction.call(this, storeNames, mode, options) : mode !== void 0 ? o.transaction.call(this, storeNames, mode) : o.transaction.call(this, storeNames);
    const info = observedDbs.get(this) ?? lazyObserve(this);
    if (info && tx.mode === "readwrite") track(tx, info.name, info.subs);
    return tx;
  };
  S.put = function(value, key) {
    const st = tracked(this);
    let prior = null;
    if (st && isPlainObject2(value)) {
      const k = key !== void 0 ? key : extractKey(value, this.keyPath);
      if (k !== void 0) {
        try {
          const g = o.get.call(this, k);
          const slot = prior = { value: void 0 };
          g.addEventListener("success", () => {
            slot.value = g.result;
          });
        } catch {
          prior = null;
        }
      }
    }
    const r = key === void 0 ? o.put.call(this, value) : o.put.call(this, value, key);
    if (st) {
      const store = this.name;
      const snapshot = clone(value);
      const priorSlot = prior;
      const self = this;
      r.addEventListener("success", () => {
        st.ops.push({ store, kind: "put", key: r.result, value: withGeneratedKey(self, snapshot, r.result), prior: priorSlot?.value });
      });
    }
    return r;
  };
  S.add = function(value, key) {
    const r = key === void 0 ? o.add.call(this, value) : o.add.call(this, value, key);
    const st = tracked(this);
    if (st) {
      const store = this.name;
      const snapshot = clone(value);
      const self = this;
      r.addEventListener("success", () => {
        st.ops.push({ store, kind: "put", key: r.result, value: withGeneratedKey(self, snapshot, r.result) });
      });
    }
    return r;
  };
  S.delete = function(query) {
    const st = tracked(this);
    if (!st) return o.delete.call(this, query);
    const store = this.name;
    let keys = [];
    if (typeof IDBKeyRange === "function" && query instanceof IDBKeyRange) {
      const kr = o.getAllKeys.call(this, query);
      kr.addEventListener("success", () => {
        keys = kr.result;
      });
    } else {
      keys = [query];
    }
    const r = o.delete.call(this, query);
    r.addEventListener("success", () => {
      for (const k of keys) st.ops.push({ store, kind: "del", key: k });
    });
    return r;
  };
  S.clear = function() {
    const st = tracked(this);
    const r = o.clear.call(this);
    if (st) {
      const store = this.name;
      r.addEventListener("success", () => {
        st.ops.push({ store, kind: "clear" });
      });
    }
    return r;
  };
  C.update = function(value) {
    const store = cursorStore(this);
    const st = tracked(store);
    let prior = null;
    if (st && isPlainObject2(value)) {
      try {
        const g = o.get.call(store, this.primaryKey);
        const slot = prior = { value: void 0 };
        g.addEventListener("success", () => {
          slot.value = g.result;
        });
      } catch {
        prior = null;
      }
    }
    const r = o.cursorUpdate.call(this, value);
    if (st) {
      const name = store.name;
      const snapshot = clone(value);
      const key = this.primaryKey;
      const priorSlot = prior;
      r.addEventListener("success", () => {
        st.ops.push({ store: name, kind: "put", key, value: snapshot, prior: priorSlot?.value });
      });
    }
    return r;
  };
  C.delete = function() {
    const store = cursorStore(this);
    const st = tracked(store);
    const key = this.primaryKey;
    const r = o.cursorDelete.call(this);
    if (st) {
      r.addEventListener("success", () => {
        st.ops.push({ store: store.name, kind: "del", key });
      });
    }
    return r;
  };
}
function restorePrototypes() {
  if (!originals) return;
  const o = originals;
  IDBFactory.prototype.open = o.open;
  IDBFactory.prototype.deleteDatabase = o.deleteDatabase;
  IDBDatabase.prototype.transaction = o.transaction;
  IDBObjectStore.prototype.put = o.put;
  IDBObjectStore.prototype.add = o.add;
  IDBObjectStore.prototype.delete = o.delete;
  IDBObjectStore.prototype.clear = o.clear;
  IDBDatabase.prototype.deleteObjectStore = o.deleteObjectStore;
  IDBCursor.prototype.update = o.cursorUpdate;
  IDBCursor.prototype.delete = o.cursorDelete;
  originals = null;
}
function installIndexedDBHook(opts) {
  if (typeof indexedDB === "undefined" || typeof IDBFactory !== "function" || typeof IDBDatabase !== "function" || typeof IDBObjectStore !== "function" || typeof IDBCursor !== "function") {
    return null;
  }
  if (!originals) patchPrototypes();
  const o = originals;
  const sub = { opts, factory: opts.factory ?? indexedDB };
  subscribers.add(sub);
  const factory = sub.factory;
  return {
    originalOpen: (name, version) => version === void 0 ? o.open.call(factory, name) : o.open.call(factory, name, version),
    markInternal(db) {
      internalDbs.add(db);
    },
    uninstall() {
      subscribers.delete(sub);
      if (subscribers.size === 0) restorePrototypes();
    }
  };
}

// src/sync/log.ts
var SYNC_DB_NAME = "__runapps_sync__";
var SYNC_DB_VERSION = 1;
var SYNC_STATE_DB_NAME = "__runapps_sync_state__";
var SYNC_STATE_DB_VERSION = 1;
function req(r) {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error ?? new Error("IndexedDB request failed"));
  });
}
function done(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted"));
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed"));
  });
}
var SyncLog = class {
  constructor(open) {
    __publicField(this, "open", open);
    __publicField(this, "mainPromise", null);
    __publicField(this, "statePromise", null);
  }
  openDb(name, version, upgrade, reset) {
    const p = new Promise((resolve, reject) => {
      const r = this.open(name, version);
      r.onupgradeneeded = () => upgrade(r.result);
      r.onsuccess = () => {
        const db = r.result;
        db.onversionchange = () => {
          db.close();
          reset();
        };
        resolve(db);
      };
      r.onerror = () => reject(r.error ?? new Error(`cannot open ${name}`));
      r.onblocked = () => reject(new Error(`${name} open blocked`));
    });
    p.catch(() => reset());
    return p;
  }
  db() {
    if (!this.mainPromise) {
      this.mainPromise = this.openDb(
        SYNC_DB_NAME,
        SYNC_DB_VERSION,
        (db) => {
          if (!db.objectStoreNames.contains("ops")) {
            const ops = db.createObjectStore("ops", { keyPath: "id", autoIncrement: true });
            ops.createIndex("store", ["db", "store"], { unique: false });
          }
          if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta");
        },
        () => this.mainPromise = null
      );
    }
    return this.mainPromise;
  }
  state() {
    if (!this.statePromise) {
      this.statePromise = this.openDb(
        SYNC_STATE_DB_NAME,
        SYNC_STATE_DB_VERSION,
        (db) => {
          if (!db.objectStoreNames.contains("applied")) db.createObjectStore("applied");
          if (!db.objectStoreNames.contains("marks")) db.createObjectStore("marks");
          if (!db.objectStoreNames.contains("dead")) db.createObjectStore("dead", { autoIncrement: true });
          if (!db.objectStoreNames.contains("info")) db.createObjectStore("info");
        },
        () => this.statePromise = null
      );
    }
    return this.statePromise;
  }
  async append(ops) {
    if (ops.length === 0) return;
    const db = await this.db();
    const tx = db.transaction("ops", "readwrite");
    const st = tx.objectStore("ops");
    for (const op of ops) st.add(op);
    await done(tx);
  }
  async pending() {
    const db = await this.db();
    const tx = db.transaction("ops", "readonly");
    const all = await req(tx.objectStore("ops").getAll());
    return all;
  }
  async pendingCount() {
    const db = await this.db();
    const tx = db.transaction("ops", "readonly");
    return req(tx.objectStore("ops").count());
  }
  async remove(ids) {
    if (ids.length === 0) return;
    const db = await this.db();
    const tx = db.transaction("ops", "readwrite");
    const st = tx.objectStore("ops");
    for (const id of ids) st.delete(id);
    await done(tx);
  }
  /** Give every op whose owner is `from` (undefined: logged before owners
   *  were recorded, or null: nobody signed in) to `to`. */
  async reassignOwner(from, to) {
    const db = await this.db();
    const tx = db.transaction("ops", "readwrite");
    const cur = tx.objectStore("ops").openCursor();
    cur.onsuccess = () => {
      const c = cur.result;
      if (!c) return;
      const op = c.value;
      if (from(op.owner)) c.update({ ...op, owner: to });
      c.continue();
    };
    await done(tx);
  }
  /** Move ops that can never be pushed out of the way. */
  async bury(ops) {
    if (ops.length === 0) return;
    const st = await this.state();
    const tx = st.transaction("dead", "readwrite");
    for (const { op, error } of ops) {
      const { value: _v, ...rest } = op;
      tx.objectStore("dead").add({ op: rest, error, at: Date.now() });
    }
    await done(tx);
    await this.remove(ops.map((o) => o.op.id).filter((id) => id !== void 0));
  }
  /** db\0store\0kid of every op set aside. */
  async deadKeys() {
    const st = await this.state();
    const tx = st.transaction("dead", "readonly");
    const all = await req(tx.objectStore("dead").getAll());
    return new Set(all.map((d) => d.op.db + "\0" + d.op.store + "\0" + d.op.kid));
  }
  async deadCount() {
    const st = await this.state();
    const tx = st.transaction("dead", "readonly");
    return req(tx.objectStore("dead").count());
  }
  async appliedFor(dbName, store) {
    const st = await this.state();
    const tx = st.transaction("applied", "readonly");
    const os = tx.objectStore("applied");
    const range = IDBKeyRange.bound([dbName, store], [dbName, store, []]);
    const keys = await req(os.getAllKeys(range));
    const vals = await req(os.getAll(range));
    const out = /* @__PURE__ */ new Map();
    keys.forEach((k, i) => out.set(k[2], vals[i]));
    return out;
  }
  /** Forget what this device holds of one store or a whole database,
   *  and the shard ETags under `markPrefix`. */
  async forgetApplied(dbName, store, markPrefix) {
    const st = await this.state();
    const tx = st.transaction(["applied", "marks"], "readwrite");
    const range = store === void 0 ? IDBKeyRange.bound([dbName], [dbName, []]) : IDBKeyRange.bound([dbName, store], [dbName, store, []]);
    tx.objectStore("applied").delete(range);
    tx.objectStore("marks").delete(IDBKeyRange.bound(markPrefix, markPrefix + "\uFFFF"));
    await done(tx);
  }
  /** Bookkeeping for one apply, in one transaction: what this device
   *  now holds of each store, and the shard ETags applied (undefined:
   *  forget). */
  async commitApply(dbName, applied, marks) {
    const st = await this.state();
    const tx = st.transaction(["applied", "marks"], "readwrite");
    const os = tx.objectStore("applied");
    for (const [store, entries] of applied) {
      for (const [kid, e] of entries) {
        if (e === void 0) os.delete([dbName, store, kid]);
        else os.put(e, [dbName, store, kid]);
      }
    }
    const m = tx.objectStore("marks");
    for (const [path, etag] of marks) {
      if (etag === void 0) m.delete(path);
      else m.put(etag, path);
    }
    await done(tx);
  }
  /** Every shard ETag applied record by record. */
  async marks() {
    const st = await this.state();
    const tx = st.transaction("marks", "readonly");
    const os = tx.objectStore("marks");
    const keys = await req(os.getAllKeys());
    const vals = await req(os.getAll());
    const out = /* @__PURE__ */ new Map();
    keys.forEach((k, i) => out.set(k, vals[i]));
    return out;
  }
  /** The user `applied` describes. */
  async stateOwner() {
    const st = await this.state();
    const tx = st.transaction("info", "readonly");
    return await req(tx.objectStore("info").get("owner"));
  }
  /** Forget everything held (applied and marks) and record a new owner. */
  async resetState(owner) {
    const st = await this.state();
    const tx = st.transaction(["applied", "marks", "info"], "readwrite");
    tx.objectStore("applied").clear();
    tx.objectStore("marks").clear();
    tx.objectStore("info").put(owner, "owner");
    await done(tx);
  }
  async setStateOwner(owner) {
    const st = await this.state();
    const tx = st.transaction("info", "readwrite");
    tx.objectStore("info").put(owner, "owner");
    await done(tx);
  }
  async getMeta(key) {
    const db = await this.db();
    const tx = db.transaction("meta", "readonly");
    return await req(tx.objectStore("meta").get(key));
  }
  async setMeta(entries) {
    const db = await this.db();
    const tx = db.transaction("meta", "readwrite");
    const st = tx.objectStore("meta");
    for (const k of Object.keys(entries)) {
      if (entries[k] === void 0) st.delete(k);
      else st.put(entries[k], k);
    }
    await done(tx);
  }
  /** Every meta entry whose key starts with `prefix`, as a map. */
  async metaWithPrefix(prefix) {
    const db = await this.db();
    const tx = db.transaction("meta", "readonly");
    const st = tx.objectStore("meta");
    const range = IDBKeyRange.bound(prefix, prefix + "\uFFFF");
    const keys = await req(st.getAllKeys(range));
    const vals = await req(st.getAll(range));
    const out = /* @__PURE__ */ new Map();
    keys.forEach((k, i) => out.set(k, vals[i]));
    return out;
  }
  /** Delete every meta entry whose key starts with one of `prefixes`. */
  async deleteMetaWithPrefix(...prefixes) {
    const db = await this.db();
    const tx = db.transaction("meta", "readwrite");
    const st = tx.objectStore("meta");
    for (const p of prefixes) st.delete(IDBKeyRange.bound(p, p + "\uFFFF"));
    await done(tx);
  }
  /** A new owner: every meta entry, and everything held. The ops (which
   *  carry their owner) and the dead letters stay. */
  async resetForOwner(owner) {
    const db = await this.db();
    const tx = db.transaction("meta", "readwrite");
    tx.objectStore("meta").clear();
    await done(tx);
    await this.resetState(owner);
  }
  close() {
    this.mainPromise?.then((db) => db.close()).catch(() => {
    });
    this.statePromise?.then((db) => db.close()).catch(() => {
    });
    this.mainPromise = null;
    this.statePromise = null;
  }
};

// src/sync/engine.ts
function isPlainRecord(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v) && !("$rt" in v);
}
function sameJSON(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}
function mergeRecord(cur, inc, changed) {
  if (!cur) return inc;
  if (inc.d || cur.d || !isPlainRecord(cur.v) || !isPlainRecord(inc.v)) {
    return inc.t >= cur.t ? inc : cur;
  }
  const curF = cur.f ?? {};
  const touched = changed ? new Set(changed) : null;
  const out = {};
  const f = {};
  const fields = /* @__PURE__ */ new Set([...Object.keys(cur.v), ...Object.keys(inc.v)]);
  for (const name of fields) {
    const inCur = name in cur.v;
    const inInc = name in inc.v;
    const curT = curF[name] ?? cur.t;
    const untouched = touched ? !touched.has(name) : inCur && inInc && sameJSON(cur.v[name], inc.v[name]);
    if (untouched) {
      if (inCur) {
        out[name] = cur.v[name];
        if (curF[name] !== void 0) f[name] = curF[name];
      }
      continue;
    }
    const incomingWins = inc.t >= curT;
    if (incomingWins) {
      if (inInc) {
        out[name] = inc.v[name];
        f[name] = inc.t;
      }
    } else if (inCur) {
      out[name] = cur.v[name];
      f[name] = curT;
    }
  }
  return { k: inc.k, v: out, t: Math.max(cur.t, inc.t), f };
}
function sameRecord(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  if (a.t !== b.t || !a.d !== !b.d || !sameJSON(a.k, b.k)) return false;
  if (!isPlainRecord(a.v) || !isPlainRecord(b.v)) return sameJSON(a.v, b.v);
  const names = Object.keys(a.v);
  if (names.length !== Object.keys(b.v).length) return false;
  for (const name of names) {
    if (!(name in b.v) || !sameJSON(a.v[name], b.v[name])) return false;
    if ((a.f?.[name] ?? a.t) !== (b.f?.[name] ?? b.t)) return false;
  }
  return true;
}
function mergeInto(shard, clearedAt, ops) {
  let changed = false;
  if (clearedAt > shard.cleared) {
    shard.cleared = clearedAt;
    changed = true;
    for (const kid of Object.keys(shard.r)) {
      if (shard.r[kid].t <= clearedAt) delete shard.r[kid];
    }
  }
  for (const { kid, rec, changed: fields } of ops) {
    if (rec.t <= shard.cleared) continue;
    const before = shard.r[kid];
    const after = mergeRecord(before, rec, fields);
    shard.r[kid] = after;
    if (!sameRecord(before, after)) changed = true;
  }
  return changed;
}
var TOMBSTONE_TTL_MS = 90 * 24 * 3600 * 1e3;
var PUSH_CONCURRENCY = 6;
var SHARD_CACHE_MAX = 256;
var ADOPTED_TS = 1;
var LEADER_WAIT_MS = 250;
var MAX_PUSH_DELAY_MS = 1e4;
var BACKOFF_MIN_MS = 5e3;
var BACKOFF_MAX_MS = 5 * 6e4;
var WAL_STALE_MS = 2 * 6e4;
var OTHER_OWNER_TTL_MS = 30 * 24 * 3600 * 1e3;
var MAX_FUTURE_MS = 24 * 3600 * 1e3;
var MAX_APPLY_ATTEMPTS = 3;
var SEEN_EVERY_MS = 10 * 6e4;
var WAL_PREFIX = "__runapps_sync_wal:";
var SEQ_KEY = "__runapps_sync_seq";
var CLOCK_KEY = "__runapps_sync_clock";
var OFFSET_KEY = "__runapps_sync_offset";
var Clock = class {
  constructor() {
    __publicField(this, "last", 0);
    __publicField(this, "offset", 0);
    __publicField(this, "onOffset", null);
  }
  wall() {
    return Date.now() + this.offset;
  }
  now() {
    const t = this.wall();
    this.last = t > this.last ? t : this.last + 1e-3;
    return this.last;
  }
  /** A write time seen in the cloud: the next local write is later. */
  witness(t) {
    if (t > this.last && t < this.wall() + MAX_FUTURE_MS) this.last = t;
  }
  observe(serverTime, localBefore, localAfter) {
    const off = serverTime - (localBefore + localAfter) / 2;
    if (Math.abs(off - this.offset) > 2e3) {
      this.offset = off;
      this.onOffset?.(off);
    }
  }
};
var MemoryStorage = class {
  constructor() {
    __publicField(this, "m", /* @__PURE__ */ new Map());
  }
  get length() {
    return this.m.size;
  }
  key(i) {
    return [...this.m.keys()][i] ?? null;
  }
  getItem(k) {
    return this.m.get(k) ?? null;
  }
  setItem(k, v) {
    this.m.set(k, String(v));
  }
  removeItem(k) {
    this.m.delete(k);
  }
};
function defaultStorage() {
  try {
    const ls = typeof window !== "undefined" ? window.localStorage : void 0;
    if (ls) {
      ls.setItem("__runapps_probe", "1");
      ls.removeItem("__runapps_probe");
      return ls;
    }
  } catch {
  }
  return new MemoryStorage();
}
var UserChangedError = class extends Error {
  constructor() {
    super("the signed-in user changed");
  }
};
function pathSeg(s) {
  return encodeURIComponent(s);
}
function randomId() {
  const c = globalThis.crypto;
  if (c?.randomUUID) return c.randomUUID().replace(/-/g, "").slice(0, 12);
  return Math.random().toString(36).slice(2, 14);
}
function emptyShard() {
  return { v: 1, cleared: 0, r: {} };
}
function toShard(value) {
  const s = value;
  const r = s && typeof s.r === "object" && s.r !== null && !Array.isArray(s.r) ? s.r : {};
  return { v: 1, cleared: typeof s?.cleared === "number" ? s.cleared : 0, r };
}
function validRec(rec) {
  return rec !== null && typeof rec === "object" && typeof rec.t === "number" && "k" in rec;
}
function toJournal(value) {
  const j = value;
  if (!j || j.v !== 1 || typeof j.t !== "number" || typeof j.s !== "object" || j.s === null) return null;
  for (const part of Object.values(j.s)) {
    if (!part || !Array.isArray(part.n) || !Array.isArray(part.o)) return null;
  }
  return j;
}
function recHash(rec) {
  return hash32(JSON.stringify(rec));
}
function newer(rec, a) {
  if (!a) return true;
  return rec.t > a.t || rec.t === a.t && a.h !== recHash(rec);
}
function permanentEncodeError(e) {
  if (e instanceof TypeError || e instanceof RangeError) return e.message.startsWith("runapps sync:");
  const name = e?.name;
  return name === "NotReadableError" || name === "NotFoundError" || name === "DataCloneError";
}
var SyncEngine = class {
  constructor(deps, options = {}) {
    __publicField(this, "deps", deps);
    __publicField(this, "options");
    __publicField(this, "log");
    __publicField(this, "hook");
    __publicField(this, "clock", new Clock());
    __publicField(this, "storage");
    __publicField(this, "tabId", randomId());
    __publicField(this, "schemas", /* @__PURE__ */ new Map());
    /** Shard ETags this device has applied. */
    __publicField(this, "etags", /* @__PURE__ */ new Map());
    /** The last copy of a shard this engine read or wrote, with its etag:
     *  the next write merges into it and sends If-Match, and only a 412
     *  (someone else wrote in between) costs a read. Oldest first. */
    __publicField(this, "shardCache", /* @__PURE__ */ new Map());
    /** Journals read (they never change), by path. */
    __publicField(this, "journalCache", /* @__PURE__ */ new Map());
    /** Every shard path the last listing showed, and the prefixes that
     *  listing covered: a path under a covered prefix that isn't listed
     *  does not exist, and is created with If-None-Match, unread. */
    __publicField(this, "listedPaths", /* @__PURE__ */ new Set());
    __publicField(this, "listedPrefixes", /* @__PURE__ */ new Set());
    /** Databases this device has pulled at least once (writes made before
     *  are weak, see LoggedOp.weak). */
    __publicField(this, "pulled", /* @__PURE__ */ new Set());
    /** Failed applies per shard path (see MAX_APPLY_ATTEMPTS). */
    __publicField(this, "applyFailures", /* @__PURE__ */ new Map());
    __publicField(this, "conns", /* @__PURE__ */ new Map());
    /** This tab's WAL, by commit. */
    __publicField(this, "walBatches", /* @__PURE__ */ new Map());
    __publicField(this, "walNext", 0);
    __publicField(this, "state", { state: "off", pending: 0 });
    __publicField(this, "paused", false);
    __publicField(this, "disposed", false);
    __publicField(this, "leader", true);
    __publicField(this, "pushTimer", null);
    __publicField(this, "pushDeadline", 0);
    /** The page is going away (pagehide): writes ask to outlive it. */
    __publicField(this, "leaving", false);
    /** Databases the app opened in this page — the ones a scan for
     *  records sync has never seen may open. */
    __publicField(this, "openedHere", /* @__PURE__ */ new Set());
    /** Called when this tab is granted the sync lock. */
    __publicField(this, "leaderWaiters", []);
    /** Followers waiting for the leader to pull a database for them. */
    __publicField(this, "pullWaiters", /* @__PURE__ */ new Map());
    __publicField(this, "pullTimer", null);
    __publicField(this, "backoffMs", 0);
    __publicField(this, "backoffUntil", 0);
    __publicField(this, "chain", Promise.resolve());
    __publicField(this, "cleanup", []);
    __publicField(this, "channel", null);
    __publicField(this, "metaLoaded", null);
    /** Ops of other users in the log (not counted as pending). */
    __publicField(this, "foreign", 0);
    /** Set while a sync cycle pushes or applies something. */
    __publicField(this, "moved", false);
    /** Set when an apply logged records the cloud did not have. */
    __publicField(this, "adoptedAny", false);
    __publicField(this, "pendingCache", null);
    __publicField(this, "readyResolve", () => {
    });
    __publicField(this, "readyPromise", new Promise((r) => this.readyResolve = r));
    __publicField(this, "logChain", Promise.resolve());
    this.options = {
      databases: options.databases ?? [],
      exclude: options.exclude ?? [],
      shards: Math.max(1, Math.min(64, options.shards ?? 8)),
      pushDelayMs: options.pushDelayMs ?? 2500,
      pullIntervalMs: options.pullIntervalMs ?? 6e4,
      openTimeoutMs: options.openTimeoutMs ?? 5e3,
      prefix: (options.prefix ?? "db").replace(/^\/+|\/+$/g, ""),
      journalFoldAfterMs: options.journalFoldAfterMs ?? 2 * 6e4,
      journalKeepMs: options.journalKeepMs ?? 36e5
    };
    this.storage = deps.storage ?? defaultStorage();
    this.readSharedClock();
    this.clock.onOffset = (off) => {
      this.safeSet(OFFSET_KEY, String(off));
      void this.log.setMeta({ "clock:offset": off }).catch(() => {
      });
    };
    const excludedDbs = new Set(this.options.exclude.filter((e) => !e.includes("/")));
    const excludedStores = new Set(this.options.exclude.filter((e) => e.includes("/")));
    const only = new Set(this.options.databases);
    this.hook = installIndexedDBHook({
      include: (name) => (only.size === 0 || only.has(name)) && !excludedDbs.has(name),
      excludeStore: (db, store) => excludedStores.has(db + "/" + store),
      onCommit: (db, ops) => this.onCommit(db, ops),
      onOpen: (db, name) => this.onOpen(db, name),
      onDeleteDatabase: (name) => this.onDeleteDatabase(name),
      openTimeoutMs: this.options.openTimeoutMs,
      factory: deps.factory
    });
    this.log = new SyncLog(
      (name, version) => this.hook ? this.hook.originalOpen(name, version) : indexedDB.open(name, version)
    );
    if (typeof window !== "undefined") this.attachBrowserTriggers();
    this.cleanup.push(deps.onAuthChange(() => void this.schedule("auth")));
    void this.refreshPending();
    void this.schedule("start");
  }
  // ── Public surface ───────────────────────────────────────────────
  status() {
    return { ...this.state };
  }
  /** Resolves once the first sync has run (or there is nobody to sync
   *  for). */
  ready() {
    return this.readyPromise;
  }
  /** Push pending changes and pull remote ones now. */
  now() {
    if (!this.leader) {
      this.post({ type: "sync:request" });
      return Promise.resolve();
    }
    return this.enqueue(() => this.sync());
  }
  pause() {
    this.paused = true;
  }
  resume() {
    this.paused = false;
    void this.schedule("resume");
  }
  dispose() {
    this.disposed = true;
    for (const c of this.cleanup) c();
    if (this.pushTimer) clearTimeout(this.pushTimer);
    if (this.pullTimer) clearInterval(this.pullTimer);
    this.channel?.close();
    for (const p of this.conns.values()) p.then((db) => db?.close()).catch(() => {
    });
    this.conns.clear();
    this.log.close();
    this.hook?.uninstall();
    for (const w of this.pullWaiters.values()) w();
    this.pullWaiters.clear();
  }
  /** Send to the other tabs of this origin. */
  post(msg) {
    try {
      this.channel?.postMessage(msg);
    } catch {
    }
  }
  // ── Shared storage: WAL, change counter, clock ───────────────────
  safeGet(key) {
    try {
      return this.storage.getItem(key);
    } catch {
      return null;
    }
  }
  safeSet(key, value) {
    try {
      this.storage.setItem(key, value);
    } catch {
    }
  }
  /** The tabs of an origin write with one clock: the server offset the
   *  syncing tab learned, and the latest write time any of them made or
   *  saw. Without it a tab that never syncs itself would stamp its writes
   *  with the device's own (possibly wrong) time, and lose to a write
   *  that was in fact made earlier. */
  readSharedClock() {
    const off = this.safeGet(OFFSET_KEY);
    if (off !== null && Number.isFinite(Number(off))) this.clock.offset = Number(off);
    const last = Number(this.safeGet(CLOCK_KEY));
    if (last > this.clock.last && last < this.clock.wall() + MAX_FUTURE_MS) this.clock.last = last;
  }
  saveClock() {
    if (!(Number(this.safeGet(CLOCK_KEY)) >= this.clock.last)) this.safeSet(CLOCK_KEY, String(this.clock.last));
  }
  readSeq() {
    return this.safeGet(SEQ_KEY);
  }
  bumpSeq() {
    try {
      this.storage.setItem(SEQ_KEY, String((Number(this.storage.getItem(SEQ_KEY)) || 0) + 1));
    } catch {
    }
  }
  writeWal() {
    const key = WAL_PREFIX + this.tabId;
    const all = [...this.walBatches.values()].flat();
    try {
      this.storage.setItem(CLOCK_KEY, String(this.clock.last));
      if (all.length === 0) {
        this.storage.removeItem(key);
        return;
      }
      try {
        this.storage.setItem(key, JSON.stringify(all));
      } catch {
        const byDb = /* @__PURE__ */ new Map();
        for (const e of all) {
          const cur = byDb.get(e[0]);
          if (!cur || e[3] > cur[3]) byDb.set(e[0], [e[0], "*", "?", e[3], e[4], e[5]]);
        }
        this.storage.setItem(key, JSON.stringify([...byDb.values()]));
      }
    } catch {
    }
  }
  /** Every tab's WAL entries, by storage key. */
  readWal() {
    const out = /* @__PURE__ */ new Map();
    try {
      const keys = [];
      for (let i = 0; i < this.storage.length; i++) {
        const k = this.storage.key(i);
        if (k && k.startsWith(WAL_PREFIX)) keys.push(k);
      }
      for (const k of keys) {
        try {
          const v = JSON.parse(this.storage.getItem(k) ?? "[]");
          if (Array.isArray(v)) out.set(k, v);
        } catch {
        }
      }
    } catch {
    }
    return out;
  }
  // ── Hook callbacks ───────────────────────────────────────────────
  onCommit(db, ops) {
    const owner = this.deps.userId();
    const logged = [];
    const localClears = [];
    this.readSharedClock();
    let ts = this.clock.now();
    for (const op of ops) {
      if (op.kind === "clear") {
        if (owner === null) localClears.push(op.store);
        else logged.push({ db, store: op.store, kind: "clear", kid: "", ts, owner });
        ts = this.clock.now();
      } else if (op.kind === "del") {
        logged.push({ db, store: op.store, kind: "del", kid: keyId(op.key), key: encodeKey(op.key), ts, owner });
      } else {
        logged.push({
          db,
          store: op.store,
          kind: "put",
          kid: keyId(op.key),
          key: encodeKey(op.key),
          value: op.value,
          changed: op.prior === void 0 ? void 0 : changedFields(op.prior, op.value),
          ts,
          owner
        });
      }
    }
    const wall = Date.now();
    const batch = ++this.walNext;
    this.walBatches.set(
      batch,
      logged.map((op) => [db, op.store, op.kind === "clear" ? "*" : op.kid, op.ts, wall, owner])
    );
    this.writeWal();
    this.bumpSeq();
    this.enqueueLog(logged, batch, localClears.length ? () => this.forgetLocal(db, localClears) : void 0);
    const byStore = /* @__PURE__ */ new Map();
    for (const op of ops) {
      let e = byStore.get(op.store);
      if (!e) byStore.set(op.store, e = { keys: [], cleared: false });
      if (op.kind === "clear") {
        e.cleared = true;
        e.keys = [];
      } else if (!e.cleared) {
        e.keys.push(op.key);
      }
    }
    for (const [store, e] of byStore) {
      const change = { db, store, keys: e.keys, cleared: e.cleared, source: "tab" };
      this.post({ type: "db:change", change });
    }
  }
  enqueueLog(ops, walBatch, before) {
    this.logChain = this.logChain.then(async () => {
      if (before) await before();
      await this.markWeak(ops);
      await this.log.append(ops);
      this.pendingCache = null;
      if (walBatch !== void 0) {
        this.walBatches.delete(walBatch);
        this.writeWal();
        this.bumpSeq();
      }
      await this.refreshPending();
      if (!this.leader) this.post({ type: "sync:request" });
    }).catch((err) => this.fail(err));
    this.schedulePush();
  }
  /** Ops written before this device ever pulled their database lose to
   *  the cloud's copy (an app writing its defaults on a new device). */
  async markWeak(ops) {
    const seen = /* @__PURE__ */ new Map();
    for (const op of ops) {
      if (op.ts === ADOPTED_TS) continue;
      let p = seen.get(op.db);
      if (p === void 0) seen.set(op.db, p = await this.isPulled(op.db));
      if (!p) op.weak = true;
    }
  }
  async isPulled(db) {
    if (this.pulled.has(db)) return true;
    try {
      if (await this.log.getMeta("pulled:" + db)) {
        this.pulled.add(db);
        return true;
      }
      const legacy = await this.log.metaWithPrefix(`etag:${this.dbPrefix(db)}`);
      return legacy.size > 0;
    } catch {
      return false;
    }
  }
  /** The app emptied stores while nobody was signed in: forget what this
   *  device held of them, so the next pull fills them again. */
  async forgetLocal(db, stores) {
    for (const store of stores) {
      const prefix = `${this.dbPrefix(db)}${pathSeg(store)}/`;
      for (const p of [...this.etags.keys()]) if (p.startsWith(prefix)) this.etags.delete(p);
      await this.log.forgetApplied(db, store, prefix);
      await this.log.deleteMetaWithPrefix("etag:" + prefix);
    }
    this.pulled.delete(db);
    await this.log.setMeta({ ["pulled:" + db]: void 0 });
  }
  async onOpen(db, name) {
    const schema = /* @__PURE__ */ new Map();
    const names = Array.from(db.objectStoreNames);
    if (names.length > 0) {
      const tx = db.transaction(names, "readonly");
      for (const n of names) {
        const st = tx.objectStore(n);
        schema.set(n, { keyPath: st.keyPath, autoIncrement: st.autoIncrement });
        if (st.autoIncrement && typeof console !== "undefined") {
          console.warn(
            `[runapps sync] "${name}/${n}" uses autoIncrement keys: records created on two devices while offline can get the same key, and only one survives. Prefer client-generated ids (e.g. crypto.randomUUID()).`
          );
        }
      }
    }
    this.schemas.set(name, schema);
    this.openedHere.add(name);
    await this.log.setMeta({ ["schema:" + name]: Object.fromEntries(schema) }).catch(() => {
    });
    if (!this.deps.userId() || this.paused) return;
    if (!this.leader && !await this.becomesLeader(LEADER_WAIT_MS)) {
      await this.askLeaderToPull(name);
      return;
    }
    await this.pullOne(name).catch(() => {
    });
  }
  /** Pull one database now (an open waits for it). */
  pullOne(name) {
    const run = this.enqueue(async () => {
      const userId = this.deps.userId();
      if (!userId || this.paused || this.disposed) return;
      const check2 = this.checker(userId);
      const before = this.state;
      this.setState({ state: "syncing" });
      try {
        await this.loadMeta();
        await this.reloadSchemas();
        await this.recoverWal();
        await this.ensureOwner(userId);
        const errors = [];
        await this.pullDbs(name, check2, errors);
        if (errors.length) throw errors[0];
      } finally {
        if (this.state.state === "syncing") {
          if (before.state === "error" || before.state === "offline") this.setState({ state: before.state, error: before.error });
          else this.setState({ state: "idle" });
        }
      }
    });
    const after = () => {
      if (!this.disposed && this.state.lastSyncedAt === void 0) void this.schedule("open");
    };
    run.then(after, after);
    return run;
  }
  askLeaderToPull(name) {
    if (!this.channel) return Promise.resolve();
    const id = randomId();
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pullWaiters.delete(id);
        resolve();
      }, this.options.openTimeoutMs);
      this.pullWaiters.set(id, () => {
        clearTimeout(timer);
        resolve();
      });
      this.post({ type: "pull", db: name, id });
    });
  }
  onDeleteDatabase(name) {
    const schema = this.schemas.get(name);
    const stores = schema ? Array.from(schema.keys()) : [];
    this.schemas.delete(name);
    this.conns.get(name)?.then((db) => db?.close()).catch(() => {
    });
    this.conns.delete(name);
    const owner = this.deps.userId();
    this.readSharedClock();
    const ts = this.clock.now();
    const forget = async () => {
      const prefix = this.dbPrefix(name);
      for (const p of [...this.etags.keys()]) if (p.startsWith(prefix)) this.etags.delete(p);
      for (const p of [...this.shardCache.keys()]) if (p.startsWith(prefix)) this.shardCache.delete(p);
      await this.log.deleteMetaWithPrefix("etag:" + prefix, `adopted:${name}/`);
      await this.log.setMeta({ ["schema:" + name]: void 0 });
      await this.log.forgetApplied(name, void 0, prefix);
      if (owner === null) {
        this.pulled.delete(name);
        await this.log.setMeta({ ["pulled:" + name]: void 0 });
      }
    };
    if (owner === null) {
      this.logChain = this.logChain.then(forget).catch((err) => this.fail(err));
      return;
    }
    const op = { db: name, store: "", kind: "dbclear", kid: "", value: stores, ts, owner };
    const batch = ++this.walNext;
    this.walBatches.set(batch, [[name, "*", "*", ts, Date.now(), owner]]);
    this.writeWal();
    this.bumpSeq();
    this.enqueueLog([op], batch, forget);
  }
  // ── Scheduling ───────────────────────────────────────────────────
  attachBrowserTriggers() {
    const on = (target, type, fn) => {
      target.addEventListener(type, fn);
      this.cleanup.push(() => target.removeEventListener(type, fn));
    };
    on(window, "online", () => {
      this.backoffUntil = 0;
      void this.schedule("online");
    });
    on(window, "focus", () => void this.schedule("focus"));
    on(window, "pagehide", () => this.flush(true));
    on(window, "pageshow", () => {
      this.leaving = false;
    });
    if (typeof document !== "undefined") {
      on(document, "visibilitychange", () => {
        if (document.visibilityState === "visible") {
          this.leaving = false;
          void this.schedule("visible");
        } else {
          this.flush(false);
        }
        this.updatePullTimer();
      });
    }
    this.updatePullTimer();
    if (typeof BroadcastChannel === "function") {
      this.channel = new BroadcastChannel("__runapps_db_change__");
      this.channel.onmessage = (ev) => {
        const d = ev.data;
        if (!d) return;
        if (d.type === "db:change") {
          this.deps.events.emit("db:change", d.change);
        } else if (d.type === "sync:state") {
          if (!this.leader) {
            this.state = { ...d.state };
            this.deps.events.emit("sync:state", { ...d.state });
            if (d.state.state !== "syncing") this.readyResolve();
          }
        } else if (d.type === "sync:request") {
          if (this.leader) {
            this.post({ type: "sync:state", state: { ...this.state } });
            void this.schedule("peer");
          }
        } else if (d.type === "pull") {
          if (this.leader) {
            const id = d.id;
            void this.pullOne(d.db).catch(() => {
            }).then(() => this.post({ type: "pulled", id }));
          }
        } else if (d.type === "pulled") {
          const w = this.pullWaiters.get(d.id);
          if (w) {
            this.pullWaiters.delete(d.id);
            w();
          }
        } else if (d.source === "remote") {
          this.deps.events.emit("db:change", d);
        }
      };
    }
    const locks = navigator.locks;
    if (locks && typeof locks.request === "function") {
      this.leader = false;
      this.post({ type: "sync:request" });
      void locks.request("__runapps_sync__", () => {
        this.becameLeader();
        void this.schedule("leader");
        return new Promise(() => {
        });
      }).catch(() => {
        this.becameLeader();
      });
    }
  }
  becameLeader() {
    this.leader = true;
    for (const w of this.leaderWaiters.splice(0)) w();
  }
  /** Resolves true once this tab holds the sync lock, false after `ms`. */
  becomesLeader(ms) {
    if (this.leader) return Promise.resolve(true);
    return new Promise((resolve) => {
      const waiter = () => {
        clearTimeout(timer);
        resolve(true);
      };
      const timer = setTimeout(() => {
        this.leaderWaiters = this.leaderWaiters.filter((w) => w !== waiter);
        resolve(false);
      }, ms);
      this.leaderWaiters.push(waiter);
    });
  }
  updatePullTimer() {
    const visible = typeof document === "undefined" || document.visibilityState !== "hidden";
    if (visible && !this.pullTimer && this.options.pullIntervalMs > 0) {
      this.pullTimer = setInterval(() => void this.schedule("interval"), this.options.pullIntervalMs);
      this.pullTimer.unref?.();
    } else if (!visible && this.pullTimer) {
      clearInterval(this.pullTimer);
      this.pullTimer = null;
    }
  }
  /** Push what is waiting now (the page is being hidden or left). */
  flush(leaving) {
    if (this.disposed) return;
    if (leaving) this.leaving = true;
    if (!this.pushTimer && !this.state.pending) return;
    if (this.pushTimer) clearTimeout(this.pushTimer);
    this.pushTimer = null;
    this.pushDeadline = 0;
    if (!this.leader) {
      this.post({ type: "sync:request" });
      return;
    }
    void this.schedule(leaving ? "pagehide" : "hidden");
  }
  schedulePush() {
    if (this.disposed) return;
    const now = Date.now();
    if (!this.pushDeadline) this.pushDeadline = now + MAX_PUSH_DELAY_MS;
    const delay = Math.max(0, Math.min(this.options.pushDelayMs, this.pushDeadline - now));
    if (this.pushTimer) clearTimeout(this.pushTimer);
    this.pushTimer = setTimeout(() => {
      this.pushTimer = null;
      this.pushDeadline = 0;
      void this.schedule("push");
    }, delay);
    this.pushTimer.unref?.();
  }
  schedule(_reason) {
    if (this.disposed || this.paused || !this.leader) return Promise.resolve();
    if (!this.deps.userId()) {
      this.setState({ state: "off" });
      return Promise.resolve();
    }
    if (Date.now() < this.backoffUntil) return Promise.resolve();
    return this.enqueue(() => this.sync());
  }
  enqueue(fn) {
    const run = this.chain.then(fn, fn);
    this.chain = run.catch(() => {
    });
    return run;
  }
  // ── State ────────────────────────────────────────────────────────
  setState(patch) {
    const next = { ...this.state, ...patch };
    if (patch.state && patch.state !== "error" && patch.state !== "offline") delete next.error;
    if (!next.failed) delete next.failed;
    const changed = next.state !== this.state.state || next.pending !== this.state.pending || next.failed !== this.state.failed || next.lastSyncedAt !== this.state.lastSyncedAt || next.lastChangeAt !== this.state.lastChangeAt || next.error !== this.state.error;
    this.state = next;
    if (patch.state && patch.state !== "syncing") this.readyResolve();
    if (changed) {
      this.deps.events.emit("sync:state", { ...next });
      if (this.leader) this.post({ type: "sync:state", state: { ...next } });
    }
  }
  async refreshPending() {
    try {
      const n = await this.log.pendingCount();
      const failed = await this.log.deadCount();
      this.setState({ pending: Math.max(0, n - this.foreign), failed });
    } catch {
    }
  }
  fail(err) {
    const offline = typeof navigator !== "undefined" && navigator.onLine === false;
    const msg = err instanceof Error ? err.message : String(err);
    this.backoffMs = this.backoffMs ? Math.min(this.backoffMs * 2, BACKOFF_MAX_MS) : BACKOFF_MIN_MS;
    this.backoffUntil = Date.now() + this.backoffMs;
    this.setState({ state: offline ? "offline" : "error", error: msg });
    if (!offline && typeof console !== "undefined") console.warn("[runapps sync]", msg);
  }
  // ── Meta, owner, recovery ────────────────────────────────────────
  dbPrefix(db) {
    return `${this.options.prefix}/${pathSeg(db)}/`;
  }
  journalPrefix(db) {
    return `${this.options.prefix}/@j/${pathSeg(db)}/`;
  }
  shardPath(db, store, shard) {
    return `${this.dbPrefix(db)}${pathSeg(store)}/${shard}.json`;
  }
  /** db, store and shard of a shard path; null for anything else. */
  parseShardPath(path) {
    const p = this.options.prefix + "/";
    if (!path.startsWith(p)) return null;
    const m = /^(?!@j\/)([^/]+)\/([^/]+)\/(\d+)\.json$/.exec(path.slice(p.length));
    if (!m) return null;
    try {
      return { db: decodeURIComponent(m[1]), store: decodeURIComponent(m[2]), n: Number(m[3]) };
    } catch {
      return null;
    }
  }
  parseJournalPath(path) {
    const p = this.options.prefix + "/@j/";
    if (!path.startsWith(p)) return null;
    const m = /^([^/]+)\/[^/]+\.json$/.exec(path.slice(p.length));
    if (!m) return null;
    try {
      return { db: decodeURIComponent(m[1]) };
    } catch {
      return null;
    }
  }
  async loadMeta() {
    if (!this.metaLoaded) {
      this.metaLoaded = (async () => {
        for (const [path, etag] of await this.log.marks()) this.etags.set(path, etag);
        for (const k of (await this.log.metaWithPrefix("pulled:")).keys()) this.pulled.add(k.slice(7));
        const off = await this.log.getMeta("clock:offset");
        if (typeof off === "number") {
          this.clock.offset = off;
          if (this.safeGet(OFFSET_KEY) === null) this.safeSet(OFFSET_KEY, String(off));
        }
        await this.reloadSchemas();
      })();
      this.metaLoaded.catch(() => {
        this.metaLoaded = null;
      });
    }
    return this.metaLoaded;
  }
  /** Shard ETags an SDK before 0.20 applied (whole shards, without
   *  recording records). A shard still at that version is recorded from
   *  its content, without writing anything here. An older SDK still open
   *  in another tab keeps writing these. */
  async legacyEtags() {
    const out = /* @__PURE__ */ new Map();
    for (const [k, v] of await this.log.metaWithPrefix("etag:")) out.set(k.slice(5), v);
    return out;
  }
  /** Schemas as the tabs last saw them (a follower may have opened a
   *  database this tab never did). */
  async reloadSchemas() {
    for (const [k, v] of await this.log.metaWithPrefix("schema:")) {
      const name = k.slice(7);
      if (this.openedHere.has(name) && this.schemas.has(name)) continue;
      this.schemas.set(name, new Map(Object.entries(v)));
    }
  }
  checker(userId) {
    return () => {
      if (this.deps.userId() !== userId) throw new UserChangedError();
    };
  }
  /** The local copy belongs to one user. Another user signing in on the
   *  same browser starts from the server's copy, never from theirs; the
   *  first user's unsent changes stay in the log, for when they sign in
   *  here again. */
  async ensureOwner(userId) {
    const owner = await this.log.getMeta("owner");
    const stateOwner = await this.log.stateOwner();
    if (owner === userId && stateOwner === userId) return;
    if (owner !== void 0 && owner !== userId) {
      await this.log.reassignOwner((o) => o == null, owner);
      for (const [db, schema] of this.schemas) {
        const stores = [...schema.keys()].filter((s) => !this.storeExcluded(db, s));
        if (stores.length === 0) continue;
        const h = await this.conn(db);
        if (!h) continue;
        const present = stores.filter((s) => h.objectStoreNames.contains(s));
        if (present.length === 0) continue;
        const tx = h.transaction(present, "readwrite");
        for (const s of present) tx.objectStore(s).clear();
        await done(tx);
        for (const store of present) this.emitChange({ db, store, keys: [], cleared: true, source: "remote" });
      }
      const schemas = {};
      for (const [db, schema] of this.schemas) schemas["schema:" + db] = Object.fromEntries(schema);
      await this.log.resetForOwner(userId);
      await this.log.setMeta({ ...schemas, "clock:offset": this.clock.offset });
      this.pulled.clear();
      this.journalCache.clear();
      this.listedPaths.clear();
      this.listedPrefixes.clear();
    } else if (stateOwner !== userId) {
      await this.log.resetState(userId);
    }
    this.etags.clear();
    this.shardCache.clear();
    this.applyFailures.clear();
    this.pendingCache = null;
    await this.log.setMeta({ owner: userId });
  }
  /** Writes whose logging never finished (their tab closed between the
   *  commit and the log write): log them again from the database. */
  async recoverWal() {
    const now = Date.now();
    const ownKey = WAL_PREFIX + this.tabId;
    const stale = [];
    const staleKeys = [];
    for (const [k, entries] of this.readWal()) {
      if (k === ownKey) continue;
      if (entries.every((e) => now - e[4] > WAL_STALE_MS)) {
        stale.push(...entries);
        staleKeys.push(k);
      }
    }
    if (stale.length === 0) return;
    const pending = await this.log.pending();
    const logged = /* @__PURE__ */ new Map();
    for (const op of pending) {
      const k = op.db + "\0" + op.store + "\0" + op.kid;
      logged.set(k, Math.max(logged.get(k) ?? 0, op.ts));
    }
    const ops = [];
    for (const [db, store, kid, ts, , owner] of stale) {
      if (kid === "?") {
        console.warn("[runapps sync] some changes made just before a tab closed could not be recovered", db);
        continue;
      }
      if (store === "*") {
        if ((logged.get(db + "\0\0") ?? 0) < ts) ops.push({ db, store: "", kind: "dbclear", kid: "", value: [], ts, owner });
        continue;
      }
      if (kid === "*") {
        if ((logged.get(db + "\0" + store + "\0") ?? 0) < ts) ops.push({ db, store, kind: "clear", kid: "", ts, owner });
        continue;
      }
      if ((logged.get(db + "\0" + store + "\0" + kid) ?? 0) >= ts) continue;
      let key;
      try {
        key = decodeKey(JSON.parse(kid));
      } catch {
        continue;
      }
      let value;
      let found = false;
      const ok = await this.withStore(db, store, "readonly", (st) => {
        const r = st.get(key);
        r.onsuccess = () => {
          value = r.result;
          found = r.result !== void 0;
        };
      }).catch(() => false);
      if (!ok) continue;
      ops.push(
        found ? { db, store, kind: "put", kid, key: encodeKey(key), value, ts, owner } : { db, store, kind: "del", kid, key: encodeKey(key), ts, owner }
      );
    }
    if (ops.length) {
      await this.markWeak(ops);
      await this.log.append(ops);
      this.pendingCache = null;
    }
    for (const k of staleKeys) {
      try {
        this.storage.removeItem(k);
      } catch {
      }
    }
    this.bumpSeq();
  }
  // ── Sync ─────────────────────────────────────────────────────────
  async sync() {
    if (this.disposed || this.paused || !this.leader) return;
    const userId = this.deps.userId();
    if (!userId) {
      this.setState({ state: "off" });
      return;
    }
    const check2 = this.checker(userId);
    this.setState({ state: "syncing" });
    this.moved = false;
    this.adoptedAny = false;
    const errors = [];
    const keep = (e) => {
      if (e instanceof UserChangedError) throw e;
      errors.push(e);
    };
    try {
      await this.loadMeta();
      await this.reloadSchemas();
      await this.logChain;
      await this.recoverWal();
      await this.ensureOwner(userId);
      const compared = this.schemas.size > 0;
      await this.pullDbs(null, check2, errors).catch(keep);
      await this.push(userId, check2).catch(keep);
      await this.adoptScan(check2).catch(keep);
      if (this.adoptedAny) await this.push(userId, check2).catch(keep);
      await this.refreshPending();
      if (errors.length) throw errors[0];
      this.backoffMs = 0;
      this.backoffUntil = 0;
      const now = Date.now();
      this.setState({ state: "idle", ...compared ? { lastSyncedAt: now } : {}, ...this.moved ? { lastChangeAt: now } : {} });
    } catch (err) {
      await this.refreshPending();
      if (err instanceof UserChangedError) {
        this.setState({ state: "idle" });
        queueMicrotask(() => void this.schedule("auth"));
        return;
      }
      this.fail(err);
    }
  }
  storeExcluded(db, store) {
    return this.options.exclude.includes(db + "/" + store) || this.options.exclude.includes(db);
  }
  shardOf(kid) {
    return hash32(kid) % this.options.shards;
  }
  async readShard(path) {
    const before = Date.now();
    const r = await this.deps.remote.getJSON(path);
    if (r.status !== "corrupt" && r.serverTime) this.clock.observe(r.serverTime, before, Date.now());
    if (r.status === "ok") return { shard: toShard(r.value), etag: r.etag };
    if (r.status === "corrupt") return { shard: emptyShard(), etag: r.etag || void 0 };
    return { shard: emptyShard() };
  }
  // ── Push ─────────────────────────────────────────────────────────
  async push(userId, check2) {
    const all = await this.log.pending();
    const wall = this.clock.wall();
    const stale = all.filter((op) => op.owner != null && op.owner !== userId && wall - op.ts > OTHER_OWNER_TTL_MS);
    if (stale.length) await this.log.remove(stale.map((op) => op.id).filter((id) => id !== void 0));
    const mine = all.filter((op) => op.owner == null || op.owner === userId);
    this.foreign = all.length - mine.length - stale.length;
    if (mine.length === 0) return;
    const byDb = /* @__PURE__ */ new Map();
    for (const op of mine) {
      let g = byDb.get(op.db);
      if (!g) byDb.set(op.db, g = []);
      g.push(op);
    }
    const errors = [];
    for (const [db, ops] of byDb) {
      try {
        await this.pushDb(db, ops, check2);
      } catch (e) {
        if (e instanceof UserChangedError) throw e;
        errors.push(e);
      }
    }
    if (errors.length) throw errors[0];
  }
  async pushDb(db, ops, check2) {
    const idsOf = (list) => list.map((op) => op.id).filter((id) => id !== void 0);
    const settling = new Set(idsOf(ops));
    const settle = async (ids) => {
      if (ids.length === 0) return;
      await this.log.remove(ids);
      this.pendingCache = null;
      this.moved = true;
      await this.refreshPending();
    };
    const expanded = [];
    for (const op of ops) {
      if (op.kind !== "dbclear") {
        expanded.push(op);
        continue;
      }
      const stores = new Set(Array.isArray(op.value) ? op.value : []);
      for (const s of this.schemas.get(db)?.keys() ?? []) stores.add(s);
      for (const e of await this.deps.remote.list(this.dbPrefix(db))) {
        const p = this.parseShardPath(e.path);
        if (p && p.db === db) stores.add(p.store);
      }
      for (const store of stores) expanded.push({ ...op, store, kind: "clear" });
    }
    const groups = /* @__PURE__ */ new Map();
    for (const op of expanded) {
      let g = groups.get(op.store);
      if (!g) groups.set(op.store, g = []);
      g.push(op);
    }
    const writes = [];
    const buried = [];
    const afterStore = /* @__PURE__ */ new Map();
    const dropNow = [];
    for (const [store, g] of groups) {
      if (this.storeExcluded(db, store)) {
        dropNow.push(...idsOf(g));
        continue;
      }
      let clearedAt = 0;
      let lastClear = -1;
      g.forEach((op, i) => {
        if (op.kind === "clear") {
          clearedAt = Math.max(clearedAt, op.weak ? ADOPTED_TS : op.ts);
          lastClear = i;
        }
      });
      const byShard = /* @__PURE__ */ new Map();
      for (const op of g.slice(lastClear + 1)) {
        let so;
        try {
          so = await this.encodeOp(op);
        } catch (e) {
          if (!permanentEncodeError(e)) throw e;
          buried.push({ op, error: e instanceof Error ? e.message : String(e) });
          continue;
        }
        const n = this.shardOf(op.kid);
        let w = byShard.get(n);
        if (!w) byShard.set(n, w = { ops: [], ids: [] });
        w.ops.push(so);
        if (op.id !== void 0) w.ids.push(op.id);
      }
      const shards = clearedAt > 0 ? Array.from({ length: this.options.shards }, (_, i) => i) : Array.from(byShard.keys());
      for (const n of shards) {
        const w = byShard.get(n);
        writes.push({ store, n, cleared: clearedAt, ops: w?.ops ?? [], ids: w?.ids ?? [] });
      }
      afterStore.set(store, idsOf(g.slice(0, lastClear + 1)));
    }
    if (buried.length) {
      for (const b of buried) console.warn(`[runapps sync] a change to ${b.op.db}/${b.op.store} cannot be synced and was set aside:`, b.error);
      await this.log.bury(buried);
      this.pendingCache = null;
    }
    await settle(dropNow);
    if (writes.length === 0) {
      for (const ids of afterStore.values()) await settle(ids);
      return;
    }
    let journal = null;
    if (writes.length > 1) {
      const id = `${Math.floor(this.clock.wall())}-${randomId()}`;
      const j = { v: 1, id, db, t: this.clock.now(), s: {} };
      for (const w of writes) {
        let part = j.s[w.store];
        if (!part) j.s[w.store] = part = { n: [], o: [] };
        if (w.cleared) part.c = w.cleared;
        part.n.push(w.n);
        for (const so of w.ops) part.o.push(so.changed ? [so.kid, so.rec, so.changed] : [so.kid, so.rec]);
      }
      const path = `${this.journalPrefix(db)}${id}.json`;
      check2();
      const r = await this.deps.remote.putJSON(path, j, { ifNoneMatch: true }, this.leaving ? { keepalive: true } : void 0);
      if (r.status !== "ok") throw new Error(`could not write ${path}`);
      this.journalCache.set(path, j);
      journal = { path, j };
    }
    const limit = limiter(PUSH_CONCURRENCY);
    const storeLeft = /* @__PURE__ */ new Map();
    for (const w of writes) storeLeft.set(w.store, (storeLeft.get(w.store) ?? 0) + 1);
    const results = await Promise.allSettled(
      writes.map(
        (w) => limit(async () => {
          const path = this.shardPath(db, w.store, w.n);
          const res = await this.writeShard(path, w.cleared, w.ops, check2);
          const own = new Map(w.ops.map((so) => [so.kid, so.rec]));
          await this.applyWritten(db, w.store, w.n, res, settling, own, check2);
          await settle(w.ids);
          const left = storeLeft.get(w.store) - 1;
          storeLeft.set(w.store, left);
          if (left === 0) await settle(afterStore.get(w.store) ?? []);
        })
      )
    );
    const failed = results.find((r) => r.status === "rejected");
    if (failed) throw failed.reason;
    if (journal) await this.log.setMeta({ ["jv:" + journal.path]: Date.now() });
  }
  async encodeOp(op) {
    const t = op.weak ? ADOPTED_TS : op.ts;
    if (op.kind === "del") return { kid: op.kid, rec: { k: op.key, v: null, t, d: 1 } };
    const v = await encodeValue(op.value, (blob) => this.storeBlob(blob));
    return { kid: op.kid, rec: { k: op.key, v, t }, changed: op.changed };
  }
  /** Merge ops into one shard and write it; retried on a 412. The first
   *  try starts from the cached copy, or from nothing when the last
   *  listing showed no such shard — no read either way. Returns the
   *  shard as it now is, and its ETag (none when there is no file). */
  async writeShard(path, clearedAt, ops, check2) {
    for (let attempt = 0; attempt < 5; attempt++) {
      const cached = attempt === 0 ? this.shardCache.get(path) : void 0;
      const base = cached ? { shard: copyShard(cached.shard), etag: cached.etag } : attempt === 0 && this.knownAbsent(path) ? { shard: emptyShard() } : await this.readShard(path);
      const shard = base.shard;
      const before = JSON.stringify(shard);
      mergeInto(shard, clearedAt, ops);
      if (JSON.stringify(shard) === before) {
        if (base.etag || Object.keys(shard.r).length === 0 && !shard.cleared) return { etag: base.etag, shard };
      }
      const now = this.clock.wall();
      for (const kid of Object.keys(shard.r)) {
        const rec = shard.r[kid];
        if (rec.d && now - rec.t > TOMBSTONE_TTL_MS) delete shard.r[kid];
      }
      check2?.();
      const t0 = Date.now();
      const r = await this.deps.remote.putJSON(path, shard, base.etag ? { ifMatch: base.etag } : { ifNoneMatch: true }, this.leaving ? { keepalive: true } : void 0);
      if (r.status === "ok") {
        if (r.serverTime) this.clock.observe(r.serverTime, t0, Date.now());
        this.cacheShard(path, r.etag, shard);
        this.listedPaths.add(path);
        return { etag: r.etag, shard };
      }
      this.shardCache.delete(path);
      this.listedPaths.add(path);
    }
    throw new Error(`could not write ${path}: too many concurrent writers`);
  }
  /** A shard this device just wrote is the cloud's current version: it
   *  holds what this device pushed, merged with what others wrote (a
   *  field merge, a retried write after a 412, a clear). Apply it here,
   *  as a pull would. */
  async applyWritten(db, store, n, res, settling, own, check2) {
    if (!this.schemas.get(db)?.has(store) || this.storeExcluded(db, store)) return;
    const path = this.shardPath(db, store, n);
    await this.applyDb(
      db,
      {
        views: /* @__PURE__ */ new Map([[store, /* @__PURE__ */ new Map([[n, res.shard]])]]),
        marks: res.etag ? /* @__PURE__ */ new Map([[path, res.etag]]) : /* @__PURE__ */ new Map(),
        settling,
        own: own ? /* @__PURE__ */ new Map([[store, own]]) : void 0
      },
      check2
    );
  }
  cacheShard(path, etag, shard) {
    this.shardCache.delete(path);
    this.shardCache.set(path, { etag, shard });
    while (this.shardCache.size > SHARD_CACHE_MAX) {
      const oldest = this.shardCache.keys().next().value;
      if (oldest === void 0) break;
      this.shardCache.delete(oldest);
    }
  }
  knownAbsent(path) {
    if (this.listedPaths.has(path)) return false;
    for (const p of this.listedPrefixes) if (path.startsWith(p)) return true;
    return false;
  }
  /** Remember what a listing of `prefix` showed (see listedPaths). */
  rememberListing(prefix, listing) {
    for (const p of [...this.listedPaths]) if (p.startsWith(prefix)) this.listedPaths.delete(p);
    for (const e of listing) this.listedPaths.add(e.path);
    this.listedPrefixes.add(prefix);
    for (const p of [...this.shardCache.keys()]) {
      if (p.startsWith(prefix) && !this.listedPaths.has(p)) this.shardCache.delete(p);
    }
  }
  async storeBlob(blob) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
    const ref = `${this.options.prefix}/_blobs/${hex}`;
    await this.deps.remote.putBlob(ref, blob);
    return { ref, type: blob.type, size: blob.size };
  }
  // ── Pull ─────────────────────────────────────────────────────────
  /** Pull every database this device knows, or one. Per-database
   *  failures are collected, so one bad database does not stop the
   *  others. */
  async pullDbs(only, check2, errors) {
    const dbs = only !== null ? [only] : [...this.schemas.keys()];
    if (dbs.length === 0) return;
    const P = this.options.prefix;
    let listing;
    if (only !== null) {
      const shards = await this.deps.remote.list(this.dbPrefix(only));
      this.rememberListing(this.dbPrefix(only), shards);
      listing = [...shards, ...await this.deps.remote.list(this.journalPrefix(only))];
    } else {
      listing = await this.deps.remote.list(P + "/");
      this.rememberListing(P + "/", listing);
    }
    const shardsByDb = /* @__PURE__ */ new Map();
    const journalsByDb = /* @__PURE__ */ new Map();
    for (const e of listing) {
      const s = this.parseShardPath(e.path);
      if (s) {
        let m = shardsByDb.get(s.db);
        if (!m) shardsByDb.set(s.db, m = /* @__PURE__ */ new Map());
        m.set(e.path, { store: s.store, n: s.n, etag: e.etag });
        continue;
      }
      const j = this.parseJournalPath(e.path);
      if (j) {
        let m = journalsByDb.get(j.db);
        if (!m) journalsByDb.set(j.db, m = /* @__PURE__ */ new Map());
        m.set(e.path, e.etag);
      }
    }
    for (const db of dbs) {
      try {
        await this.pullDb(db, shardsByDb.get(db) ?? /* @__PURE__ */ new Map(), journalsByDb.get(db) ?? /* @__PURE__ */ new Map(), check2);
        if (!this.pulled.has(db)) {
          this.pulled.add(db);
          await this.log.setMeta({ ["pulled:" + db]: 1 });
        }
      } catch (e) {
        if (e instanceof UserChangedError) throw e;
        errors.push(e);
      }
    }
  }
  async pullDb(db, shardEntries, journalEntries, check2) {
    const schema = this.schemas.get(db);
    if (!schema) return;
    const lastSeen = await this.log.getMeta("seen:" + db);
    const want = (store) => schema.has(store) && !this.storeExcluded(db, store);
    const views = /* @__PURE__ */ new Map();
    const marks = /* @__PURE__ */ new Map();
    const setView = (store, n, v) => {
      let m = views.get(store);
      if (!m) views.set(store, m = /* @__PURE__ */ new Map());
      m.set(n, v);
    };
    let fetched = false;
    const limit = limiter(PUSH_CONCURRENCY);
    const load = async (store, n, etag) => {
      const path = this.shardPath(db, store, n);
      const cached = this.shardCache.get(path);
      if (cached && cached.etag === etag) {
        setView(store, n, copyShard(cached.shard));
        marks.set(path, etag);
        return;
      }
      fetched = true;
      const t0 = Date.now();
      const r = await this.deps.remote.getJSON(path, etag === "?" ? cached?.etag : void 0);
      if (r.status !== "corrupt" && r.serverTime) this.clock.observe(r.serverTime, t0, Date.now());
      if (r.status === "ok") {
        const shard = toShard(r.value);
        this.cacheShard(path, r.etag, copyShard(shard));
        setView(store, n, shard);
        marks.set(path, r.etag);
      } else if (r.status === "unchanged" && cached) {
        setView(store, n, copyShard(cached.shard));
        marks.set(path, cached.etag);
      } else if (r.status === "corrupt") {
        console.warn("[runapps sync] unreadable shard, its records will be uploaded again:", path);
        if (r.etag) this.cacheShard(path, r.etag, emptyShard());
        setView(store, n, null);
        marks.set(path, "");
      } else {
        this.shardCache.delete(path);
        setView(store, n, this.etags.has(path) ? null : emptyShard());
        marks.set(path, "");
      }
    };
    const legacy = await this.legacyEtags();
    const seeds = /* @__PURE__ */ new Set();
    const reads = [];
    for (const [path, e] of shardEntries) {
      if (!want(e.store) || e.n >= this.options.shards) continue;
      if (this.etags.get(path) === e.etag) continue;
      if (!this.etags.has(path) && legacy.get(path) === e.etag) seeds.add(e.store + "\0" + e.n);
      reads.push(limit(() => load(e.store, e.n, e.etag)));
    }
    await Promise.all(reads);
    for (const path of this.etags.keys()) {
      if (shardEntries.has(path)) continue;
      const p = this.parseShardPath(path);
      if (!p || p.db !== db || !want(p.store) || views.get(p.store)?.has(p.n)) continue;
      setView(p.store, p.n, null);
      marks.set(path, "");
    }
    const jPrefix = this.journalPrefix(db);
    const jv = await this.log.metaWithPrefix("jv:" + jPrefix);
    const loaded = /* @__PURE__ */ new Map();
    let jList = journalEntries;
    for (let round = 0; round < 3; round++) {
      if (fetched) {
        fetched = false;
        jList = new Map((await this.deps.remote.list(jPrefix)).map((e) => [e.path, e.etag]));
      }
      const fresh = [...jList.keys()].filter((p) => !jv.has("jv:" + p) && !loaded.has(p));
      if (fresh.length === 0) break;
      await Promise.all(
        fresh.map(
          (p) => limit(async () => {
            let j = this.journalCache.get(p) ?? null;
            if (!j) {
              const r = await this.deps.remote.getJSON(p);
              if (r.status !== "ok") return;
              j = toJournal(r.value);
              if (!j) return;
              this.journalCache.set(p, j);
            }
            loaded.set(p, j);
          })
        )
      );
      const more = [];
      for (const j of loaded.values()) {
        for (const [store, part] of Object.entries(j.s)) {
          if (!want(store)) continue;
          for (const n of part.n) {
            if (n >= this.options.shards || views.get(store)?.has(n)) continue;
            setView(store, n, emptyShard());
            more.push(limit(() => load(store, n, shardEntries.get(this.shardPath(db, store, n))?.etag ?? "?")));
          }
        }
      }
      await Promise.all(more);
      if (!fetched) break;
    }
    const jvNow = {};
    const toFold = [];
    const stale = [];
    const sorted = [...loaded.entries()].sort((a, b) => a[1].t - b[1].t || (a[1].id < b[1].id ? -1 : 1));
    for (const [p, j] of sorted) {
      let changed = false;
      let complete = true;
      for (const [store, part] of Object.entries(j.s)) {
        if (!want(store)) {
          complete = false;
          continue;
        }
        for (const n of part.n) {
          const view = views.get(store)?.get(n);
          if (view === void 0) {
            complete = false;
            continue;
          }
          if (view === null) {
            changed = true;
            continue;
          }
          if (mergeInto(view, part.c ?? 0, this.journalOps(part.o, n))) {
            changed = true;
            seeds.delete(store + "\0" + n);
          }
        }
      }
      if (!changed && complete) {
        jvNow["jv:" + p] = Date.now();
        if (this.clock.wall() - j.t > this.options.journalKeepMs) stale.push(p);
      } else if (changed && this.clock.wall() - j.t > this.options.journalFoldAfterMs) toFold.push([p, j]);
    }
    if (views.size > 0) {
      check2();
      await this.applyDb(db, { views, marks, seeds, whole: true, lastSeen }, check2);
    }
    if (Object.keys(jvNow).length) await this.log.setMeta(jvNow);
    for (const [p, j] of toFold) await this.foldJournal(db, p, j, check2);
    const removed = {};
    await Promise.all(
      stale.map(
        (p) => limit(async () => {
          check2();
          try {
            await this.deps.remote.remove(p);
          } catch {
            return;
          }
          removed["jv:" + p] = void 0;
          this.journalCache.delete(p);
        })
      )
    );
    if (Object.keys(removed).length) await this.log.setMeta(removed);
    const keepMs = this.options.journalKeepMs;
    const drop = {};
    for (const [k, at] of jv) {
      const p = k.slice(3);
      if (!jList.has(p)) {
        drop[k] = void 0;
        this.journalCache.delete(p);
      } else if (Date.now() - at > keepMs) {
        check2();
        await this.deps.remote.remove(p);
        drop[k] = void 0;
        this.journalCache.delete(p);
      }
    }
    if (Object.keys(drop).length) await this.log.setMeta(drop);
    const wall = this.clock.wall();
    if (lastSeen === void 0 || wall - lastSeen > SEEN_EVERY_MS || lastSeen > wall) await this.log.setMeta({ ["seen:" + db]: wall });
  }
  journalOps(o, n) {
    const out = [];
    for (const op of o) {
      if (!Array.isArray(op) || typeof op[0] !== "string" || !validRec(op[1])) continue;
      if (this.shardOf(op[0]) !== n) continue;
      out.push({ kid: op[0], rec: op[1], changed: Array.isArray(op[2]) ? op[2] : void 0 });
    }
    return out;
  }
  async foldJournal(db, path, j, check2) {
    const limit = limiter(PUSH_CONCURRENCY);
    const tasks = [];
    for (const [store, part] of Object.entries(j.s)) {
      for (const n of part.n) {
        if (n >= this.options.shards) continue;
        tasks.push(
          limit(async () => {
            const res = await this.writeShard(this.shardPath(db, store, n), part.c ?? 0, this.journalOps(part.o, n), check2);
            await this.applyWritten(db, store, n, res, void 0, void 0, check2);
          })
        );
      }
    }
    await Promise.all(tasks);
    await this.log.setMeta({ ["jv:" + path]: Date.now() });
  }
  // ── Records sync has never seen ──────────────────────────────────
  /**
   * Records already in the app's database before sync saw them — written
   * before the SDK loaded, or before the app used sync at all — are in no
   * log, so nothing would ever push them and they would stay on this
   * device. Once per store, every local record the cloud has no entry for
   * goes into the log stamped older than any real write: the ordinary
   * push adds it, and an edit made elsewhere still wins. Records the
   * cloud has are left alone (the pull has applied the cloud's version).
   */
  async adoptScan(check2) {
    const done2 = new Set((await this.log.metaWithPrefix("adopted:")).keys());
    for (const db of this.openedHere) {
      const schema = this.schemas.get(db);
      if (!schema) continue;
      const scan = /* @__PURE__ */ new Set();
      for (const store of schema.keys()) {
        if (!done2.has(`adopted:${db}/${store}`) && !this.storeExcluded(db, store)) scan.add(store);
      }
      if (scan.size === 0) continue;
      const complete = await this.applyDb(db, { views: /* @__PURE__ */ new Map(), marks: /* @__PURE__ */ new Map(), scan }, check2);
      const flags = {};
      for (const store of complete) flags[`adopted:${db}/${store}`] = Date.now();
      if (Object.keys(flags).length) await this.log.setMeta(flags);
    }
  }
  // ── Apply ────────────────────────────────────────────────────────
  /** Pending ops, re-read only when some tab logged something since. */
  async pendingOps() {
    const seq = this.readSeq();
    if (this.pendingCache && this.pendingCache.seq === seq) return this.pendingCache.ops;
    const ops = await this.log.pending();
    this.pendingCache = { seq, ops };
    return ops;
  }
  buildGuard(db, pending, userId) {
    const g = { kid: /* @__PURE__ */ new Map(), store: /* @__PURE__ */ new Map(), db: 0 };
    const add = (store, kid, kind, t) => {
      if (kind === "dbclear" || store === "*") g.db = Math.max(g.db, t);
      else if (kind === "clear" || kid === "*" || kid === "?") g.store.set(store, Math.max(g.store.get(store) ?? 0, t));
      else g.kid.set(store + "\0" + kid, Math.max(g.kid.get(store + "\0" + kid) ?? 0, t));
    };
    for (const op of pending) {
      if (op.db !== db) continue;
      add(op.store, op.kid, op.kind, op.weak ? ADOPTED_TS : op.ts);
    }
    for (const entries of this.readWal().values()) {
      for (const [d, store, kid, ts, , owner] of entries) {
        if (d !== db || owner !== null && owner !== userId) continue;
        add(store, kid, "", ts);
      }
    }
    for (const entries of this.walBatches.values()) {
      for (const [d, store, kid, ts] of entries) if (d === db) add(store, kid, "", ts);
    }
    return g;
  }
  /**
   * Bring the app's database in line with shards as read (or as just
   * written), record by record:
   *  - a record newer than the version held here is written (or, for a
   *    deletion, deleted), unless a local write newer than it is on its
   *    way to the cloud;
   *  - a record held here that its shard no longer has (a clear, a
   *    deletion whose tombstone has expired) is deleted;
   *  - a local record the cloud has never had is logged for upload.
   * A record that cannot be stored (a key that does not fit the store, a
   * unique index) is skipped and retried, never stalling the rest.
   * Returns the scanned stores whose scan was complete.
   */
  async applyDb(db, input, check2) {
    const schema = this.schemas.get(db);
    const scanned = /* @__PURE__ */ new Set();
    if (!schema) return scanned;
    const stores = /* @__PURE__ */ new Set();
    for (const s of input.views.keys()) if (schema.has(s) && !this.storeExcluded(db, s)) stores.add(s);
    for (const s of input.scan ?? []) if (schema.has(s) && !this.storeExcluded(db, s)) stores.add(s);
    if (stores.size === 0) return scanned;
    check2();
    const h = await this.conn(db);
    if (!h) return scanned;
    const present = [...stores].filter((s) => h.objectStoreNames.contains(s));
    if (present.length === 0) return scanned;
    const applied = /* @__PURE__ */ new Map();
    for (const s of present) applied.set(s, await this.log.appliedFor(db, s));
    const dead = await this.log.deadKeys();
    const decoded = /* @__PURE__ */ new Map();
    for (const store of present) {
      const own = input.own?.get(store);
      for (const [n, view] of input.views.get(store) ?? []) {
        if (!view) continue;
        const seed = input.seeds?.has(store + "\0" + n) ?? false;
        for (const [kid, rec] of Object.entries(view.r)) {
          if (!validRec(rec) || this.shardOf(kid) !== n) continue;
          if (rec.t > ADOPTED_TS) this.clock.witness(rec.t);
          if (seed) continue;
          if (rec.d || own?.get(kid) === rec || !newer(rec, applied.get(store).get(kid))) continue;
          try {
            decoded.set(store + "\0" + kid, {
              ok: true,
              value: await decodeValue(rec.v, (ref) => this.deps.remote.getBlob(ref.ref))
            });
          } catch (e) {
            console.warn(`[runapps sync] cannot read ${db}/${store} record, will retry:`, e instanceof Error ? e.message : e);
            decoded.set(store + "\0" + kid, { ok: false });
          }
        }
      }
    }
    this.saveClock();
    const userId = this.deps.userId();
    let out = "retry";
    for (let attempt = 0; out === "retry"; attempt++) {
      const seq0 = this.readSeq();
      const pending = (await this.pendingOps()).filter(
        (op) => op.db === db && (op.owner == null || op.owner === userId) && !(op.id !== void 0 && input.settling?.has(op.id))
      );
      check2();
      out = await this.applyTx(h, db, present, input, applied, decoded, pending, userId, dead, attempt < 5 ? seq0 : void 0);
    }
    const etagSet = /* @__PURE__ */ new Map();
    for (const [path, etag] of input.marks) {
      const p = this.parseShardPath(path);
      if (!p || !present.includes(p.store)) continue;
      if (etag === "") {
        etagSet.set(path, void 0);
        continue;
      }
      if (out.recheck.has(path)) continue;
      const failures = out.failures.get(path) ?? 0;
      const tries = (this.applyFailures.get(path) ?? 0) + 1;
      if (failures === 0 || tries >= MAX_APPLY_ATTEMPTS) {
        if (failures) console.warn(`[runapps sync] ${failures} record(s) of ${path} could not be stored here; giving up on them`);
        this.applyFailures.delete(path);
        etagSet.set(path, etag);
      } else {
        this.applyFailures.set(path, tries);
      }
    }
    if (out.adopted.length) {
      await this.log.append(out.adopted);
      this.pendingCache = null;
      this.adoptedAny = true;
    }
    await this.log.commitApply(db, out.applied, etagSet);
    for (const [path, etag] of etagSet) {
      if (etag === void 0) this.etags.delete(path);
      else this.etags.set(path, etag);
    }
    for (const [store, keys] of out.keys) {
      if (keys.length) this.emitChange({ db, store, keys, cleared: false, source: "remote" });
    }
    for (const s of out.scanned) scanned.add(s);
    return scanned;
  }
  applyTx(h, db, present, input, applied, decoded, pending, userId, dead, seq0) {
    return new Promise((resolve, reject) => {
      let tx;
      try {
        tx = h.transaction(present, "readwrite");
      } catch (e) {
        reject(e);
        return;
      }
      const out = { applied: /* @__PURE__ */ new Map(), keys: /* @__PURE__ */ new Map(), failures: /* @__PURE__ */ new Map(), recheck: /* @__PURE__ */ new Set(), adopted: [], scanned: /* @__PURE__ */ new Set() };
      let retry = false;
      tx.oncomplete = () => resolve(retry ? "retry" : out);
      tx.onabort = () => retry ? resolve("retry") : reject(tx.error ?? new Error("apply aborted"));
      const localKeys = /* @__PURE__ */ new Map();
      let left = present.length;
      for (const store of present) {
        const r = tx.objectStore(store).getAllKeys();
        r.onsuccess = () => {
          const m = /* @__PURE__ */ new Map();
          for (const k of r.result) m.set(keyId(k), k);
          localKeys.set(store, m);
          if (--left === 0) phase2();
        };
      }
      const phase2 = () => {
        if (seq0 !== void 0 && this.readSeq() !== seq0) {
          retry = true;
          tx.abort();
          return;
        }
        const guard = this.buildGuard(db, pending, userId);
        for (const store of present) {
          this.applyStore(tx.objectStore(store), db, store, input, applied.get(store), decoded, localKeys.get(store), guard, userId, dead, out);
        }
      };
    });
  }
  applyStore(st, db, store, input, appliedS, decoded, localKeys, guard, userId, dead, out) {
    const keyPath = st.keyPath;
    const upd = /* @__PURE__ */ new Map();
    out.applied.set(store, upd);
    const keys = [];
    out.keys.set(store, keys);
    const viewMap = input.views.get(store) ?? /* @__PURE__ */ new Map();
    const own = input.own?.get(store);
    const kidTs = (kid) => guard.kid.get(store + "\0" + kid) ?? 0;
    const clearTs = Math.max(guard.store.get(store) ?? 0, guard.db);
    const fail = (n) => {
      const p = this.shardPath(db, store, n);
      out.failures.set(p, (out.failures.get(p) ?? 0) + 1);
    };
    const guarded = (cb, onok, onerr) => {
      try {
        const r = cb();
        r.onsuccess = () => onok(r.result);
        r.onerror = (e) => {
          e.preventDefault();
          e.stopPropagation();
          onerr();
        };
      } catch {
        onerr();
      }
    };
    const removeLocal = (kid, n) => {
      const key = localKeys.get(kid);
      if (key === void 0) {
        if (appliedS.has(kid)) upd.set(kid, void 0);
        return;
      }
      guarded(
        () => st.delete(key),
        () => {
          keys.push(key);
          upd.set(kid, void 0);
        },
        () => fail(n)
      );
    };
    const handled = /* @__PURE__ */ new Set();
    const adopt = (kid, key, ts) => {
      if (dead.has(db + "\0" + store + "\0" + kid)) return;
      guarded(
        () => st.get(key),
        (value) => {
          if (value !== void 0) out.adopted.push({ db, store, kind: "put", kid, key: encodeKey(key), value, ts, owner: userId });
        },
        () => {
        }
      );
    };
    const wall = this.clock.wall();
    const whole = input.whole ?? false;
    const away = input.lastSeen !== void 0 && wall - input.lastSeen > TOMBSTONE_TTL_MS;
    const recheck = (n) => out.recheck.add(this.shardPath(db, store, n));
    const isSeed = (n) => input.seeds?.has(store + "\0" + n) ?? false;
    for (const [n, view] of viewMap) {
      if (view && isSeed(n)) {
        for (const [kid, rec] of Object.entries(view.r)) {
          if (!validRec(rec) || this.shardOf(kid) !== n) continue;
          handled.add(kid);
          if (!rec.d && newer(rec, appliedS.get(kid))) upd.set(kid, { t: rec.t, s: n, h: recHash(rec) });
        }
        continue;
      }
      if (view === null) {
        for (const [kid, a] of appliedS) if (a.s === n) upd.set(kid, void 0);
        continue;
      }
      for (const [kid, rec] of Object.entries(view.r)) {
        if (!validRec(rec) || this.shardOf(kid) !== n) continue;
        handled.add(kid);
        const a = appliedS.get(kid);
        if (!newer(rec, a)) {
          if (a && rec.t < a.t && kidTs(kid) === 0 && clearTs === 0) {
            const key2 = localKeys.get(kid);
            if (!whole) recheck(n);
            else if (key2 !== void 0) adopt(kid, key2, a.t);
          }
          continue;
        }
        if (kidTs(kid) > rec.t || clearTs >= rec.t) continue;
        const entry = { t: rec.t, s: n, h: recHash(rec) };
        if (rec.d) {
          removeLocal(kid, n);
          continue;
        }
        if (own?.get(kid) === rec && localKeys.has(kid)) {
          upd.set(kid, entry);
          continue;
        }
        const d = decoded.get(store + "\0" + kid);
        if (!d || !d.ok) {
          fail(n);
          continue;
        }
        let key;
        try {
          key = decodeKey(rec.k);
        } catch {
          upd.set(kid, entry);
          continue;
        }
        const value = d.value;
        if (keyPath !== null) {
          const inline = extractKey(value, keyPath);
          if (inline === void 0) {
            if (!(typeof keyPath === "string" && keyPath !== "" && injectKey(value, keyPath, key))) {
              console.warn(`[runapps sync] ${db}/${store}: a record without its key was skipped`);
              upd.set(kid, entry);
              continue;
            }
          } else if (keyId(inline) !== kid) {
            console.warn(`[runapps sync] ${db}/${store}: a record whose key does not match was skipped`);
            upd.set(kid, entry);
            continue;
          }
        }
        guarded(
          () => keyPath !== null ? st.put(value) : st.put(value, key),
          () => {
            keys.push(key);
            upd.set(kid, entry);
          },
          () => fail(n)
        );
      }
      for (const [kid, a] of appliedS) {
        if (a.s !== n || handled.has(kid)) continue;
        if (kidTs(kid) > 0) continue;
        if (a.t <= view.cleared) {
          removeLocal(kid, n);
          continue;
        }
        if (!whole) {
          recheck(n);
          continue;
        }
        if (away) {
          removeLocal(kid, n);
          continue;
        }
        upd.set(kid, void 0);
        const key = localKeys.get(kid);
        if (key !== void 0) adopt(kid, key, a.t);
      }
    }
    const scan = input.scan?.has(store) ?? false;
    let scanComplete = true;
    for (const [kid, key] of localKeys) {
      if (handled.has(kid)) continue;
      const n = this.shardOf(kid);
      const view = viewMap.get(n);
      const a = appliedS.get(kid);
      if (a && !(view === null && a.s === n)) continue;
      if (kidTs(kid) > 0 || clearTs > 0) continue;
      if (view && isSeed(n)) continue;
      if (view === void 0) {
        if (!scan) continue;
        const path = this.shardPath(db, store, n);
        if (!this.etags.has(path) && !this.knownAbsent(path)) {
          scanComplete = false;
          continue;
        }
      }
      adopt(kid, key, a ? a.t : view ? Math.max(ADOPTED_TS, view.cleared + 1e-3) : ADOPTED_TS);
    }
    if (scan && scanComplete) out.scanned.add(store);
  }
  emitChange(change) {
    this.moved = true;
    this.deps.events.emit("db:change", change);
    this.post(change);
  }
  // ── The engine's own connections ─────────────────────────────────
  /** A connection to an app database; null when it does not exist (the
   *  engine never creates one). */
  conn(db) {
    let p = this.conns.get(db);
    if (!p) {
      const pr = new Promise((resolve, reject) => {
        const open = this.hook ? this.hook.originalOpen : (n) => indexedDB.open(n);
        const r = open(db);
        let created = false;
        r.onupgradeneeded = () => {
          created = true;
          r.transaction?.abort();
        };
        r.onsuccess = () => {
          const h = r.result;
          this.hook?.markInternal(h);
          h.onversionchange = () => {
            h.close();
            if (this.conns.get(db) === pr) this.conns.delete(db);
          };
          resolve(h);
        };
        r.onerror = (e) => {
          if (created) {
            e.preventDefault();
            resolve(null);
          } else {
            reject(r.error ?? new Error(`cannot open ${db}`));
          }
        };
        r.onblocked = () => reject(new Error(`open of ${db} blocked`));
      });
      p = pr;
      this.conns.set(db, pr);
      pr.then(
        (h) => {
          if (!h && this.conns.get(db) === pr) this.conns.delete(db);
        },
        () => {
          if (this.conns.get(db) === pr) this.conns.delete(db);
        }
      );
    }
    return p;
  }
  /** Run `fn` on one store; false when the database or store does not
   *  exist. */
  async withStore(db, store, mode, fn) {
    const h = await this.conn(db);
    if (!h || !h.objectStoreNames.contains(store)) return false;
    const tx = h.transaction(store, mode);
    fn(tx.objectStore(store));
    await done(tx);
    return true;
  }
};
function copyShard(shard) {
  return JSON.parse(JSON.stringify(shard));
}
function limiter(n) {
  let active = 0;
  const queue = [];
  const next = () => {
    if (active >= n) return;
    const start = queue.shift();
    if (start) start();
  };
  return (task) => new Promise((resolve, reject) => {
    queue.push(() => {
      active++;
      task().then(resolve, reject).finally(() => {
        active--;
        next();
      });
    });
    next();
  });
}

// src/sync/remote.ts
var FilesRemote = class {
  constructor(files) {
    __publicField(this, "files", files);
  }
  async list(prefix) {
    const out = [];
    let cursor;
    do {
      const page = await this.files.list({ prefix, limit: 1e3, ...cursor ? { cursor } : {} });
      for (const f of page.files) if (f.etag) out.push({ path: f.path, etag: f.etag });
      cursor = page.next_cursor;
    } while (cursor);
    return out;
  }
  async getJSON(path, ifNoneMatch) {
    let r;
    try {
      r = await this.files.readJSON(path, ifNoneMatch ? { ifNoneMatch } : void 0);
    } catch (e) {
      if (e instanceof SyntaxError) {
        console.warn("[runapps sync] unreadable file, will be rewritten", path);
        try {
          const st2 = await this.files.stat(path);
          return { status: "corrupt", etag: st2.etag ?? "" };
        } catch {
          return { status: "missing" };
        }
      }
      throw e;
    }
    const st = r.serverTime !== void 0 ? { serverTime: r.serverTime } : {};
    if (r.notModified) return { status: "unchanged", ...st };
    if (r.value === void 0) return { status: "missing", ...st };
    return { status: "ok", value: r.value, etag: r.etag ?? "", ...st };
  }
  async putJSON(path, value, cond, opts) {
    const body = JSON.stringify(value);
    const keepalive = opts?.keepalive && new TextEncoder().encode(body).length < 6e4;
    try {
      const obj = await this.files.put(path, body, {
        contentType: "application/json",
        ...keepalive ? { keepalive: true } : {},
        ...cond.ifMatch ? { ifMatch: cond.ifMatch } : {},
        ...cond.ifNoneMatch ? { ifNoneMatch: true } : {}
      });
      return { status: "ok", etag: obj.etag ?? "", serverTime: obj.last_modified ? Date.parse(obj.last_modified) : void 0 };
    } catch (e) {
      const code = e.statusCode;
      if (code === 412 || code === 409) return { status: "conflict" };
      throw e;
    }
  }
  async remove(path) {
    try {
      await this.files.del(path);
    } catch (e) {
      if (e.statusCode !== 404) throw e;
    }
  }
  async putBlob(path, blob) {
    try {
      await this.files.put(path, blob, { contentType: blob.type || "application/octet-stream", ifNoneMatch: true });
    } catch (e) {
      if (e.statusCode !== 409) throw e;
    }
  }
  getBlob(path) {
    return this.files.get(path);
  }
};

// src/keep-awake.ts
var DEFAULT_GRACE_MS = 6e4;
var DEFAULT_MAX_WAIT_MS = 3e5;
var POLL_HOLD_MS = 3e4;
var FILE_DELAY_MS = 2e3;
var RETRY_AFTER_MS = 5e3;
var MAX_TIMER_MS = 2147e6;
function browserEnv() {
  if (typeof document === "undefined" || typeof navigator === "undefined") return null;
  const wl = navigator.wakeLock;
  const target = typeof window !== "undefined" ? window : document;
  return {
    wakeLock: wl && typeof wl.request === "function" ? wl : void 0,
    visible: () => document.visibilityState === "visible",
    onVisibility: (cb) => document.addEventListener("visibilitychange", cb),
    onInteraction: (cb) => {
      const o = { capture: true, passive: true };
      target.addEventListener("pointerdown", cb, o);
      target.addEventListener("keydown", cb, o);
    },
    now: () => Date.now(),
    setTimeout: (cb, ms) => setTimeout(cb, ms),
    clearTimeout: (t) => clearTimeout(t)
  };
}
var KeepAwake = class {
  constructor(events, options = {}, env = browserEnv()) {
    __publicField(this, "supported");
    __publicField(this, "env");
    __publicField(this, "graceMs");
    __publicField(this, "maxWaitMs");
    __publicField(this, "holds", /* @__PURE__ */ new Map());
    __publicField(this, "fileTimers", /* @__PURE__ */ new Map());
    __publicField(this, "unsubs", []);
    __publicField(this, "graceUntil", 0);
    __publicField(this, "lastInteraction", 0);
    __publicField(this, "sentinel", null);
    __publicField(this, "requesting", false);
    __publicField(this, "refusedAt", -Infinity);
    __publicField(this, "timer", null);
    __publicField(this, "seq", 0);
    __publicField(this, "disposed", false);
    this.env = env;
    this.supported = !!env?.wakeLock;
    this.graceMs = nonNegative(options.graceMs, DEFAULT_GRACE_MS);
    this.maxWaitMs = nonNegative(options.maxWaitMs, DEFAULT_MAX_WAIT_MS);
    if (!this.supported || !env) return;
    env.onVisibility(() => this.evaluate());
    env.onInteraction(() => {
      this.lastInteraction = env.now();
      if (this.holds.size > 0 && !this.sentinel) this.evaluate();
    });
    if (!events || options.auto === false) return;
    this.unsubs.push(
      events.on("request:start", (e) => {
        if (e.capability === "files") {
          this.fileTimers.set(
            e.id,
            env.setTimeout(() => {
              this.fileTimers.delete(e.id);
              this.add(e.id, { maxMs: this.maxWaitMs });
            }, FILE_DELAY_MS)
          );
          return;
        }
        this.add(e.id, e.streaming ? {} : { maxMs: this.maxWaitMs });
      }),
      events.on("request:end", (e) => this.settle(e.id, e.capability !== "files")),
      events.on("request:error", (e) => this.settle(e.id, e.capability !== "files")),
      events.on("job:poll", (e) => {
        const key = "poll:" + e.capability + ":" + e.id;
        const now = env.now();
        const prev = this.holds.get(key);
        this.holds.set(key, { startedAt: prev ? prev.startedAt : now, maxMs: this.maxWaitMs, expiresAt: now + POLL_HOLD_MS });
        this.evaluate();
      })
    );
  }
  get active() {
    return this.sentinel !== null;
  }
  hold(opts = {}) {
    if (!this.supported || this.disposed) return () => {
    };
    const key = "hold:" + ++this.seq;
    this.add(key, typeof opts.maxMs === "number" && opts.maxMs > 0 ? { maxMs: opts.maxMs } : {});
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.settle(key, true);
    };
  }
  /** Stop: release the lock and listen to nothing more. */
  dispose() {
    this.disposed = true;
    for (const u of this.unsubs.splice(0)) u();
    for (const t of this.fileTimers.values()) this.env?.clearTimeout(t);
    this.fileTimers.clear();
    this.holds.clear();
    this.graceUntil = 0;
    this.evaluate();
  }
  add(key, h) {
    if (!this.env || this.disposed) return;
    this.holds.set(key, { startedAt: this.env.now(), ...h });
    this.evaluate();
  }
  settle(key, grace) {
    if (!this.env) return;
    const t = this.fileTimers.get(key);
    if (t !== void 0) {
      this.env.clearTimeout(t);
      this.fileTimers.delete(key);
    }
    if (!this.holds.delete(key)) return;
    if (grace) this.graceUntil = Math.max(this.graceUntil, this.env.now() + this.graceMs);
    this.evaluate();
  }
  /** Until when the screen is wanted on; Infinity while open-ended work runs. */
  wantedUntil(now) {
    let until = this.graceUntil;
    for (const [key, h] of this.holds) {
      if (h.expiresAt !== void 0 && h.expiresAt <= now) {
        this.holds.delete(key);
        continue;
      }
      let u = h.expiresAt ?? Infinity;
      if (h.maxMs !== void 0) u = Math.min(u, Math.max(h.startedAt, this.lastInteraction) + h.maxMs);
      if (u > until) until = u;
    }
    return until;
  }
  evaluate() {
    const env = this.env;
    if (!env) return;
    if (this.timer !== null) {
      env.clearTimeout(this.timer);
      this.timer = null;
    }
    const now = env.now();
    const until = this.disposed ? 0 : this.wantedUntil(now);
    if (until > now && env.visible()) {
      this.acquire(now);
      if (until !== Infinity) {
        this.timer = env.setTimeout(() => {
          this.timer = null;
          this.evaluate();
        }, Math.min(until - now + 5, MAX_TIMER_MS));
      }
      return;
    }
    const s = this.sentinel;
    if (s) {
      this.sentinel = null;
      s.release().catch(() => {
      });
    }
  }
  acquire(now) {
    const wl = this.env?.wakeLock;
    if (!wl || this.sentinel || this.requesting || now - this.refusedAt < RETRY_AFTER_MS) return;
    this.requesting = true;
    let p;
    try {
      p = wl.request("screen");
    } catch {
      this.requesting = false;
      this.refusedAt = now;
      return;
    }
    p.then(
      (s) => {
        this.requesting = false;
        this.sentinel = s;
        s.addEventListener?.("release", () => {
          if (this.sentinel === s) this.sentinel = null;
        });
        this.evaluate();
      },
      () => {
        this.requesting = false;
        this.refusedAt = this.env ? this.env.now() : now;
      }
    );
  }
};
function nonNegative(v, fallback) {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : fallback;
}

// src/report-ui.ts
var ROOT_ID = "__runapps_report__";
var SHOT_MAX = 1600;
var FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',system-ui,'PingFang SC','Microsoft YaHei',sans-serif";
var SHEET = `
#${ROOT_ID}, #${ROOT_ID} * { box-sizing: border-box; }
#${ROOT_ID} textarea::placeholder { color: rgba(255,255,255,0.38); }
#${ROOT_ID} textarea:focus { outline: none; border-color: rgba(255,255,255,0.45); }
#${ROOT_ID} button { font: inherit; cursor: pointer; }
#${ROOT_ID} button:disabled { opacity: 0.5; cursor: default; }
#${ROOT_ID} button:focus-visible, #${ROOT_ID} summary:focus-visible { outline: 2px solid #a78bfa; outline-offset: 2px; }
#${ROOT_ID} [data-ghost]:not(:disabled):hover { background: rgba(255,255,255,0.1); }
#${ROOT_ID} [data-primary]:not(:disabled):hover { background: #e5e7eb; }
#${ROOT_ID} [data-x]:hover { color: #fff; }
#${ROOT_ID} summary { cursor: pointer; list-style: none; }
#${ROOT_ID} summary::-webkit-details-marker { display: none; }
#${ROOT_ID} summary::before { content: "\u25B8"; display: inline-block; width: 12px; color: rgba(255,255,255,0.5); }
#${ROOT_ID} details[open] > summary::before { content: "\u25BE"; }
@media (prefers-reduced-motion: no-preference) {
  #${ROOT_ID} [data-panel] { animation: __runapps_report_in__ 140ms ease-out; }
}
@keyframes __runapps_report_in__ { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
`;
function el(tag, css, text2) {
  const node = document.createElement(tag);
  if (css) node.style.cssText = css.join(";");
  if (text2 !== void 0) node.textContent = text2;
  return node;
}
function browserLabel(ua) {
  const named = [
    ["Edge", /Edg\/(\d+)/],
    ["Opera", /OPR\/(\d+)/],
    ["Firefox", /Firefox\/(\d+)/],
    ["Chrome", /Chrome\/(\d+)/],
    ["Safari", /Version\/(\d+).*Safari/]
  ];
  let browser = "";
  for (const [name, re] of named) {
    const m = re.exec(ua);
    if (m) {
      browser = `${name} ${m[1]}`;
      break;
    }
  }
  const os = /iPhone|iPad|iPod/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "";
  return [browser, os].filter(Boolean).join(" \xB7 ") || ua.slice(0, 60);
}
function fitSize(width, height, max = SHOT_MAX) {
  const longer = Math.max(width, height);
  if (!(longer > 0)) return { width: 0, height: 0 };
  const scale = Math.min(1, max / longer);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}
function toJpeg(source, width, height) {
  const size = fitSize(width, height);
  if (!size.width) return Promise.resolve(null);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.resolve(null);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, size.width, size.height);
  ctx.drawImage(source, 0, 0, size.width, size.height);
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/jpeg", 0.85));
}
async function pictureOf(file) {
  try {
    if (typeof createImageBitmap === "function") {
      const bmp = await createImageBitmap(file);
      try {
        return await toJpeg(bmp, bmp.width, bmp.height);
      } finally {
        bmp.close?.();
      }
    }
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      await new Promise((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("not a picture"));
        img.src = url;
      });
      return await toJpeg(img, img.naturalWidth, img.naturalHeight);
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    return null;
  }
}
function canCapture() {
  return typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getDisplayMedia === "function";
}
async function captureTab() {
  let stream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: { displaySurface: "browser" },
      audio: false,
      // Chrome: offer this tab first, and no other screen or tab.
      preferCurrentTab: true,
      selfBrowserSurface: "include",
      surfaceSwitching: "exclude",
      monitorTypeSurfaces: "exclude"
    });
  } catch {
    return null;
  }
  try {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    await video.play();
    await new Promise((r) => setTimeout(r, 350));
    return await toJpeg(video, video.videoWidth, video.videoHeight);
  } catch {
    return null;
  } finally {
    for (const track2 of stream.getTracks()) track2.stop();
  }
}
function reasonOf(err) {
  if (err instanceof APIError) {
    if (err.statusCode === 429) return ui("tooMany");
    if (err.statusCode === 401) return ui("signInFirst");
    return ui("sendFailed", { error: err.message.replace(/^runapps: \d+ [^:]*: /, "") });
  }
  return ui("sendFailed", { error: err instanceof Error ? err.message : String(err) });
}
function openReportDialog(service, opts = {}) {
  if (typeof document === "undefined") return () => {
  };
  const existing = document.getElementById(ROOT_ID);
  if (existing) {
    existing.querySelector("textarea")?.focus();
    return () => existing.remove();
  }
  service.recorder.markHandled();
  const root = el("div", [
    "position:fixed;inset:0",
    "z-index:2147483647",
    "display:flex;align-items:center;justify-content:center",
    "padding:12px",
    "background:rgba(0,0,0,0.5)",
    `font:400 13px/1.5 ${FONT}`,
    "color:#fff",
    "text-align:left",
    "-webkit-font-smoothing:antialiased"
  ]);
  root.id = ROOT_ID;
  const sheet = el("style", null, SHEET);
  root.appendChild(sheet);
  const panel = el("div", [
    "width:440px;max-width:100%",
    "max-height:100%",
    "display:flex;flex-direction:column;gap:12px",
    "overflow-y:auto",
    "padding:16px",
    "border-radius:12px",
    "background:rgb(22,22,28)",
    "border:1px solid rgba(255,255,255,0.12)",
    "box-shadow:0 20px 60px rgba(0,0,0,0.5)"
  ]);
  panel.setAttribute("data-panel", "");
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-modal", "true");
  panel.setAttribute("aria-labelledby", `${ROOT_ID}title`);
  root.appendChild(panel);
  const head = el("div", ["display:flex;align-items:flex-start;justify-content:space-between;gap:12px"]);
  const headText = el("div", ["min-width:0"]);
  const title = el("h2", ["margin:0", "font:600 15px/1.3 inherit", "font-family:inherit", "color:#fff"], ui("reportTitle"));
  title.id = `${ROOT_ID}title`;
  headText.appendChild(title);
  headText.appendChild(el("p", ["margin:2px 0 0", "font-size:12px", "color:rgba(255,255,255,0.6)"], ui("reportIntro")));
  const x = el("button", ["flex-shrink:0", "width:24px;height:24px", "margin:-2px -4px 0 0;padding:0", "background:none;border:0;border-radius:6px", "font-size:18px;line-height:1", "color:rgba(255,255,255,0.55)"], "\xD7");
  x.type = "button";
  x.setAttribute("data-x", "");
  x.setAttribute("aria-label", ui("close"));
  head.appendChild(headText);
  head.appendChild(x);
  panel.appendChild(head);
  const message = el("textarea", [
    "display:block;width:100%",
    "min-height:104px;max-height:40vh",
    "margin:0;padding:8px 10px",
    "resize:vertical",
    "border-radius:8px",
    "border:1px solid rgba(255,255,255,0.18)",
    "background:rgba(255,255,255,0.06)",
    "color:#fff",
    `font:400 13px/1.5 ${FONT}`
  ]);
  message.placeholder = ui("reportPlaceholder");
  message.setAttribute("aria-label", ui("reportMessageLabel"));
  message.maxLength = 4e3;
  message.value = opts.message ?? "";
  panel.appendChild(message);
  let shot = null;
  let shotUrl = "";
  const ghost = ["padding:5px 10px", "border-radius:7px", "border:1px solid rgba(255,255,255,0.18)", "background:transparent", "color:#fff", "font-size:12px"];
  const shotRow = el("div", ["display:flex;flex-wrap:wrap;align-items:center;gap:8px"]);
  const captureBtn = el("button", ghost, ui("capture"));
  captureBtn.type = "button";
  captureBtn.setAttribute("data-ghost", "");
  const chooseBtn = el("button", ghost, ui("choose"));
  chooseBtn.type = "button";
  chooseBtn.setAttribute("data-ghost", "");
  const pasteHint = el("span", ["font-size:12px", "color:rgba(255,255,255,0.45)"], ui("pasteHint"));
  if (canCapture()) shotRow.appendChild(captureBtn);
  shotRow.appendChild(chooseBtn);
  shotRow.appendChild(pasteHint);
  panel.appendChild(shotRow);
  const preview = el("div", ["display:none", "position:relative", "border-radius:8px", "border:1px solid rgba(255,255,255,0.18)", "background:rgba(0,0,0,0.35)", "overflow:hidden"]);
  const previewImg = el("img", ["display:block", "width:100%", "max-height:200px", "object-fit:contain"]);
  previewImg.alt = ui("screenshot");
  const removeBtn = el("button", ["position:absolute;top:6px;right:6px", "width:24px;height:24px;padding:0", "border-radius:50%", "border:1px solid rgba(255,255,255,0.25)", "background:rgba(15,15,20,0.85)", "color:#fff", "font-size:15px;line-height:1"], "\xD7");
  removeBtn.type = "button";
  removeBtn.setAttribute("aria-label", ui("removeScreenshot"));
  preview.appendChild(previewImg);
  preview.appendChild(removeBtn);
  panel.appendChild(preview);
  const picker = el("input", ["display:none"]);
  picker.type = "file";
  picker.accept = "image/*";
  picker.tabIndex = -1;
  panel.appendChild(picker);
  const snap = service.recorder.snapshot();
  const also = el("details", ["font-size:12px", "color:rgba(255,255,255,0.75)"]);
  const summary = el("summary", ["color:rgba(255,255,255,0.75)"]);
  summary.appendChild(document.createTextNode(ui("alsoSent")));
  summary.appendChild(el("span", ["margin-left:6px", "color:rgba(255,255,255,0.45)"], ui("alsoSentHint")));
  also.appendChild(summary);
  const facts = el("div", ["margin-top:8px", "padding:8px 10px", "border-radius:8px", "background:rgba(255,255,255,0.05)", "display:flex;flex-direction:column;gap:6px", "max-height:180px;overflow-y:auto", "overflow-wrap:anywhere"]);
  const fact = (name, value) => {
    const row2 = el("div", ["display:flex;gap:10px"]);
    row2.appendChild(el("span", ["flex:0 0 96px", "color:rgba(255,255,255,0.5)"], name));
    if (typeof value === "string") row2.appendChild(el("span", ["min-width:0", "color:rgba(255,255,255,0.9)"], value));
    else row2.appendChild(value);
    facts.appendChild(row2);
  };
  const lines = (items, color) => {
    const box = el("div", ["min-width:0", "display:flex;flex-direction:column;gap:2px"]);
    items.forEach((text2, i) => box.appendChild(el("span", [`color:${color(i)}`], text2)));
    return box;
  };
  fact(ui("sentVersion"), service.appVersion || "\u2014");
  fact(ui("sentPage"), service.page() || "/");
  fact(ui("sentBrowser"), browserLabel(typeof navigator !== "undefined" ? navigator.userAgent : ""));
  fact(
    ui("sentErrors"),
    snap.errors.length === 0 ? ui("none") : lines(
      snap.errors.map((e) => e.count && e.count > 1 ? `${e.message} \xD7${e.count}` : e.message),
      () => "#fca5a5"
    )
  );
  fact(
    ui("sentCalls"),
    snap.calls.length === 0 ? ui("none") : lines(
      snap.calls.map((c) => `${c.ok ? "\u2713" : "\u2717"} ${c.model || c.capability} \xB7 ${c.ok ? ui("ok") : `${ui("failed")}${c.status ? ` ${c.status}` : ""}`}`),
      (i) => snap.calls[i].ok ? "rgba(255,255,255,0.9)" : "#fca5a5"
    )
  );
  also.appendChild(facts);
  panel.appendChild(also);
  const status = el("p", ["margin:0", "min-height:18px", "font-size:12px", "color:#fca5a5"]);
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  panel.appendChild(status);
  const foot = el("div", ["display:flex;justify-content:flex-end;gap:8px"]);
  const cancelBtn = el("button", [...ghost, "padding:7px 14px", "font-size:13px"], ui("cancel"));
  cancelBtn.type = "button";
  cancelBtn.setAttribute("data-ghost", "");
  const sendBtn = el("button", ["padding:7px 16px", "border-radius:7px", "border:1px solid #fff", "background:#fff", "color:#111", "font-size:13px;font-weight:600"], ui("send"));
  sendBtn.type = "button";
  sendBtn.setAttribute("data-primary", "");
  foot.appendChild(cancelBtn);
  foot.appendChild(sendBtn);
  panel.appendChild(foot);
  let busy = false;
  let closed = false;
  const lastFocus = document.activeElement;
  const say = (text2, good = false) => {
    status.textContent = text2;
    status.style.color = good ? "#86efac" : "#fca5a5";
  };
  const setShot = (blob) => {
    if (shotUrl) URL.revokeObjectURL(shotUrl);
    shot = blob;
    shotUrl = blob ? URL.createObjectURL(blob) : "";
    previewImg.src = shotUrl;
    preview.style.display = blob ? "block" : "none";
    shotRow.style.display = blob ? "none" : "flex";
  };
  const close = () => {
    if (closed) return;
    closed = true;
    if (shotUrl) URL.revokeObjectURL(shotUrl);
    document.removeEventListener("keydown", onKey, true);
    root.remove();
    try {
      lastFocus?.focus?.();
    } catch {
    }
  };
  const takeFile = async (file) => {
    if (!file) return;
    const picture = await pictureOf(file);
    if (closed) return;
    if (!picture) {
      say(ui("notAPicture"));
      return;
    }
    say("");
    setShot(picture);
  };
  captureBtn.addEventListener("click", async () => {
    if (busy) return;
    busy = true;
    captureBtn.textContent = ui("capturing");
    root.style.visibility = "hidden";
    const picture = await captureTab();
    root.style.visibility = "";
    captureBtn.textContent = ui("capture");
    busy = false;
    if (closed) return;
    if (picture) {
      say("");
      setShot(picture);
    } else {
      say(ui("captureFailed"));
    }
    message.focus();
  });
  chooseBtn.addEventListener("click", () => picker.click());
  picker.addEventListener("change", () => {
    void takeFile(picker.files?.[0]);
    picker.value = "";
  });
  removeBtn.addEventListener("click", () => {
    setShot(null);
    message.focus();
  });
  root.addEventListener("paste", (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.kind === "file" && item.type.startsWith("image/")) {
        e.preventDefault();
        void takeFile(item.getAsFile());
        return;
      }
    }
  });
  const send = async () => {
    if (busy) return;
    if (opts.signedIn === false) {
      say(ui("signInFirst"));
      return;
    }
    if (!message.value.trim()) {
      say(ui("needMessage"));
      message.focus();
      return;
    }
    busy = true;
    sendBtn.disabled = cancelBtn.disabled = message.disabled = captureBtn.disabled = chooseBtn.disabled = removeBtn.disabled = true;
    sendBtn.textContent = ui("sending");
    say("");
    try {
      await service.send({ message: message.value, ...shot && { screenshot: shot } });
      say(ui("sent"), true);
      sendBtn.textContent = ui("send");
      setTimeout(close, 1400);
    } catch (err) {
      busy = false;
      sendBtn.disabled = cancelBtn.disabled = message.disabled = captureBtn.disabled = chooseBtn.disabled = removeBtn.disabled = false;
      sendBtn.textContent = ui("send");
      say(reasonOf(err));
    }
  };
  sendBtn.addEventListener("click", () => void send());
  cancelBtn.addEventListener("click", close);
  x.addEventListener("click", () => {
    if (!busy) close();
  });
  root.addEventListener("mousedown", (e) => {
    if (e.target === root && !busy && !message.value.trim() && !shot) close();
  });
  function onKey(e) {
    if (root.style.visibility === "hidden") return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      if (!busy) close();
    } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      e.stopPropagation();
      void send();
    } else if (e.key === "Tab") {
      const stops = Array.from(panel.querySelectorAll("button, textarea, summary")).filter((n) => !n.disabled && n.offsetParent !== null);
      if (stops.length === 0) return;
      const first = stops[0];
      const last = stops[stops.length - 1];
      const at = document.activeElement;
      if (!panel.contains(at)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && at === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && at === last) {
        e.preventDefault();
        first.focus();
      }
    }
  }
  document.addEventListener("keydown", onKey, true);
  for (const type of ["keydown", "keyup", "keypress", "wheel", "pointerdown", "pointerup", "mousedown", "mouseup", "click", "dblclick", "contextmenu", "touchstart", "touchend"]) {
    root.addEventListener(type, (e) => e.stopPropagation());
  }
  if (opts.signedIn === false) say(ui("signInFirst"));
  document.body.appendChild(root);
  message.focus();
  return close;
}

// src/client.ts
var DEFAULT_BASE_URL = "https://www.runapps.ai";
var RunApps = class {
  constructor(options = {}) {
    __publicField(this, "chat");
    __publicField(this, "models");
    __publicField(this, "image");
    __publicField(this, "audio");
    __publicField(this, "video");
    __publicField(this, "files");
    __publicField(this, "embeddings");
    /** Realtime voice sessions over WebSocket — see `RealtimeService.connect`. */
    __publicField(this, "realtime");
    /** Seedance asset verification (a gated feature) — see `AssetsService`. */
    __publicField(this, "assets");
    /** App handoff: send files to another app and receive what other apps
     *  send this one — see `AppsService`. */
    __publicField(this, "apps");
    /** This app's public folder, and other apps': files the creator publishes
     *  outside the bundle, readable with no token. */
    __publicField(this, "shared");
    /** Server functions: the app's code under `.private/server/`, run by the
     *  platform — `call(name, data)`, `fetch(routePath)`, `running()`, `cancel(id)`;
     *  durable runs: `create(name, opts)`, `get(id)`, `list()`. */
    __publicField(this, "server");
    /** The platform's tools (web search, reading pages): `list`, `call`, and `chat.create({ platformTools })`. */
    __publicField(this, "tools");
    /** Search and read the web from code. */
    __publicField(this, "web");
    __publicField(this, "transport");
    /** The `project` option, when given (read by @runappsai/agent to scope workspaces). */
    __publicField(this, "projectName");
    /**
     * Browser auth helper, populated only when `authProvider: "runapps"`.
     * Use `client.signIn()` and `client.user` for the common cases; the
     * full instance is exposed for advanced flows (manual `onTokenChange`
     * subscription, etc.).
     */
    __publicField(this, "auth", null);
    /**
     * RunApps Sync (see `ClientOptions.sync`), or null when it
     * is off. `status()` gives the state the badge shows; `ready()`
     * resolves once the first sync has run; `now()` pushes
     * and pulls immediately; `client.events.on("db:change", …)` tells the
     * app which store received remote changes so it can re-read.
     */
    __publicField(this, "sync", null);
    /**
     * Runtime event bus for SDK-call telemetry. Every LLM-ish service
     * (chat / embeddings / image / audio / video) fires
     * `request:start`, `request:streamDelta`, `request:end`, and
     * `request:error` events here so UI overlays — like the bottom-right
     * identity badge's activity ring — can render real-time state
     * without business code threading anything through.
     *
     * Zero-cost when nobody subscribes (emit is a few property reads).
     * Subscribe via `client.events.on("request:start", handler)` — the
     * returned closure is the unsubscribe.
     */
    __publicField(this, "events", new SDKEvents());
    /**
     * The screen wake lock the SDK holds while the app works (see
     * `ClientOptions.keepAwake`). `hold()` keeps the screen on for work of
     * the app's own — an export, a long computation — until the function
     * it returns is called; `supported` and `active` say whether the
     * browser can and whether the screen is being kept on now. Where the
     * browser cannot, or with `keepAwake: false`, `hold()` does nothing.
     */
    __publicField(this, "keepAwake");
    /**
     * "Report a problem": the user tells the app's creator what went
     * wrong. `open()` shows the SDK's own window (also a row of the
     * badge's popover): a sentence, an optional screenshot the user
     * attaches and sees first, and what the page remembered — its last
     * uncaught errors and platform calls. `send()` is the same for a form
     * of the app's own. Nothing is ever sent by itself.
     */
    __publicField(this, "report");
    const provider = options.authProvider ?? (!options.apiKey && !options.apiKeyResolver && typeof window !== "undefined" ? "runapps" : "static");
    let apiKeyResolver = options.apiKeyResolver;
    let baseURL = options.baseURL;
    let onUnauthorized;
    let peekToken;
    const recorder = new ProblemRecorder();
    recorder.attach(this.events);
    if (typeof window !== "undefined" && typeof window.addEventListener === "function") recorder.watch(window);
    if (provider === "runapps" || provider === "runjobs") {
      baseURL = baseURL ?? "https://www.runapps.ai";
      const showBadge = options.showIdentityBadge !== void 0 ? options.showIdentityBadge : options.hideIdentityBadge !== void 0 ? !options.hideIdentityBadge : true;
      const auth = new BrowserAuth({
        origin: baseURL,
        hideBadge: !showBadge,
        // Pipe the shared event bus into BrowserAuth so the badge can
        // render its real-time activity ring / LED / popover. Safe to
        // pass even when the caller never subscribes — emit is a few
        // property reads when nobody's listening.
        events: this.events,
        // The service is made further down (it needs the transport,
        // which needs this auth): the badge only calls it on a click.
        report: { recorder, open: () => this.report.open() },
        ...options.badgePosition !== void 0 && { badgePosition: options.badgePosition },
        ...options.project !== void 0 && { project: options.project },
        ...options.signInMode !== void 0 && { signInMode: options.signInMode }
      });
      this.auth = auth;
      apiKeyResolver = auth.getToken;
      onUnauthorized = () => auth.invalidate();
      peekToken = auth.peekToken;
    }
    if (!options.apiKey && !apiKeyResolver) {
      throw new Error(
        "runapps: pass `apiKey` (or `apiKeyResolver`); outside a browser there is no sign-in to fall back to"
      );
    }
    const transport = new Transport({
      baseURL: baseURL ?? DEFAULT_BASE_URL,
      ...options.apiKey !== void 0 && { apiKey: options.apiKey },
      ...apiKeyResolver !== void 0 && { apiKeyResolver },
      ...onUnauthorized !== void 0 && { onUnauthorized },
      ...peekToken !== void 0 && { peekToken },
      ...options.fetch ? { fetchImpl: options.fetch } : {}
    });
    this.tools = new ToolsService(transport, this.events);
    this.web = new WebService(this.tools);
    this.chat = new ChatService(transport, this.events, this.tools);
    this.models = new ModelsService(transport, options.project);
    this.image = new ImageService(transport, this.events);
    this.audio = new AudioService(transport, this.events);
    this.video = new VideoService(transport, this.events);
    this.projectName = options.project;
    this.files = new FilesService(transport, options.project, this.events, options.filesBase);
    this.embeddings = new EmbeddingsService(transport, this.events);
    this.realtime = new RealtimeService(transport, this.events);
    this.assets = new AssetsService(transport);
    this.apps = new AppsService(
      transport,
      this.files,
      options.project,
      () => !!options.apiKey || !!options.apiKeyResolver || !!this.auth?.user
    );
    this.shared = new SharedService(transport, this.files, options.project);
    this.server = new ServerService(transport, options.project);
    this.transport = transport;
    this.report = new ReportService(transport, recorder, {
      ...options.appVersion !== void 0 && { appVersion: options.appVersion },
      ...typeof document !== "undefined" && {
        openDialog: (service, prefill) => {
          openReportDialog(service, {
            ...prefill?.message !== void 0 && { message: prefill.message },
            // A key-based client has no sign-in of its own to wait for.
            signedIn: this.auth ? this.auth.user !== null : true
          });
        }
      }
    });
    this.keepAwake = options.keepAwake === false ? { supported: false, active: false, hold: () => () => {
    } } : new KeepAwake(this.events, typeof options.keepAwake === "object" ? options.keepAwake : {});
    const wantSync = options.sync ?? this.auth !== null;
    if (wantSync && typeof indexedDB !== "undefined" && this.auth) {
      const auth = this.auth;
      const engine = new SyncEngine(
        {
          // Its own file service, without the event bus: sync traffic
          // must not spin the badge every minute.
          remote: new FilesRemote(new FilesService(transport, options.project, void 0, options.filesBase)),
          events: this.events,
          userId: () => auth.ownerId(),
          onAuthChange: (cb) => auth.onIdentityChange(cb)
        },
        typeof wantSync === "object" ? wantSync : {}
      );
      this.sync = engine;
    }
  }
  /** Force a redirect to the runapps.ai grant page.  No-op in static
   *  auth mode or in Node. */
  signIn() {
    return this.auth?.signIn();
  }
  /**
   * Clear the cached token + identity from memory and localStorage.
   * The next API call will trigger sign-in again (redirect to grant
   * page).  Wire this to a "Sign out" button in your settings UI.
   *
   * No-op in static auth mode or in Node.
   */
  signOut() {
    this.auth?.signOut();
  }
  /**
   * The caller as the platform sees them, with the gated features the
   * platform enabled for them (e.g. "seedance_asset_verify"), so an app
   * shows a gated control only to those who have it.
   */
  me(init) {
    return this.transport.getJSON("/v1/me", init);
  }
  /** Currently-authenticated user (runapps auth mode), or null. */
  get user() {
    return this.auth?.user ?? null;
  }
};

// src/input_schema.ts
var GENERATED = "generated from x-modes";
var inputSchemaOf = (model) => {
  const js = model?.input_schema;
  return js && typeof js === "object" ? js : null;
};
var isEmpty = (v) => v === void 0 || v === null || v === "" || Array.isArray(v) && v.length === 0 || typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === 0;
function checkInput(js, body, files) {
  if (!js || typeof js !== "object") return [];
  const b = {};
  for (const [k, v] of Object.entries(body ?? {})) if (!isEmpty(v)) b[k] = v;
  const out = [];
  const props = js.properties ?? {};
  for (const r of js.required ?? []) {
    if (!(r in b)) out.push({ field: r, rule: "required", reason: "is required" });
  }
  for (const k of Object.keys(b).sort()) {
    if (k in props) out.push(...check(props[k], b[k], k));
  }
  for (const r of rootRules(js)) {
    if (check(r, b, "").length === 0) continue;
    const kw = ruleKeyword(r);
    const shape = ruleShape(r, js);
    const given = (fs) => fs.filter((f) => f in b);
    const p = { field: ruleField(r), rule: kw, reason: shape.description || `breaks a rule of this model (${kw})`, kind: shape.kind, fields: shape.fields };
    if (shape.kind === "not_together") p.fields = given(shape.fields);
    if (shape.when !== void 0) p.when = shape.when;
    if (shape.modes) {
      p.modes = shape.modes.map((m) => ({ ...m, fields: given(m.fields) })).filter((m) => m.fields.length > 0);
      p.fields = p.modes.flatMap((m) => m.fields);
    }
    out.push(p);
  }
  for (const t of js["x-items-total"] ?? []) {
    const fields = t.properties ?? [];
    let n = 0;
    for (const f of fields) {
      const v = b[f];
      if (Array.isArray(v)) n += v.length;
      else if (v !== void 0) n++;
    }
    const list = fields.join(", ");
    const at = fields[0] ?? "";
    if (typeof t.max === "number" && n > t.max)
      out.push({ field: at, rule: "x-items-total", reason: `at most ${t.max} items in total across ${list} (got ${n})`, kind: "total_max", fields, max: t.max, count: n });
    if (typeof t.min === "number" && n < t.min)
      out.push({ field: at, rule: "x-items-total", reason: `at least ${t.min} items in total across ${list} (got ${n})`, kind: "total_min", fields, min: t.min, count: n });
  }
  for (const pb of js["x-pixel-bounds"] ?? []) {
    const v = b[pb.property];
    const m = typeof v === "string" ? /^\s*(\d+(?:\.\d+)?)\s*[x*×]\s*(\d+(?:\.\d+)?)\s*$/i.exec(v) : null;
    if (!m) continue;
    const px = Number(m[1]) * Number(m[2]);
    if (typeof pb.max === "number" && px > pb.max)
      out.push({ field: pb.property, rule: "x-pixel-bounds", reason: `must be at most ${pb.max} pixels (width \xD7 height)` });
    if (typeof pb.min === "number" && px < pb.min)
      out.push({ field: pb.property, rule: "x-pixel-bounds", reason: `must be at least ${pb.min} pixels (width \xD7 height)` });
  }
  if (files) out.push(...checkLimits(props, b, files));
  return out;
}
function checkLimits(props, b, files) {
  const out = [];
  for (const [k, p] of Object.entries(props)) {
    const lim = p && p["x-limits"];
    if (!lim || !(k in b)) continue;
    const add = (reason) => out.push({ field: k, rule: "x-limits", reason });
    let total = 0;
    for (const url of [b[k]].flat()) {
      const f = typeof url === "string" ? files[url] : void 0;
      if (!f) continue;
      if (typeof f.seconds === "number") {
        total += f.seconds;
        if (typeof lim.min_seconds === "number" && f.seconds < lim.min_seconds)
          add(`each file must be at least ${lim.min_seconds} s long (got ${f.seconds} s)`);
        if (typeof lim.max_seconds === "number" && f.seconds > lim.max_seconds)
          add(`each file must be at most ${lim.max_seconds} s long (got ${f.seconds} s)`);
      }
      if (typeof f.bytes === "number" && typeof lim.max_bytes === "number" && f.bytes > lim.max_bytes)
        add(`each file must be at most ${lim.max_bytes} bytes (got ${f.bytes})`);
    }
    if (typeof lim.total_max_seconds === "number" && total > lim.total_max_seconds)
      add(`at most ${lim.total_max_seconds} s in total (got ${total} s)`);
  }
  return out;
}
function rootRules(js) {
  const rules = [...Array.isArray(js.allOf) ? js.allOf : []];
  for (const kw of ["anyOf", "oneOf", "not", "if", "dependentRequired", "dependentSchemas"]) {
    if (kw in js) rules.push(kw === "if" ? { if: js.if, then: js.then, else: js.else } : { [kw]: js[kw] });
  }
  return rules.filter((r) => !!r && typeof r === "object");
}
function describeRules(model) {
  const js = schemaOf(model);
  if (!js) return [];
  const out = rootRules(js).map((r) => ruleShape(r, js));
  for (const t of js["x-items-total"] ?? []) {
    const fields = t.properties ?? [];
    const list = fields.join(", ");
    if (typeof t.min === "number") out.push({ kind: "total_min", fields, min: t.min, description: `at least ${t.min} items in total across ${list}` });
    if (typeof t.max === "number") out.push({ kind: "total_max", fields, max: t.max, description: `at most ${t.max} items in total across ${list}` });
  }
  return out;
}
var requiredOnly = (n) => n && typeof n === "object" && Object.keys(n).length === 1 && Array.isArray(n.required) ? n.required : null;
var oneEach = (list) => {
  if (!Array.isArray(list) || list.length === 0) return null;
  const out = list.map((n) => requiredOnly(n)).map((r) => r?.length === 1 ? r[0] : null);
  return out.every((f) => typeof f === "string") ? out : null;
};
function namedFields(node, out = /* @__PURE__ */ new Set()) {
  if (Array.isArray(node)) for (const n of node) namedFields(n, out);
  else if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node)) {
      if (k === "required" && Array.isArray(v)) v.forEach((f) => out.add(String(f)));
      else if (k === "properties" || k === "dependentRequired" || k === "dependentSchemas") {
        for (const [f, sub] of Object.entries(v ?? {})) {
          out.add(f);
          namedFields(k === "dependentRequired" ? { required: sub } : sub, out);
        }
      } else if (v && typeof v === "object") namedFields(v, out);
    }
  }
  return out;
}
function ruleShape(r, js) {
  const description = typeof r.description === "string" ? r.description : "";
  const keys = Object.keys(r).filter((k) => k !== "description" && k !== "$comment");
  const only = (k) => keys.length === 1 && keys[0] === k;
  if (r.$comment === GENERATED) {
    const modes = (js["x-modes"]?.options ?? []).map((o) => ({ name: o.name, ...o.title && { title: o.title }, fields: o.properties ?? [] }));
    return { kind: "one_mode", fields: modes.flatMap((m) => m.fields), modes, description };
  }
  if (only("anyOf")) {
    const fields = oneEach(r.anyOf);
    if (fields) return { kind: "any_of", fields, description };
  }
  if (only("dependentRequired") && r.dependentRequired && Object.keys(r.dependentRequired).length === 1) {
    const [when, need] = Object.entries(r.dependentRequired)[0];
    if (Array.isArray(need)) return { kind: "requires_all", when, fields: need, description };
  }
  if (only("dependentSchemas") && r.dependentSchemas && Object.keys(r.dependentSchemas).length === 1) {
    const [when, sub] = Object.entries(r.dependentSchemas)[0];
    const need = sub && typeof sub === "object" && Object.keys(sub).length === 1 ? oneEach(sub.anyOf) : null;
    if (need) return { kind: "requires_any", when, fields: need, description };
  }
  if (only("not")) {
    const pairs = requiredOnly(r.not) ? [requiredOnly(r.not)] : Object.keys(r.not ?? {}).length === 1 && Array.isArray(r.not?.anyOf) ? r.not.anyOf.map(requiredOnly) : [];
    if (pairs.length > 0 && pairs.every((x) => x && x.length >= 2))
      return { kind: "not_together", fields: [...new Set(pairs.flat())], description };
  }
  return { kind: "other", fields: [...namedFields(r)], description };
}
function ruleKeyword(r) {
  if (r.$comment === GENERATED) return "x-modes";
  for (const k of ["dependentRequired", "dependentSchemas", "anyOf", "oneOf", "not", "if", "allOf", "required", "properties"]) {
    if (k in r) return k;
  }
  return "allOf";
}
function ruleField(r) {
  if (r.$comment === GENERATED) return "";
  const firstKey = (o) => Object.keys(o ?? {}).sort()[0] ?? "";
  const firstRequired = (o) => {
    if (Array.isArray(o?.required) && o.required.length > 0) return o.required[0];
    for (const a of Array.isArray(o?.anyOf) ? o.anyOf : []) {
      if (Array.isArray(a?.required) && a.required.length > 0) return a.required[0];
    }
    return "";
  };
  if (r.dependentRequired) return firstKey(r.dependentRequired);
  if (r.dependentSchemas) return firstKey(r.dependentSchemas);
  if (r.anyOf) return firstRequired({ anyOf: r.anyOf });
  if (r.not) return firstRequired(r.not);
  if (r.if) return firstRequired(r.then) || firstKey(r.if?.properties);
  return firstRequired(r);
}
function typeOK(t, v) {
  if (Array.isArray(t)) return t.some((x) => typeOK(x, v));
  switch (t) {
    case "string":
      return typeof v === "string";
    case "number":
      return typeof v === "number" && Number.isFinite(v);
    case "integer":
      return typeof v === "number" && Number.isInteger(v);
    case "boolean":
      return typeof v === "boolean";
    case "array":
      return Array.isArray(v);
    case "object":
      return !!v && typeof v === "object" && !Array.isArray(v);
    case "null":
      return v === null;
  }
  return true;
}
var TYPE_NAMES = {
  integer: "a whole number",
  number: "a number",
  boolean: "true or false",
  array: "a list",
  object: "an object",
  string: "a string"
};
var typeName = (t) => Array.isArray(t) ? t.map(typeName).join(" or ") : TYPE_NAMES[String(t)] ?? String(t);
function equal(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => equal(x, b[i]));
  if (a && b && typeof a === "object" && typeof b === "object" && !Array.isArray(a) && !Array.isArray(b)) {
    const ka = Object.keys(a), kb = Object.keys(b);
    return ka.length === kb.length && ka.every((k) => k in b && equal(a[k], b[k]));
  }
  return false;
}
var show = (v) => typeof v === "string" ? v : JSON.stringify(v);
var patterns = /* @__PURE__ */ new Map();
function pattern(p) {
  if (!patterns.has(p)) {
    try {
      patterns.set(p, new RegExp(p, "u"));
    } catch {
      patterns.set(p, null);
    }
  }
  return patterns.get(p) ?? null;
}
var join = (path, k) => path ? `${path}.${k}` : k;
function check(schema, v, path) {
  if (schema === false) return [{ field: path, rule: "false", reason: "is not accepted by this model" }];
  if (!schema || typeof schema !== "object") return [];
  const s = schema;
  const out = [];
  const add = (rule, reason) => out.push({ field: path, rule, reason });
  if ("type" in s && !typeOK(s.type, v)) {
    add("type", "must be " + typeName(s.type));
    return out;
  }
  if (Array.isArray(s.enum) && !s.enum.some((e) => equal(e, v))) {
    add("enum", "must be one of " + (s.enum.length > 12 ? "the listed values" : s.enum.map(show).join(", ")));
  }
  if ("const" in s && !equal(s.const, v)) add("const", "must be " + show(s.const));
  if (typeof v === "number") {
    if (typeof s.minimum === "number" && v < s.minimum) add("minimum", `must be at least ${s.minimum}`);
    if (typeof s.maximum === "number" && v > s.maximum) add("maximum", `must be at most ${s.maximum}`);
    if (typeof s.exclusiveMinimum === "number" && v <= s.exclusiveMinimum) add("exclusiveMinimum", `must be more than ${s.exclusiveMinimum}`);
    if (typeof s.exclusiveMaximum === "number" && v >= s.exclusiveMaximum) add("exclusiveMaximum", `must be less than ${s.exclusiveMaximum}`);
  } else if (typeof v === "string") {
    const n = [...v].length;
    if (typeof s.minLength === "number" && n < s.minLength) add("minLength", `must be at least ${s.minLength} characters`);
    if (typeof s.maxLength === "number" && n > s.maxLength) add("maxLength", `must be at most ${s.maxLength} characters (got ${n})`);
    if (typeof s.pattern === "string") {
      const re = pattern(s.pattern);
      if (re && !re.test(v)) add("pattern", "must match " + s.pattern);
    }
    if (s.format === "uri" && !/^[a-zA-Z][a-zA-Z0-9+.-]*:\S+$/.test(v)) add("format", "must be a URL (https:// or data:)");
  } else if (Array.isArray(v)) {
    if (typeof s.minItems === "number" && v.length < s.minItems) add("minItems", `must have at least ${s.minItems} items`);
    if (typeof s.maxItems === "number" && v.length > s.maxItems) add("maxItems", `must have at most ${s.maxItems} items (got ${v.length})`);
    if (s.items !== void 0) v.forEach((it, i) => out.push(...check(s.items, it, `${path}[${i}]`)));
  } else if (v && typeof v === "object") {
    const o = v;
    const props = s.properties ?? {};
    for (const k of Object.keys(o).sort()) if (k in props) out.push(...check(props[k], o[k], join(path, k)));
    for (const r of Array.isArray(s.required) ? s.required : []) {
      if (!(r in o)) out.push({ field: join(path, r), rule: "required", reason: "is required" });
    }
    for (const [w, then] of Object.entries(s.dependentRequired ?? {})) {
      if (!(w in o)) continue;
      for (const t of then) {
        if (!(t in o)) out.push({ field: join(path, w), rule: "dependentRequired", reason: `${w} needs ${t}` });
      }
    }
    for (const [w, sub] of Object.entries(s.dependentSchemas ?? {})) {
      if (w in o && check(sub, v, path).length > 0)
        out.push({ field: join(path, w), rule: "dependentSchemas", reason: `${w} needs more inputs` });
    }
  }
  for (const sub of Array.isArray(s.allOf) ? s.allOf : []) out.push(...check(sub, v, path));
  if (Array.isArray(s.anyOf) && s.anyOf.length > 0 && !s.anyOf.some((sub) => check(sub, v, path).length === 0)) {
    add("anyOf", s.description || "matches none of the allowed forms");
  }
  if (Array.isArray(s.oneOf) && s.oneOf.length > 0 && s.oneOf.filter((sub) => check(sub, v, path).length === 0).length !== 1) {
    add("oneOf", s.description || "must match exactly one of the allowed forms");
  }
  if ("not" in s && check(s.not, v, path).length === 0) add("not", s.description || "is not allowed in this combination");
  if ("if" in s) {
    const branch = check(s.if, v, path).length === 0 ? s.then : s.else;
    if (branch !== void 0) {
      const ps = check(branch, v, path);
      if (ps.length > 0) {
        if (s.description) add("if", s.description);
        else out.push(...ps);
      }
    }
  }
  return out;
}
var KINDS = ["image", "video", "audio"];
var RANK = { source: 0, motion: 1, first_frame: 2, last_frame: 3, reference: 4 };
var isModel = (m) => !!m && typeof m === "object" && typeof m.id === "string" && "capability" in m;
var schemaOf = (m) => isModel(m) ? inputSchemaOf(m) : m && typeof m === "object" ? m : null;
function mediaSlots(model) {
  const js = schemaOf(model);
  const required = new Set(js?.required ?? []);
  const out = [];
  Object.entries(js?.properties ?? {}).forEach(([property, p], i) => {
    if (!p || typeof p !== "object" || !KINDS.includes(p["x-media"])) return;
    const many = p.type === "array";
    out.push({
      property,
      media: p["x-media"],
      ...p["x-role"] && { role: p["x-role"] },
      many,
      max: many ? typeof p.maxItems === "number" ? p.maxItems : Infinity : 1,
      required: required.has(property),
      ...Array.isArray(p["x-accept"]) && { accept: p["x-accept"] },
      ...p["x-limits"] && { limits: p["x-limits"] },
      ...p["x-cite"] && { cite: p["x-cite"] },
      order: typeof p["x-ui"]?.order === "number" ? p["x-ui"].order : 1e6 + i
    });
  });
  return out.sort((a, b) => a.order - b.order);
}
function inputModes(model) {
  const js = schemaOf(model);
  const slots = mediaSlots(js);
  const totalsFor = (s) => (js?.["x-items-total"] ?? []).filter((t) => t.properties?.some((p) => s.some((x) => x.property === p)));
  const xm = js?.["x-modes"];
  if (!xm || !Array.isArray(xm.options) || xm.options.length === 0) {
    const all = { name: "", slots, totals: totalsFor(slots) };
    return { modes: [all], default: all };
  }
  const grouped = new Set(xm.options.flatMap((o) => o.properties ?? []));
  const modes = xm.options.map((o) => {
    const own = slots.filter((s) => !grouped.has(s.property) || (o.properties ?? []).includes(s.property));
    return { name: o.name, ...o.title && { title: o.title }, slots: own, totals: totalsFor(own) };
  });
  return {
    name: xm.name,
    ...xm.title && { title: xm.title },
    modes,
    default: modes.find((m) => m.name === xm.default) ?? modes[0]
  };
}
var isFrame = (s) => s.role === "first_frame" || s.role === "last_frame";
function fillOrder(mode, media) {
  const mine = mode.slots.filter((s) => s.media === media);
  const refArray = mine.some((s) => s.many && s.role === "reference");
  return mine.filter((s) => !(refArray && isFrame(s))).sort(
    (a, b) => Number(a.many) - Number(b.many) || (RANK[a.role ?? ""] ?? 5) - (RANK[b.role ?? ""] ?? 5) || a.order - b.order
  );
}
function placeMedia(mode, counts) {
  const placed = [];
  const left = { image: 0, video: 0, audio: 0 };
  const room = mode.totals.map((t) => typeof t.max === "number" ? t.max : Infinity);
  for (const media of KINDS) {
    const total = counts[media] ?? 0;
    let next = 0;
    for (const slot of fillOrder(mode, media)) {
      const caps = mode.totals.map((t, i) => t.properties.includes(slot.property) ? i : -1).filter((i) => i >= 0);
      const take = Math.min(slot.max, total - next, ...caps.map((i) => room[i]));
      if (take <= 0) continue;
      placed.push({ slot, items: Array.from({ length: take }, (_, i) => next + i) });
      for (const i of caps) room[i] -= take;
      next += take;
    }
    left[media] = total - next;
  }
  return { placed, left };
}
var fits = (mode, counts) => {
  const { left } = placeMedia(mode, counts);
  return left.image + left.video + left.audio === 0;
};
function pickMode(model, counts = {}, want) {
  const { modes, default: def } = inputModes(model);
  const asked = want !== void 0 && modes.find((m) => m.name === want);
  if (asked) return asked;
  if (fits(def, counts)) return def;
  return modes.find((m) => fits(m, counts)) ?? def;
}
function placedFields(placement, urls) {
  const out = {};
  for (const { slot, items } of placement.placed) {
    const list = items.map((i) => urls[slot.media]?.[i]).filter((u) => typeof u === "string");
    if (list.length > 0) out[slot.property] = slot.many ? list : list[0];
  }
  return out;
}
var citation = (slot, index) => slot.cite ? slot.cite.template.replace("{n}", String(index + (slot.cite.base ?? 0))) : null;

// src/model_options.ts
function normalizeGroups(g) {
  if (!g) return [];
  return g.map(
    (item) => Array.isArray(item) ? { fields: item } : item
  );
}
function getOptionsSchema(model) {
  const opts = model.options;
  if (!opts || typeof opts !== "object") return null;
  return opts;
}
var prop = (model, name) => model.input_schema?.properties?.[name];
function acceptsField(model, name) {
  if (model.input_schema) return !!prop(model, name);
  const f = getOptionsSchema(model)?.inputs?.[name];
  if (!f) return false;
  return f.presence !== "forbidden";
}
function requiresField(model, name) {
  if (model.input_schema) return (model.input_schema.required ?? []).includes(name);
  return getOptionsSchema(model)?.inputs?.[name]?.presence === "required";
}
function allowedValuesFor(model, name) {
  if (model.input_schema) {
    const p = prop(model, name);
    return p && p.enum || null;
  }
  return getOptionsSchema(model)?.inputs?.[name]?.enum ?? null;
}

// src/validate.ts
function validateRequest(schema, req2 = {}, opts = {}) {
  if (!schema || typeof schema !== "object") return [];
  if (isModel(schema)) {
    const js = schema.input_schema;
    if (js && typeof js === "object") return checkInput(js, req2, opts.files);
    return validateLegacy(getOptionsSchema(schema), req2);
  }
  const legacy = ("inputs" in schema || "constraints" in schema || "catalog" in schema) && !("properties" in schema || "$schema" in schema || "allOf" in schema);
  if (legacy) return validateLegacy(schema, req2);
  return checkInput(schema, req2, opts.files);
}
function validateLegacy(schema, req2) {
  if (!schema) return [];
  const errors = [];
  if (schema.inputs) {
    for (const [name, field2] of Object.entries(schema.inputs)) {
      const set = name in req2;
      const val = req2[name];
      if (set && !isEmpty2(val)) {
        errors.push(...validateFieldValue(name, field2, val));
      } else if (set && field2.min_items !== void 0) {
        if (Array.isArray(val) && val.length < field2.min_items) {
          errors.push({ field: name, reason: `at least ${field2.min_items} items` });
        }
      }
      errors.push(...validatePresence(name, field2, val, set));
    }
  }
  for (const c of schema.constraints ?? []) {
    errors.push(...validateConstraint(c, req2));
  }
  return errors;
}
function validateFieldValue(name, field2, val) {
  const errors = [];
  if (!typeMatches(field2.type, val)) {
    errors.push({
      field: name,
      reason: `expected type ${field2.type}, got ${describeType(val)}`
    });
    return errors;
  }
  if (field2.enum && field2.enum.length > 0 && !inEnum(val, field2.enum)) {
    errors.push({
      field: name,
      reason: `must be one of ${JSON.stringify(field2.enum)}`
    });
  }
  if (field2.type === "int" || field2.type === "float") {
    const n = numberValue(val);
    if (n !== null) {
      if (field2.min !== void 0 && n < field2.min) {
        errors.push({ field: name, reason: `must be >= ${field2.min}` });
      }
      if (field2.max !== void 0 && n > field2.max) {
        errors.push({ field: name, reason: `must be <= ${field2.max}` });
      }
    }
  }
  if (Array.isArray(val)) {
    if (field2.max_items !== void 0 && val.length > field2.max_items) {
      errors.push({
        field: name,
        reason: `at most ${field2.max_items} items`
      });
    }
    if (field2.min_items !== void 0 && val.length < field2.min_items) {
      errors.push({
        field: name,
        reason: `at least ${field2.min_items} items`
      });
    }
  }
  if (field2.fields) {
    if (field2.repeatable) {
      if (!Array.isArray(val)) {
        errors.push({
          field: name,
          reason: `expected array of objects, got ${describeType(val)}`
        });
      } else {
        val.forEach((item, i) => {
          if (typeof item !== "object" || item === null || Array.isArray(item)) {
            errors.push({
              field: `${name}[${i}]`,
              reason: `expected object, got ${describeType(item)}`
            });
            return;
          }
          errors.push(...validateObject(`${name}[${i}]`, field2.fields, item));
        });
      }
    } else {
      if (typeof val !== "object" || val === null || Array.isArray(val)) {
        errors.push({
          field: name,
          reason: `expected object, got ${describeType(val)}`
        });
      } else {
        errors.push(...validateObject(name, field2.fields, val));
      }
    }
  }
  return errors;
}
function validateObject(pathPrefix, fields, obj) {
  const errors = [];
  for (const [innerName, innerField] of Object.entries(fields)) {
    const childPath = `${pathPrefix}.${innerName}`;
    const val = obj[innerName];
    const set = innerName in obj;
    if (set && !isEmpty2(val)) {
      errors.push(...validateFieldValue(childPath, innerField, val));
    }
    errors.push(...validatePresence(childPath, innerField, val, set));
  }
  return errors;
}
function validatePresence(name, field2, val, set) {
  const presence = field2.presence ?? "optional";
  if (presence === "required" && (!set || isEmpty2(val))) {
    return [{ field: name, reason: "required" }];
  }
  if (presence === "forbidden" && set && !isEmpty2(val)) {
    return [{ field: name, reason: "must not be set for this model" }];
  }
  return [];
}
function validateConstraint(c, req2) {
  switch (c.kind) {
    case "any_of_required": {
      const fields = c.fields ?? [];
      const anySet = fields.some((f) => f in req2 && !isEmpty2(req2[f]));
      if (anySet) return [];
      return [
        {
          field: fields.join("/"),
          reason: `at least one of ${fields.join(", ")} is required`
        }
      ];
    }
    case "mutually_exclusive": {
      const fields = c.fields ?? [];
      const setFields = fields.filter((f) => f in req2 && !isEmpty2(req2[f]));
      if (setFields.length > 1) {
        return [
          {
            field: setFields.join("/"),
            reason: `at most one of ${fields.join(", ")} may be set (got: ${setFields.join(", ")})`
          }
        ];
      }
      return [];
    }
    case "group_mutex": {
      const groups = normalizeGroups(c.groups);
      const activeGroups = [];
      const activeFields = [];
      for (const g of groups) {
        const setHere = g.fields.filter((f) => f in req2 && !isEmpty2(req2[f]));
        if (setHere.length > 0) {
          activeGroups.push(g);
          activeFields.push(...setHere);
        }
      }
      if (activeGroups.length > 1) {
        const labels = groups.map((g) => `[${g.fields.join("+")}]`).join(" or ");
        return [
          {
            field: activeFields.join("/"),
            reason: `at most one of ${labels} may be used (got: ${activeFields.join(", ")})`
          }
        ];
      }
      return [];
    }
    case "requires_all": {
      const whenName = c.when;
      if (!whenName) return [];
      const whenSet = whenName in req2 && !isEmpty2(req2[whenName]);
      if (!whenSet) return [];
      const missing = (c.then ?? []).filter(
        (f) => !(f in req2) || isEmpty2(req2[f])
      );
      if (missing.length === 0) return [];
      return [
        {
          field: missing.join("/"),
          reason: `required when ${whenName} is set`
        }
      ];
    }
    case "requires_any": {
      const whenName = c.when;
      if (!whenName) return [];
      const whenSet = whenName in req2 && !isEmpty2(req2[whenName]);
      if (!whenSet) return [];
      const then = c.then ?? [];
      if (then.length === 0) return [];
      if (then.some((f) => f in req2 && !isEmpty2(req2[f]))) return [];
      return [
        {
          field: then.join("/"),
          reason: `at least one of ${then.join(", ")} is required when ${whenName} is set`
        }
      ];
    }
    case "items_total": {
      const fields = c.fields ?? [];
      let n = 0;
      for (const f of fields) {
        const v = req2[f];
        if (Array.isArray(v)) n += v.filter((x) => !isEmpty2(x)).length;
        else if (f in req2 && !isEmpty2(v)) n += 1;
      }
      const label = fields.join(", ");
      const errs = [];
      if (c.min !== void 0 && n < c.min) {
        errs.push({ field: fields.join("/"), reason: `at least ${c.min} in total across ${label} (got ${n})` });
      }
      if (c.max !== void 0 && n > c.max) {
        errs.push({ field: fields.join("/"), reason: `at most ${c.max} in total across ${label} (got ${n})` });
      }
      return errs;
    }
    case "pixel_bounds": {
      const fieldName = c.fields?.[0];
      if (!fieldName) return [];
      const raw = req2[fieldName];
      if (typeof raw !== "string" || raw === "") return [];
      const dims = parsePixelDims(raw);
      if (!dims) {
        return [{ field: fieldName, reason: `expected WxH dimensions, got "${raw}"` }];
      }
      const [w, h] = dims;
      const px = w * h;
      const errs = [];
      if (c.min !== void 0 && px < c.min) {
        errs.push({
          field: fieldName,
          reason: `image too small: ${w}x${h} = ${px} pixels, minimum ${c.min}`
        });
      }
      if (c.max !== void 0 && px > c.max) {
        errs.push({
          field: fieldName,
          reason: `image too large: ${w}x${h} = ${px} pixels, maximum ${c.max}`
        });
      }
      return errs;
    }
  }
  return [];
}
function typeMatches(typ, val) {
  switch (typ) {
    case "string":
      return typeof val === "string";
    case "int":
    case "float":
      return numberValue(val) !== null;
    case "bool":
      return typeof val === "boolean";
    case "url":
      return typeof val === "string" && isURLLike(val);
    case "url[]":
      return Array.isArray(val) && val.every((v) => typeof v === "string" && isURLLike(v));
    case "string[]":
      return Array.isArray(val) && val.every((v) => typeof v === "string");
    case "file":
      return true;
    // multipart — can't validate
    default:
      return true;
  }
}
function describeType(val) {
  if (val === null) return "null";
  if (Array.isArray(val)) return "array";
  return typeof val;
}
function numberValue(val) {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  return null;
}
function isURLLike(s) {
  return s.startsWith("http://") || s.startsWith("https://") || s.startsWith("data:");
}
function isEmpty2(val) {
  if (val === void 0 || val === null) return true;
  if (typeof val === "string") return val === "";
  if (Array.isArray(val)) return val.length === 0;
  return false;
}
function inEnum(val, enumVals) {
  for (const e of enumVals) {
    if (equalLoose(val, e)) return true;
  }
  return false;
}
function equalLoose(a, b) {
  return a === b;
}
function parsePixelDims(s) {
  for (const sep of ["x", "X", "*", "\xD7"]) {
    const idx = s.indexOf(sep);
    if (idx <= 0) continue;
    const w = parseInt(s.slice(0, idx).trim(), 10);
    const h = parseInt(s.slice(idx + sep.length).trim(), 10);
    if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
      return [w, h];
    }
  }
  return null;
}

// src/cost.ts
var PIPS = 1e4;
function field(model, name) {
  if (model.input_schema) {
    const p = model.input_schema.properties?.[name];
    return p && typeof p === "object" ? p : void 0;
  }
  const inputs = model.options?.inputs;
  const f = inputs?.[name];
  return f && f.presence !== "forbidden" ? f : void 0;
}
var text = (v) => typeof v === "string" && v !== "" ? v : void 0;
var positive = (v) => typeof v === "number" && v > 0 ? v : void 0;
var choice = (model, params, name) => text(params[name]) ?? text(field(model, name)?.default);
function row(table, key) {
  if (!key) return void 0;
  const k = key.toLowerCase();
  return Object.entries(table).find(([r]) => r.toLowerCase() === k);
}
function dearest(table) {
  return Object.entries(table).reduce((a, b) => b[1] > a[1] ? b : a);
}
var usd = (pips) => pips / PIPS;
function rateOf(model, params, video) {
  const table = model.fixed_cost_by_resolution;
  if (!table || Object.keys(table).length === 0) return { pips: model.fixed_cost };
  const hit = (r) => r ? { pips: r[1], rate: r[0] } : void 0;
  if (!video) {
    const quality = hit(row(table, choice(model, params, "quality")));
    if (quality) return quality;
  }
  const resolution = choice(model, params, "resolution");
  if (resolution) {
    const audio = video && (params.generate_audio ?? params.audio) === true;
    return (audio ? hit(row(table, `${resolution}+audio`)) : void 0) ?? hit(row(table, resolution)) ?? hit(dearest(table));
  }
  return hit(row(table, choice(model, params, "mode"))) ?? { pips: model.fixed_cost };
}
function estimateCost(model, params = {}) {
  if (!model.fixed_price || !(model.fixed_cost > 0)) return null;
  const video = model.capability === "video_generation";
  const image = model.capability === "image_generation" || model.capability === "image_edit";
  if (!video && !image) return null;
  const { pips, rate } = rateOf(model, params, video);
  let units;
  if (video) {
    const duration = positive(params.duration);
    const frames = positive(params.frames);
    units = duration ? Math.max(1, Math.trunc(duration)) : frames ? Math.ceil(frames / 24) : positive(field(model, "duration")?.default) ?? 5;
  } else {
    units = field(model, "n") ? Math.max(1, Math.trunc(positive(params.n) ?? 1)) : 1;
  }
  const unit_cost = usd(pips);
  const each = video ? `${units} s` : `\xD7 ${units}`;
  return {
    total_cost: usd(pips * units),
    unit_cost,
    units,
    unit: video ? "second" : "image",
    ...rate !== void 0 && { rate },
    note: rate ? `${rate} \xB7 ${each}` : each
  };
}
function unitCostRange(model) {
  if (!model.fixed_price) return null;
  const rows = Object.values(model.fixed_cost_by_resolution ?? {});
  if (rows.length === 0) return { min: usd(model.fixed_cost), max: usd(model.fixed_cost) };
  return { min: usd(Math.min(...rows)), max: usd(Math.max(...rows)) };
}
//# sourceMappingURL=index.cjs.map