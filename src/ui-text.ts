/**
 * The words of the SDK's own UI (the badge's popover, the report window),
 * in English and Chinese. The language is the page's (`<html lang>`), else
 * the browser's.
 */

const EN = {
  signedIn: "Signed in",
  signedInWith: "Signed in with RunApps",
  dashboard: "Open dashboard →",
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
  syncing: "Syncing…",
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
  reportAfterError: "Something went wrong just now. Report it?",
  reportTitle: "Report a problem",
  reportIntro: "Goes to the people who make this app.",
  reportPlaceholder: "What happened? What were you doing when it did?",
  reportMessageLabel: "What went wrong",
  capture: "Capture this page",
  capturing: "Capturing…",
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
  sending: "Sending…",
  sent: "Sent. Thank you.",
  needMessage: "Say what went wrong first.",
  sendFailed: "The report was not sent: {error}",
  tooMany: "You have sent many reports in the last hour. Try again later.",
  signInFirst: "Sign in to send a report.",
  close: "Close",
};

const ZH: typeof EN = {
  signedIn: "已登录",
  signedInWith: "已通过 RunApps 登录",
  dashboard: "打开后台 →",
  signOut: "退出登录",
  active: "进行中",
  inFlight: "{n} 个进行中",
  noneInFlight: "没有进行中的调用。",
  recent: "最近",
  lastN: "最近 {n} 次",
  nothingYet: "本次打开还没有调用。",
  sync: "同步",
  synced: "{time}同步",
  syncOff: "未登录",
  syncIdle: "已是最新",
  syncing: "同步中…",
  syncOffline: "离线",
  syncRetrying: "重试中",
  pending: "{n} 项待同步",
  session: "本次",
  calls: "{n} 次调用",
  call: "1 次调用",
  errors: "{n} 次失败",
  error: "1 次失败",
  justNow: "刚刚",
  secondsAgo: "{n} 秒前",
  minutesAgo: "{n} 分钟前",
  hoursAgo: "{n} 小时前",

  report: "报告问题",
  reportAfterError: "刚才出错了，报告一下？",
  reportTitle: "报告问题",
  reportIntro: "会发给这个应用的作者。",
  reportPlaceholder: "发生了什么？当时你在做什么？",
  reportMessageLabel: "问题描述",
  capture: "截取当前页面",
  capturing: "正在截取…",
  choose: "选择图片",
  pasteHint: "也可以直接粘贴",
  screenshot: "截图",
  removeScreenshot: "移除截图",
  notAPicture: "这个文件不是图片。",
  captureFailed: "没能截到页面，请改用选择图片或粘贴。",
  alsoSent: "一并发送",
  alsoSentHint: "用来查找原因",
  sentVersion: "应用版本",
  sentPage: "页面",
  sentBrowser: "浏览器",
  sentErrors: "页面里的报错",
  sentCalls: "最近的调用",
  none: "无",
  failed: "失败",
  ok: "成功",
  cancel: "取消",
  send: "发送",
  sending: "正在发送…",
  sent: "已发送，谢谢。",
  needMessage: "请先写下遇到的问题。",
  sendFailed: "没有发出去：{error}",
  tooMany: "你在一小时内发送的报告太多了，请稍后再试。",
  signInFirst: "登录后才能发送报告。",
  close: "关闭",
};

export type UIText = keyof typeof EN;

/** "zh" when the page (or, when it doesn't say, the browser) is in Chinese. */
export function uiLang(): "zh" | "en" {
  let lang = "";
  try {
    lang = (typeof document !== "undefined" && document.documentElement?.lang) || (typeof navigator !== "undefined" && navigator.language) || "";
  } catch {
    /* no page */
  }
  return /^zh\b/i.test(lang) ? "zh" : "en";
}

/** One of the UI's sentences in the page's language, `{name}` filled in. */
export function ui(key: UIText, vars?: Record<string, string | number>): string {
  let s = (uiLang() === "zh" ? ZH : EN)[key];
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}
