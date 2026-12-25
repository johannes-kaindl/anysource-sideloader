// vendored from obsidian-kit@0.168.0, src/apps/anysource-sideloader/obsidian/consent.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/**
 * Mobil folgt `requestUrl` Weiterleitungen selbst und kann den Zugriffstoken an einen fremden Host mitnehmen. Ohne Einwilligung geht dort
 * kein Token hinaus. Der Nutzer kann sie je Host befristet erteilen: Dauer wählen, „Yes“ oder „Ja“ tippen. Die Einwilligung liegt je Gerät
 * und Vault lokal (`device-store`, nie in `data.json`, reist also nicht per Sync) und läuft ab.
 */
import type { App } from "obsidian";
import { askChoice } from "../../../kit-obsidian/choice-modal";
import { createDeviceStore, deviceJson, type DeviceStorageApp } from "../../../kit-obsidian/device-store";
import { promptText } from "../../../kit-obsidian/prompt-text";
import { isRecord } from "../../../code-kit/is-record";
import { t } from "../strings";

const HOUR_MS = 3_600_000;
/** Wählbare Dauern in Stunden; die Vorgabe (Hauptknopf) ist ein Tag. */
export const CONSENT_HOURS = [1, 24, 168] as const;
export type ConsentHours = (typeof CONSENT_HOURS)[number];
export const DEFAULT_CONSENT_HOURS: ConsentHours = 24;
const LONGEST_MS = Math.max(...CONSENT_HOURS) * HOUR_MS;
const CONSENT_WORDS = new Set(["yes", "ja"]);

/** Der Host, unter dem die Einstellungen den Token führen: die GitHub-API fragt mit dem Token von `github.com`. */
export function consentHost(requestHost: string): string {
  const host = requestHost.toLowerCase();
  return host === "api.github.com" ? "github.com" : host;
}

export interface TokenConsent {
  /** Bis wann die Einwilligung für diesen Host gilt, sonst `null` (nie erteilt, abgelaufen oder die Uhr steht vor der Erteilung). */
  until(host: string): number | null;
  /** `false`, wenn sie sich auf diesem Gerät nicht festhalten lässt (dann gilt sie nicht). */
  grant(host: string, hours: ConsentHours): boolean;
  revoke(host: string): void;
}

/** Erteilt und gültig bis; mit dem Zeitpunkt der Erteilung fällt eine zurückgestellte Uhr auf. */
type Grant = { from: number; until: number };
const isGrant = (v: unknown): v is Grant => isRecord(v) && typeof v.from === "number" && typeof v.until === "number";

export function tokenConsent(app: DeviceStorageApp, now: () => number = () => Date.now()): TokenConsent {
  const value = createDeviceStore(app, "anysource-sideloader").value<Record<string, Grant>>("mobile-token-consent", deviceJson<Record<string, Grant>>(
    () => ({}),
    (json) => (isRecord(json) ? Object.fromEntries(Object.entries(json).filter((e): e is [string, Grant] => isGrant(e[1]))) : undefined),
  ));
  return {
    until(host) {
      const grant = value.get()[consentHost(host)];
      if (grant === undefined) return null;
      const at = now();
      return at >= grant.from && at < grant.until && grant.until - grant.from <= LONGEST_MS ? grant.until : null;
    },
    grant(host, hours) {
      const from = now();
      return value.set({ ...value.get(), [consentHost(host)]: { from, until: from + hours * HOUR_MS } }).ok;
    },
    revoke(host) {
      const next = { ...value.get() };
      delete next[consentHost(host)];
      value.set(next);
    },
  };
}

/** Erst die Dauer, dann das getippte Wort; `true` nur, wenn die Einwilligung gespeichert ist. */
export async function askMobileConsent(app: App, host: string, consent: TokenConsent): Promise<boolean> {
  const chosen = await askChoice(app, {
    title: t("consent.title", host),
    message: [t("consent.risk", host), t("consent.howLong")],
    options: CONSENT_HOURS.map((h) => ({ value: String(h), label: t(`consent.hours.${h}`), cta: h === DEFAULT_CONSENT_HOURS })),
    cancelLabel: t("confirm.cancel"),
  });
  const hours = CONSENT_HOURS.find((h) => String(h) === chosen);
  if (hours === undefined) return false;
  const typed = await promptText(app, {
    title: t("consent.title", host),
    message: t("consent.type"),
    okLabel: t("consent.allow"),
    cancelLabel: t("confirm.cancel"),
    validate: (v) => (CONSENT_WORDS.has(v.toLowerCase()) ? null : t("consent.typeWrong")),
  });
  return typed !== null && consent.grant(host, hours);
}
