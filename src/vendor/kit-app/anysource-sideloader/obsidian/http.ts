// vendored from obsidian-kit@0.164.3, src/apps/anysource-sideloader/obsidian/http.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** `HttpPort` des Kerns über das Kit: `requestWithTimeout` statt rohem `requestUrl`, damit ein stockender Download nicht ewig hängt und Fehlertexte ohne Token ankommen. Ein Status außerhalb 2xx ist eine Antwort (der Kern liest den Status), Netzfehler und Frist werfen. */
import { Platform } from "obsidian";
import { createSafeRedirectRequest, hasCredentials } from "../../../kit-obsidian/safe-redirect-request";
import { requestWithTimeout, type RequestFailure, type RequestWithTimeoutOptions } from "../../../kit-obsidian/request";
import type { HttpPort } from "../../../code-kit/forge";
import { mayCarryCredentials } from "../../../code-kit/loopback";
import { allowsInsecureHttp } from "../../../kit/insecure-hosts";
import { appError } from "../strings";
import { consentHost } from "./consent";

/** Frist je Anfrage. Release-Dateien sind wenige MB; was nach einer Minute nicht da ist, kommt nicht mehr. */
export const HTTP_TIMEOUT_MS = 60_000;

/** Die Fehler des Kit-Ports (`TransportError`-Code bzw. Frist) in der Sprache der App; alles andere bleibt, wie es ist. */
function translated(res: RequestFailure): Error {
  const [first, second] = res.args ?? [];
  if (res.kind === "timeout") return appError("errors.timeout", HTTP_TIMEOUT_MS);
  switch (res.code) {
    case "desktop-required": return appError("errors.noSafeTransport");
    case "redirect-limit": return appError("errors.redirectLoop", Number(first));
    case "redirect-downgrade": return appError("errors.redirectDowngrade");
    case "redirect-unusable": return appError("errors.redirectUnusable");
    case "certificate": return appError("errors.certificate", String(first), String(second));
    case "no-answer": return appError("errors.timeout", Number(first));
    default: return new Error(res.message);
  }
}

export function obsidianHttp({ insecureHosts, mobileConsent, ...opts }: Pick<RequestWithTimeoutOptions, "request" | "timers"> & {
  /** Hosts (`host:port`), an die der Nutzer den Token auch über unverschlüsseltes http schicken lässt. */
  insecureHosts?: () => readonly string[];
  /** Hat der Nutzer für diesen Host (wie in den Einstellungen) die befristete Einwilligung erteilt? Fragt nur mobil. */
  mobileConsent?: (host: string) => boolean;
} = {}): HttpPort {
  // Der Token geht an Forge und Katalog; `requestUrl` reicht ihn bei einer Weiterleitung auf einen fremden Ursprung weiter (GitHub-Asset auf
  // Objektspeicher, Gitea mit SERVE_DIRECT). Der Port des Kits lässt ihn dort weg und weist den Abstieg auf http ab.
  // Am Desktop fällt eine Anfrage mit Token ohne Node-Module geschlossen aus; mobil (nur mit Einwilligung) bleibt `requestUrl`.
  const request = opts.request ?? createSafeRedirectRequest({ withoutNode: Platform.isDesktopApp ? "refuse" : "plain" });
  return async (req) => {
    // Die eine Stelle, durch die jede Anfrage geht: hier endet ein Token, der sonst im Klartext ins Netz ginge.
    let headers = req.headers;
    let withheld: string | null = null;
    if (hasCredentials({ url: req.url, headers: req.headers })) {
      const parsed = URL.canParse(req.url) ? new URL(req.url) : null;
      const host = parsed?.host ?? "";
      // Ohne Node (mobil) folgt `requestUrl` Weiterleitungen selbst und kann den Token (`Authorization` wie `PRIVATE-TOKEN`) an einen
      // fremden Host mitnehmen. Ohne befristete Einwilligung (`consent.ts`) geht die Anfrage dort ohne Zugangs-Kopfzeilen hinaus, damit
      // Öffentliches erreichbar bleibt; Zugangsdaten in der Adresse lassen sich nicht abtrennen.
      if (!Platform.isDesktopApp && !(mobileConsent?.(consentHost(host)) ?? false)) {
        withheld = consentHost(host);
        if (parsed === null || parsed.username !== "" || parsed.password !== "") throw appError("errors.tokenMobile", withheld);
        headers = Object.fromEntries(Object.entries(req.headers ?? {}).filter(([name, value]) => !hasCredentials({ url: req.url, headers: { [name]: value } })));
      } else if (!mayCarryCredentials(req.url, allowsInsecureHttp(req.url, insecureHosts?.() ?? []))) throw appError("errors.insecureToken", host);
    }
    const res = await requestWithTimeout({ url: req.url, method: req.method ?? "GET", headers }, { ...opts, request, timeoutMs: HTTP_TIMEOUT_MS });
    // So lehnt eine Forge ab, was ohne Token nicht zu sehen ist.
    if (withheld !== null && !res.ok && res.kind === "http" && [401, 403, 404].includes(res.status)) throw appError("errors.tokenMobile", withheld);
    if (res.ok) return { status: res.status, text: res.text, arrayBuffer: res.arrayBuffer };
    if (res.kind === "http") return { status: res.status, text: res.text, arrayBuffer: new ArrayBuffer(0) };
    throw translated(res);
  };
}
