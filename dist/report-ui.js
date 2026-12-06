/**
 * The report window: what the badge's "Report a problem" (and
 * `client.report.open()`) shows. A sentence, an optional screenshot the
 * user sees before it goes, and a fold listing what else is sent.
 *
 * Plain DOM in the page itself, like the badge — not a shadow root: an
 * app's own key handlers tell "the user is typing" by looking at the
 * event's target, and inside a shadow root that target is the host
 * element, so every key typed into the message would also run the app's
 * shortcuts. Styles are inline plus one small sheet under the window's id.
 */
import { APIError } from "./errors.js";
import { ui } from "./ui-text.js";
const ROOT_ID = "__runapps_report__";
/** A screenshot's longer side, in pixels. */
const SHOT_MAX = 1600;
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',system-ui,'PingFang SC','Microsoft YaHei',sans-serif";
const SHEET = `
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
#${ROOT_ID} summary::before { content: "▸"; display: inline-block; width: 12px; color: rgba(255,255,255,0.5); }
#${ROOT_ID} details[open] > summary::before { content: "▾"; }
@media (prefers-reduced-motion: no-preference) {
  #${ROOT_ID} [data-panel] { animation: __runapps_report_in__ 140ms ease-out; }
}
@keyframes __runapps_report_in__ { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
`;
function el(tag, css, text) {
    const node = document.createElement(tag);
    if (css)
        node.style.cssText = css.join(";");
    if (text !== undefined)
        node.textContent = text;
    return node;
}
/** "Chrome 142 · macOS": enough to tell a phone from a desktop. */
export function browserLabel(ua) {
    const named = [
        ["Edge", /Edg\/(\d+)/],
        ["Opera", /OPR\/(\d+)/],
        ["Firefox", /Firefox\/(\d+)/],
        ["Chrome", /Chrome\/(\d+)/],
        ["Safari", /Version\/(\d+).*Safari/],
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
    return [browser, os].filter(Boolean).join(" · ") || ua.slice(0, 60);
}
/** The size a picture is sent at: its own when small, else its longer
 *  side brought to `max`. */
export function fitSize(width, height, max = SHOT_MAX) {
    const longer = Math.max(width, height);
    if (!(longer > 0))
        return { width: 0, height: 0 };
    const scale = Math.min(1, max / longer);
    return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}
/** Draw a picture (or a video's current frame) as a JPEG no larger than
 *  SHOT_MAX on its longer side. */
function toJpeg(source, width, height) {
    const size = fitSize(width, height);
    if (!size.width)
        return Promise.resolve(null);
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext("2d");
    if (!ctx)
        return Promise.resolve(null);
    // A transparent PNG would turn black as a JPEG.
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, size.width, size.height);
    ctx.drawImage(source, 0, 0, size.width, size.height);
    return new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/jpeg", 0.85));
}
/** A file or pasted blob as a screenshot; null when it is not a picture. */
async function pictureOf(file) {
    try {
        if (typeof createImageBitmap === "function") {
            const bmp = await createImageBitmap(file);
            try {
                return await toJpeg(bmp, bmp.width, bmp.height);
            }
            finally {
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
        }
        finally {
            URL.revokeObjectURL(url);
        }
    }
    catch {
        return null;
    }
}
/** Whether this browser can capture the page it shows. */
function canCapture() {
    return typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getDisplayMedia === "function";
}
/** One frame of what the user agrees to share — this tab, where the
 *  browser can offer it — as a JPEG. Null when they decline or it fails.
 *  The browser asks the user each time; nothing is captured without that. */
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
            monitorTypeSurfaces: "exclude",
        });
    }
    catch {
        return null;
    }
    try {
        const video = document.createElement("video");
        video.muted = true;
        video.playsInline = true;
        video.srcObject = stream;
        await video.play();
        // The browser's own prompt has just closed: give the page a moment
        // to be painted without it.
        await new Promise((r) => setTimeout(r, 350));
        return await toJpeg(video, video.videoWidth, video.videoHeight);
    }
    catch {
        return null;
    }
    finally {
        for (const track of stream.getTracks())
            track.stop();
    }
}
/** The API's own words for why a report was refused. */
function reasonOf(err) {
    if (err instanceof APIError) {
        if (err.statusCode === 429)
            return ui("tooMany");
        if (err.statusCode === 401)
            return ui("signInFirst");
        return ui("sendFailed", { error: err.message.replace(/^runapps: \d+ [^:]*: /, "") });
    }
    return ui("sendFailed", { error: err instanceof Error ? err.message : String(err) });
}
/**
 * Open the report window. One at a time: a second call brings the open
 * one's message field back into focus. Returns the way to close it.
 */
export function openReportDialog(service, opts = {}) {
    if (typeof document === "undefined")
        return () => { };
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
        "-webkit-font-smoothing:antialiased",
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
        "box-shadow:0 20px 60px rgba(0,0,0,0.5)",
    ]);
    panel.setAttribute("data-panel", "");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    panel.setAttribute("aria-labelledby", `${ROOT_ID}title`);
    root.appendChild(panel);
    // ── Title ────────────────────────────────────────────────────
    const head = el("div", ["display:flex;align-items:flex-start;justify-content:space-between;gap:12px"]);
    const headText = el("div", ["min-width:0"]);
    const title = el("h2", ["margin:0", "font:600 15px/1.3 inherit", "font-family:inherit", "color:#fff"], ui("reportTitle"));
    title.id = `${ROOT_ID}title`;
    headText.appendChild(title);
    headText.appendChild(el("p", ["margin:2px 0 0", "font-size:12px", "color:rgba(255,255,255,0.6)"], ui("reportIntro")));
    const x = el("button", ["flex-shrink:0", "width:24px;height:24px", "margin:-2px -4px 0 0;padding:0", "background:none;border:0;border-radius:6px", "font-size:18px;line-height:1", "color:rgba(255,255,255,0.55)"], "×");
    x.type = "button";
    x.setAttribute("data-x", "");
    x.setAttribute("aria-label", ui("close"));
    head.appendChild(headText);
    head.appendChild(x);
    panel.appendChild(head);
    // ── The user's words ─────────────────────────────────────────
    const message = el("textarea", [
        "display:block;width:100%",
        "min-height:104px;max-height:40vh",
        "margin:0;padding:8px 10px",
        "resize:vertical",
        "border-radius:8px",
        "border:1px solid rgba(255,255,255,0.18)",
        "background:rgba(255,255,255,0.06)",
        "color:#fff",
        `font:400 13px/1.5 ${FONT}`,
    ]);
    message.placeholder = ui("reportPlaceholder");
    message.setAttribute("aria-label", ui("reportMessageLabel"));
    message.maxLength = 4000;
    message.value = opts.message ?? "";
    panel.appendChild(message);
    // ── Screenshot ───────────────────────────────────────────────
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
    if (canCapture())
        shotRow.appendChild(captureBtn);
    shotRow.appendChild(chooseBtn);
    shotRow.appendChild(pasteHint);
    panel.appendChild(shotRow);
    const preview = el("div", ["display:none", "position:relative", "border-radius:8px", "border:1px solid rgba(255,255,255,0.18)", "background:rgba(0,0,0,0.35)", "overflow:hidden"]);
    const previewImg = el("img", ["display:block", "width:100%", "max-height:200px", "object-fit:contain"]);
    previewImg.alt = ui("screenshot");
    const removeBtn = el("button", ["position:absolute;top:6px;right:6px", "width:24px;height:24px;padding:0", "border-radius:50%", "border:1px solid rgba(255,255,255,0.25)", "background:rgba(15,15,20,0.85)", "color:#fff", "font-size:15px;line-height:1"], "×");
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
    // ── What else is sent ────────────────────────────────────────
    const snap = service.recorder.snapshot();
    const also = el("details", ["font-size:12px", "color:rgba(255,255,255,0.75)"]);
    const summary = el("summary", ["color:rgba(255,255,255,0.75)"]);
    summary.appendChild(document.createTextNode(ui("alsoSent")));
    summary.appendChild(el("span", ["margin-left:6px", "color:rgba(255,255,255,0.45)"], ui("alsoSentHint")));
    also.appendChild(summary);
    const facts = el("div", ["margin-top:8px", "padding:8px 10px", "border-radius:8px", "background:rgba(255,255,255,0.05)", "display:flex;flex-direction:column;gap:6px", "max-height:180px;overflow-y:auto", "overflow-wrap:anywhere"]);
    const fact = (name, value) => {
        const row = el("div", ["display:flex;gap:10px"]);
        row.appendChild(el("span", ["flex:0 0 96px", "color:rgba(255,255,255,0.5)"], name));
        if (typeof value === "string")
            row.appendChild(el("span", ["min-width:0", "color:rgba(255,255,255,0.9)"], value));
        else
            row.appendChild(value);
        facts.appendChild(row);
    };
    const lines = (items, color) => {
        const box = el("div", ["min-width:0", "display:flex;flex-direction:column;gap:2px"]);
        items.forEach((text, i) => box.appendChild(el("span", [`color:${color(i)}`], text)));
        return box;
    };
    fact(ui("sentVersion"), service.appVersion || "—");
    fact(ui("sentPage"), service.page() || "/");
    fact(ui("sentBrowser"), browserLabel(typeof navigator !== "undefined" ? navigator.userAgent : ""));
    fact(ui("sentErrors"), snap.errors.length === 0
        ? ui("none")
        : lines(snap.errors.map((e) => (e.count && e.count > 1 ? `${e.message} ×${e.count}` : e.message)), () => "#fca5a5"));
    fact(ui("sentCalls"), snap.calls.length === 0
        ? ui("none")
        : lines(snap.calls.map((c) => `${c.ok ? "✓" : "✗"} ${c.model || c.capability} · ${c.ok ? ui("ok") : `${ui("failed")}${c.status ? ` ${c.status}` : ""}`}`), (i) => (snap.calls[i].ok ? "rgba(255,255,255,0.9)" : "#fca5a5")));
    also.appendChild(facts);
    panel.appendChild(also);
    // ── Status and buttons ───────────────────────────────────────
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
    // ── Behaviour ────────────────────────────────────────────────
    let busy = false;
    let closed = false;
    const lastFocus = document.activeElement;
    const say = (text, good = false) => {
        status.textContent = text;
        status.style.color = good ? "#86efac" : "#fca5a5";
    };
    const setShot = (blob) => {
        if (shotUrl)
            URL.revokeObjectURL(shotUrl);
        shot = blob;
        shotUrl = blob ? URL.createObjectURL(blob) : "";
        previewImg.src = shotUrl;
        preview.style.display = blob ? "block" : "none";
        shotRow.style.display = blob ? "none" : "flex";
    };
    const close = () => {
        if (closed)
            return;
        closed = true;
        if (shotUrl)
            URL.revokeObjectURL(shotUrl);
        document.removeEventListener("keydown", onKey, true);
        root.remove();
        try {
            lastFocus?.focus?.();
        }
        catch {
            /* the element is gone */
        }
    };
    const takeFile = async (file) => {
        if (!file)
            return;
        const picture = await pictureOf(file);
        if (closed)
            return;
        if (!picture) {
            say(ui("notAPicture"));
            return;
        }
        say("");
        setShot(picture);
    };
    captureBtn.addEventListener("click", async () => {
        if (busy)
            return;
        busy = true;
        captureBtn.textContent = ui("capturing");
        // The window itself must not be in the picture.
        root.style.visibility = "hidden";
        const picture = await captureTab();
        root.style.visibility = "";
        captureBtn.textContent = ui("capture");
        busy = false;
        if (closed)
            return;
        if (picture) {
            say("");
            setShot(picture);
        }
        else {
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
        if (!items)
            return;
        for (const item of Array.from(items)) {
            if (item.kind === "file" && item.type.startsWith("image/")) {
                e.preventDefault();
                void takeFile(item.getAsFile());
                return;
            }
        }
    });
    const send = async () => {
        if (busy)
            return;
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
            await service.send({ message: message.value, ...(shot && { screenshot: shot }) });
            say(ui("sent"), true);
            sendBtn.textContent = ui("send");
            setTimeout(close, 1400);
        }
        catch (err) {
            busy = false;
            sendBtn.disabled = cancelBtn.disabled = message.disabled = captureBtn.disabled = chooseBtn.disabled = removeBtn.disabled = false;
            sendBtn.textContent = ui("send");
            say(reasonOf(err));
        }
    };
    sendBtn.addEventListener("click", () => void send());
    cancelBtn.addEventListener("click", close);
    x.addEventListener("click", () => {
        if (!busy)
            close();
    });
    // A click on the dimmed page closes an untouched window; one with
    // words in it is not lost to a stray click.
    root.addEventListener("mousedown", (e) => {
        if (e.target === root && !busy && !message.value.trim() && !shot)
            close();
    });
    // Keys: Esc closes, ⌘/Ctrl+Enter sends, Tab stays inside. Listened for
    // on the document's capture phase so Esc works wherever the focus is.
    function onKey(e) {
        if (root.style.visibility === "hidden")
            return;
        if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            if (!busy)
                close();
        }
        else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            e.stopPropagation();
            void send();
        }
        else if (e.key === "Tab") {
            const stops = Array.from(panel.querySelectorAll("button, textarea, summary")).filter((n) => !n.disabled && n.offsetParent !== null);
            if (stops.length === 0)
                return;
            const first = stops[0];
            const last = stops[stops.length - 1];
            const at = document.activeElement;
            if (!panel.contains(at)) {
                e.preventDefault();
                first.focus();
            }
            else if (e.shiftKey && at === first) {
                e.preventDefault();
                last.focus();
            }
            else if (!e.shiftKey && at === last) {
                e.preventDefault();
                first.focus();
            }
        }
    }
    document.addEventListener("keydown", onKey, true);
    // What happens in the window stays in it: the page under it (a canvas
    // with its own keys, wheel and pointer handling) hears none of it.
    for (const type of ["keydown", "keyup", "keypress", "wheel", "pointerdown", "pointerup", "mousedown", "mouseup", "click", "dblclick", "contextmenu", "touchstart", "touchend"]) {
        root.addEventListener(type, (e) => e.stopPropagation());
    }
    if (opts.signedIn === false)
        say(ui("signInFirst"));
    document.body.appendChild(root);
    message.focus();
    return close;
}
//# sourceMappingURL=report-ui.js.map