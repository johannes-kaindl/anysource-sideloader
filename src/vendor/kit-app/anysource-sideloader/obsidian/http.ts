// vendored from obsidian-kit@0.157.0, src/apps/anysource-sideloader/obsidian/http.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** `HttpPort` des Kerns über das Kit: `requestWithTimeout` statt rohem `requestUrl`, damit ein stockender Download nicht ewig hängt und Fehlertexte ohne Token ankommen. Ein Status außerhalb 2xx ist eine Antwort (der Kern liest den Status), Netzfehler und Frist werfen. */
import { requestWithTimeout, type RequestWithTimeoutOptions } from "../../../kit-obsidian/request";
import type { HttpPort } from "../core/forge/types";
import { mayCarryCredentials } from "../../../code-kit/loopback";
import { appError } from "../strings";

/** Frist je Anfrage. Release-Dateien sind wenige MB; was nach einer Minute nicht da ist, kommt nicht mehr. */
export const HTTP_TIMEOUT_MS = 60_000;

export function obsidianHttp({ insecureHosts, ...opts }: Pick<RequestWithTimeoutOptions, "request" | "timers"> & {
  /** Hosts (`host:port`), an die der Nutzer den Token auch über unverschlüsseltes http schicken lässt. */
  insecureHosts?: () => readonly string[];
} = {}): HttpPort {
  return async (req) => {
    // Die eine Stelle, durch die jede Anfrage geht: hier endet ein Token, der sonst im Klartext ins Netz ginge.
    if (req.headers?.["Authorization"] !== undefined) {
      const host = URL.canParse(req.url) ? new URL(req.url).host : "";
      if (!mayCarryCredentials(req.url, insecureHosts?.().includes(host) === true)) throw appError("errors.insecureToken", host);
    }
    const res = await requestWithTimeout({ url: req.url, method: req.method ?? "GET", headers: req.headers }, { ...opts, timeoutMs: HTTP_TIMEOUT_MS });
    if (res.ok) return { status: res.status, text: res.text, arrayBuffer: res.arrayBuffer };
    if (res.kind === "http") return { status: res.status, text: res.text, arrayBuffer: new ArrayBuffer(0) };
    throw new Error(res.message);
  };
}
