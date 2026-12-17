// Types for pages that use the global without an import:
//   /// <reference types="@runappsai/sdk/global" />
import type * as sdk from "./index.js";

declare global {
  var RunApps: typeof sdk.RunApps & typeof sdk;
}
