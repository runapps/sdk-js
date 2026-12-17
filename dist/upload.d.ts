/** What `onProgress` is told: bytes sent so far, of how many. */
export interface UploadProgress {
    loaded: number;
    total: number;
}
export type OnUploadProgress = (p: UploadProgress) => void;
/** Whether this runtime can tell how much of a body has been sent
 *  (`fetch` cannot). */
export declare function canReportUpload(): boolean;
/** `fetch` for a PUT, over XMLHttpRequest: the same answer and the same
 *  errors, with the progress of the body. `stall` gives up on a
 *  connection that no longer moves. */
export declare function xhrPut(url: string, init: {
    headers: Record<string, string>;
    body: BodyInit;
    signal?: AbortSignal | null;
}, onProgress?: OnUploadProgress, stall?: boolean): Promise<Response>;
/** An app's callback never breaks the upload it watches. */
export declare function report(cb: OnUploadProgress | undefined, loaded: number, total: number): void;
/** The connection failed, or a server in between did: worth asking again. */
export declare function isTransient(e: unknown): boolean;
/** `fn`, tried again after each of `waits` ms while it fails in passing
 *  and `goOn` allows it. */
export declare function retryTransient<T>(fn: () => Promise<T>, waits: number[], signal?: AbortSignal, goOn?: () => boolean): Promise<T>;
/** A page's writes of one file in the order they were asked for: a write
 *  that has to be sent again is given up when a later one has begun, so
 *  that old content never lands on top of new. */
export declare class WriteTurn {
    private readonly file;
    private readonly n;
    constructor(file: string);
    /** No later write of the file has begun. */
    newest(): boolean;
    end(): void;
    /** Every file whose name begins with `prefix` was written or removed. */
    static passUnder(prefix: string): void;
}
//# sourceMappingURL=upload.d.ts.map