// vendored from obsidian-kit@0.161.0, src/apps/anysource-sideloader/obsidian/http.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** `HttpPort` des Kerns über das Kit: `requestWithTimeout` statt rohem `requestUrl`, damit ein stockender Download nicht ewig hängt und Fehlertexte ohne Token ankommen. Ein Status außerhalb 2xx ist eine Antwort (der Kern liest den Status), Netzfehler und Frist werfen. */
import { Platform } from "obsidian";
import { createSafeRedirectRequest, hasCredentials } from "../../../kit-obsidian/safe-redirect-request";
import { requestWithTimeout, type RequestWithTimeoutOptions } from "../../../kit-obsidian/request";
import type { HttpPort } from "../../../code-kit/forge";
import { mayCarryCredentials } from "../../../code-kit/loopback";
import { allowsInsecureHttp } from "../../../kit/insecure-hosts";
import { appError } from "../strings";

/** Frist je Anfrage. Release-Dateien sind wenige MB; was nach einer Minute nicht da ist, kommt nicht mehr. */
export const HTTP_TIMEOUT_MS = 60_000;

export function obsidianHttp({ insecureHosts, ...opts }: Pick<RequestWithTimeoutOptions, "request" | "timers"> & {
  /** Hosts (`host:port`), an die der Nutzer den Token auch über unverschlüsseltes http schicken lässt. */
  insecureHosts?: () => readonly string[];
} = {}): HttpPort {
  // Der Token geht an Forge und Katalog; `requestUrl` reicht ihn bei einer Weiterleitung auf einen fremden Ursprung weiter (GitHub-Asset auf
  // Objektspeicher, Gitea mit SERVE_DIRECT). Der Port des Kits lässt ihn dort weg und weist den Abstieg auf http ab.
  const request = opts.request ?? createSafeRedirectRequest();
  return async (req) => {
    // Die eine Stelle, durch die jede Anfrage geht: hier endet ein Token, der sonst im Klartext ins Netz ginge.
    if (hasCredentials({ url: req.url, headers: req.headers })) {
      const host = URL.canParse(req.url) ? new URL(req.url).host : "";
      if (!mayCarryCredentials(req.url, allowsInsecureHttp(req.url, insecureHosts?.() ?? []))) throw appError("errors.insecureToken", host);
      // GitLab trägt den Token als PRIVATE-TOKEN. Ohne Node (mobil) folgt `requestUrl` Weiterleitungen selbst und kann ihn an einen
      // fremden Host mitnehmen; bis das am Gerät gemessen ist, geht er dort nicht hinaus (Review Welle 49).
      if (req.headers?.["PRIVATE-TOKEN"] !== undefined && !Platform.isDesktopApp) throw appError("errors.gitlabTokenMobile", host);
    }
    const res = await requestWithTimeout({ url: req.url, method: req.method ?? "GET", headers: req.headers }, { ...opts, request, timeoutMs: HTTP_TIMEOUT_MS });
    if (res.ok) return { status: res.status, text: res.text, arrayBuffer: res.arrayBuffer };
    if (res.kind === "http") return { status: res.status, text: res.text, arrayBuffer: new ArrayBuffer(0) };
    throw new Error(res.message);
  };
}
