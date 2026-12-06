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
import type { ReportService } from "./report.js";
/** "Chrome 142 · macOS": enough to tell a phone from a desktop. */
export declare function browserLabel(ua: string): string;
/** The size a picture is sent at: its own when small, else its longer
 *  side brought to `max`. */
export declare function fitSize(width: number, height: number, max?: number): {
    width: number;
    height: number;
};
export interface ReportDialogOptions {
    /** Words to start the message with. */
    message?: string;
    /** False when nobody is signed in: the window says so and cannot send. */
    signedIn?: boolean;
}
/**
 * Open the report window. One at a time: a second call brings the open
 * one's message field back into focus. Returns the way to close it.
 */
export declare function openReportDialog(service: ReportService, opts?: ReportDialogOptions): () => void;
//# sourceMappingURL=report-ui.d.ts.map