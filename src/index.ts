/**
 * RunApps SDK for JavaScript / TypeScript.
 *
 * Top-level entry point — exports the `RunApps` client class plus all
 * public types so callers can write strongly-typed wrappers without
 * reaching into per-service modules.
 */

// `RunJobs` is a deprecated alias of `RunApps`, kept for code written
// before the rename.
export { RunApps, RunApps as Client, RunApps as RunJobs, type ClientOptions, type AuthProvider } from "./client.js";

// SDK telemetry — `client.events` fires these around every LLM-ish
// service call so UI overlays (the badge being the canonical example)
// can render real-time state. The ActivityTracker turns the raw
// stream into the snapshot the badge reads each frame; exported
// alongside the bus so power users can build their own status UI.
export {
  SDKEvents,
  newRequestId,
  type RequestStartEvent,
  type RequestStreamDeltaEvent,
  type RequestEndEvent,
  type RequestErrorEvent,
  type JobPollEvent,
  type SDKEventMap,
  type SDKCapability,
  type Unsubscribe,
} from "./events.js";
// The screen wake lock held while the app works (client.keepAwake).
export {
  KeepAwake,
  type KeepAwakeOptions,
  type KeepAwakeHoldOptions,
  type KeepAwakeHandle,
  type KeepAwakeEnv,
  type WakeLockSentinelLike,
} from "./keep-awake.js";
export {
  ReportService,
  ProblemRecorder,
  fitContext,
  withoutQueries,
  type ReportInput,
  type ReportOptions,
  type ReportContext,
  type RecordedError,
  type RecordedCall,
} from "./report.js";
export { SDK_VERSION } from "./version.js";
export {
  ActivityTracker,
  type ActiveCall,
  type CompletedCall,
  type SessionStats,
  type ActivitySnapshot,
} from "./activity-tracker.js";
export { BrowserAuth, type BrowserAuthOptions, type BrowserUser } from "./browser-auth.js";
// App handoff between apps (client.apps).
export {
  AppsService,
  encodeHandoff,
  decodeHandoff,
  parseHandoffPayload,
  appSlugOf,
  appOriginFrom,
  isAppOrigin,
  isFilesURL,
  type HandoffAction,
  type HandoffFile,
  type HandoffSource,
  type HandoffPayload,
  type ReceivedHandoff,
  type ReceiveAnswer,
  type ReceiveOptions,
  type ReceiverApp,
  type SendOptions,
} from "./apps.js";
// RunApps Sync — on by default in apps; exported for status UIs and
// for tests that drive the engine with their own storage.
export {
  SyncEngine,
  FilesRemote,
  installIndexedDBHook,
  type SyncOptions,
  type SyncState,
  type DbChange,
  type SyncRemote,
  type SyncDeps,
} from "./sync/index.js";
export type { SyncStateEvent, DbChangeEvent } from "./events.js";
export { SharedService, type SharedFile, type SharedListOptions, type SharedListResult } from "./shared.js";
export {
  ServerService,
  ServerFunctionError,
  type ServerCallOptions,
  type ServerRunningCall,
  type ServerLogLine,
} from "./server.js";
export {
  ServerRun,
  type ServerRunState,
  type ServerRunStatusName,
  type ServerRunStep,
  type ServerRunEvent,
  type ServerRunCreateOptions,
  type ServerRunSubscribeOptions,
  type ServerRunSubscription,
} from "./server-runs.js";
export { APIError } from "./errors.js";
export type { Usage } from "./types.js";

// Chat — service class is internal; types + builders are public.
export type {
  ChatMessage,
  ContentPart,
  ChatTool,
  ChatResponseFormat,
  StreamOptions,
  ChatCompletionParams,
  ChatToolCall,
  ChatChoiceMessage,
  ChatChoice,
  ChatCompletion,
  ChatChunkDelta,
  ChatChunkChoice,
  ChatCompletionChunk,
  PromptRef,
  PromptInput,
  ReasoningEffort,
} from "./chat.js";
export {
  userMessage,
  systemMessage,
  assistantMessage,
  toolResultMessage,
  userMessageParts,
  textPart,
  imagePart,
  videoPart,
  audioPart,
} from "./chat.js";

// Models
export type { Model, ModelListOptions, ModelSlot, Tag } from "./models.js";
export {
  hasCapabilityTag,
  reasoningEffort,
  acceptsModality,
  supportsVoiceClone,
  supportsInstructText,
  defaultVoice,
  defaultModel,
  slotModel,
} from "./models.js";

// Model input schema (JSON Schema 2020-12): checks and media placement
export type {
  InputSchema,
  PropertySchema,
  JSONSchema,
  ModesSpec,
  MediaKind,
  MediaRole,
  MediaLimits,
  MediaCite,
  MediaSlot,
  InputMode,
  InputModes,
  MediaCounts,
  MediaPlacement,
  FileFacts,
  RuleKind,
  InputRule,
} from "./input_schema.js";
export {
  mediaSlots,
  inputModes,
  pickMode,
  placeMedia,
  fillOrder,
  placedFields,
  citation,
  describeRules,
} from "./input_schema.js";

// Legacy options schema (deprecated: read model.input_schema)
export type {
  Schema,
  FieldSchema,
  Constraint,
  ConstraintKind,
  Catalog,
} from "./model_options.js";
export {
  getOptionsSchema,
  acceptsField,
  requiresField,
  allowedValuesFor,
} from "./model_options.js";
export type { ValidationError, ValidateOptions } from "./validate.js";
export { validateRequest } from "./validate.js";

// Image
export type {
  ImageGenerateParams,
  ImageResult,
  ImageUsage,
  ImageResponse,
  ImageEditParams,
  ImageFileInput,
  AsyncImageJob,
  AsyncImageProgress,
  AsyncImageInit,
} from "./image.js";

// Audio
export type {
  SpeechParams,
  SpeechResponse,
  TranscribeParams,
  TranscribeResponse,
  AudioFileInput,
  SpeechJob,
  TranscribeJob,
  AudioWaitInit,
} from "./audio.js";

// Realtime voice
export type {
  RealtimeEvent,
  RealtimeUsage,
  RealtimeCloseInfo,
  RealtimeConnectOptions,
  RealtimeSpeech,
  SpeakSource,
  SpeakChunk,
  WebSocketLike,
  WebSocketConstructor,
} from "./realtime.js";
export {
  RealtimeSession,
  pcm16FromFloat32,
  float32FromPCM16,
  bytesToBase64,
  base64ToBytes,
} from "./realtime.js";

// Video
export type {
  VideoGenerateParams,
  VideoTask,
  AssetVerifyEntry,
  VideoStatus,
  VideoUsageTokens,
  WaitOptions,
  FrameTime,
  VideoFramesOptions,
  VideoFrame,
  VideoFrames,
  VideoFramesJob,
} from "./video.js";

// Quotes: what a call would cost (video.quote, image.quote, audio.quoteSpeech)
export type { Quote } from "./quote.js";
// The same price by the catalogue alone, offline (estimateCost)
export { estimateCost, unitCostRange, type CostEstimate } from "./cost.js";

// The caller and their gated features (client.me); Seedance asset verification
export type { Me } from "./client.js";
export type { AssetVerifyResult } from "./assets.js";
export { AssetsService } from "./assets.js";

// Media helpers (shared by image + video + chat-multimodal)
export { encodeImageUrl, decodeMediaUrl } from "./media.js";

// Files (per-project file system)
export type {
  FileObject,
  FileListResult,
  DeleteManyResult,
  PutOptions as FilePutOptions,
  SignOptions as FileSignOptions,
  ListOptions as FileListOptions,
  PutFromURLOptions as FilePutFromURLOptions,
  BatchOp as FileBatchOp,
  BatchResult as FileBatchResult,
  FileTokenRule,
  FileTokenOptions,
  FileToken,
  FileTokenStats,
} from "./files.js";
export type { UploadProgress, OnUploadProgress } from "./upload.js";

// Embeddings
export type {
  EmbeddingsParams,
  Embedding,
  EmbeddingsUsage,
  EmbeddingsResponse,
} from "./embeddings.js";

// Platform tools: client.tools, client.web, chat.create({ platformTools }).
export { ToolsService, WebService } from "./tools.js";
export type {
  PlatformTool,
  PlatformToolName,
  PlatformToolResult,
  PlatformToolCallEvent,
  PlatformToolsOption,
  WebSearchResult,
  WebSearchData,
  WebPage,
} from "./tools.js";

// Server-tool names for chat.create({ server_tools }), with autocomplete.
export { ServerTools, type ServerToolName } from "./chat.js";

// Lenient JSON parsing of model replies (chat.structured() uses it).
export { parseJSONLoose } from "./chat.js";
