/**
 * The words of the SDK's own UI (the badge's popover, the report window),
 * in English and Chinese. The language is the page's (`<html lang>`), else
 * the browser's.
 */
declare const EN: {
    signedIn: string;
    signedInWith: string;
    dashboard: string;
    signOut: string;
    active: string;
    inFlight: string;
    noneInFlight: string;
    recent: string;
    lastN: string;
    nothingYet: string;
    sync: string;
    synced: string;
    syncOff: string;
    syncIdle: string;
    syncing: string;
    syncOffline: string;
    syncRetrying: string;
    pending: string;
    session: string;
    calls: string;
    call: string;
    errors: string;
    error: string;
    justNow: string;
    secondsAgo: string;
    minutesAgo: string;
    hoursAgo: string;
    report: string;
    reportAfterError: string;
    reportTitle: string;
    reportIntro: string;
    reportPlaceholder: string;
    reportMessageLabel: string;
    capture: string;
    capturing: string;
    choose: string;
    pasteHint: string;
    screenshot: string;
    removeScreenshot: string;
    notAPicture: string;
    captureFailed: string;
    alsoSent: string;
    alsoSentHint: string;
    sentVersion: string;
    sentPage: string;
    sentBrowser: string;
    sentErrors: string;
    sentCalls: string;
    none: string;
    failed: string;
    ok: string;
    cancel: string;
    send: string;
    sending: string;
    sent: string;
    needMessage: string;
    sendFailed: string;
    tooMany: string;
    signInFirst: string;
    close: string;
};
export type UIText = keyof typeof EN;
/** "zh" when the page (or, when it doesn't say, the browser) is in Chinese. */
export declare function uiLang(): "zh" | "en";
/** One of the UI's sentences in the page's language, `{name}` filled in. */
export declare function ui(key: UIText, vars?: Record<string, string | number>): string;
export {};
//# sourceMappingURL=ui-text.d.ts.map