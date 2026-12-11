// vendored from obsidian-kit@0.149.0, src/apps/anysource-sideloader/obsidian/http.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** `HttpPort` des Kerns über das Kit: `requestWithTimeout` statt rohem `requestUrl`, damit ein stockender Download nicht ewig hängt und Fehlertexte ohne Token ankommen. Ein Status außerhalb 2xx ist eine Antwort (der Kern liest den Status), Netzfehler und Frist werfen. */
import { requestWithTimeout, type RequestWithTimeoutOptions } from "../../../kit-obsidian/request";
import type { HttpPort } from "../core/forge/types";

/** Frist je Anfrage. Release-Dateien sind wenige MB; was nach einer Minute nicht da ist, kommt nicht mehr. */
export const HTTP_TIMEOUT_MS = 60_000;

export function obsidianHttp(opts: Pick<RequestWithTimeoutOptions, "request" | "timers"> = {}): HttpPort {
  return async (req) => {
    const res = await requestWithTimeout({ url: req.url, method: req.method ?? "GET", headers: req.headers }, { ...opts, timeoutMs: HTTP_TIMEOUT_MS });
    if (res.ok) return { status: res.status, text: res.text, arrayBuffer: res.arrayBuffer };
    if (res.kind === "http") return { status: res.status, text: res.text, arrayBuffer: new ArrayBuffer(0) };
    throw new Error(res.message);
  };
}
