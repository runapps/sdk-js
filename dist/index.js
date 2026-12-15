/**
 * RunApps SDK for JavaScript / TypeScript.
 *
 * Top-level entry point — exports the `RunApps` client class plus all
 * public types so callers can write strongly-typed wrappers without
 * reaching into per-service modules.
 */
// `RunJobs` is a deprecated alias of `RunApps`, kept for code written
// before the rename.
export { RunApps, RunApps as Client, RunApps as RunJobs } from "./client.js";
// SDK telemetry — `client.events` fires these around every LLM-ish
// service call so UI overlays (the badge being the canonical example)
// can render real-time state. The ActivityTracker turns the raw
// stream into the snapshot the badge reads each frame; exported
// alongside the bus so power users can build their own status UI.
export { SDKEvents, newRequestId, } from "./events.js";
// The screen wake lock held while the app works (client.keepAwake).
export { KeepAwake, } from "./keep-awake.js";
export { ReportService, ProblemRecorder, fitContext, withoutQueries, } from "./report.js";
export { SDK_VERSION } from "./version.js";
export { ActivityTracker, } from "./activity-tracker.js";
export { BrowserAuth } from "./browser-auth.js";
// App handoff between apps (client.apps).
export { AppsService, encodeHandoff, decodeHandoff, parseHandoffPayload, appSlugOf, appOriginFrom, isAppOrigin, isFilesURL, } from "./apps.js";
// RunApps Sync — on by default in apps; exported for status UIs and
// for tests that drive the engine with their own storage.
export { SyncEngine, FilesRemote, installIndexedDBHook, } from "./sync/index.js";
export { SharedService } from "./shared.js";
export { ServerService, ServerFunctionError, } from "./server.js";
export { ServerRun, } from "./server-runs.js";
export { APIError } from "./errors.js";
export { userMessage, systemMessage, assistantMessage, toolResultMessage, userMessageParts, textPart, imagePart, videoPart, audioPart, } from "./chat.js";
export { hasCapabilityTag, reasoningEffort, acceptsModality, supportsVoiceClone, supportsInstructText, defaultVoice, defaultModel, slotModel, } from "./models.js";
export { mediaSlots, inputModes, pickMode, placeMedia, fillOrder, placedFields, citation, describeRules, } from "./input_schema.js";
export { getOptionsSchema, acceptsField, requiresField, allowedValuesFor, } from "./model_options.js";
export { validateRequest } from "./validate.js";
export { RealtimeSession, pcm16FromFloat32, float32FromPCM16, bytesToBase64, base64ToBytes, } from "./realtime.js";
// The same price by the catalogue alone, offline (estimateCost)
export { estimateCost, unitCostRange } from "./cost.js";
export { AssetsService } from "./assets.js";
// Media helpers (shared by image + video + chat-multimodal)
export { encodeImageUrl, decodeMediaUrl } from "./media.js";
// Platform tools: client.tools, client.web, chat.create({ platformTools }).
export { ToolsService, WebService } from "./tools.js";
// Server-tool names for chat.create({ server_tools }), with autocomplete.
export { ServerTools } from "./chat.js";
// Lenient JSON parsing of model replies (chat.structured() uses it).
export { parseJSONLoose } from "./chat.js";
//# sourceMappingURL=index.js.map