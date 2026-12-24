// vendored from obsidian-kit@0.164.3, src/apps/anysource-sideloader/css.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Das Stylesheet des Sideloaders (Präfix `asl-`, nur Theme-Variablen). Das Plugin kopiert `ANYSOURCE_SIDELOADER_CSS` in seine `styles.css`; die eigenen Regeln stehen als Literal, die Kit-Blöcke werden zusammengesetzt statt abgeschrieben. */
import { MODAL_TITLE_CSS } from "../../kit-obsidian/confirm";
import { NAMED_LIST_SETTINGS_CSS } from "../../kit-obsidian/named-list-settings";
import { PROMPT_TEXT_CSS } from "../../kit-obsidian/prompt-text";
import { SETTING_BODY_HOST_CSS } from "../../kit-obsidian/setting-body-host";
import { SETTING_STATUS_CSS } from "../../kit-obsidian/setting-status";
import { SETTINGS_OVERVIEW_CSS } from "../../kit-obsidian/settings-overview";
import { STATUS_INDICATOR_CSS } from "../../kit-obsidian/status-indicator";

export const SIDELOADER_OWN_CSS = `/* Installation und Updates leben im Einstellungs-Tab; Layout und Typografie liefert Obsidians Setting-API. */
/* Der Text bricht nicht um: sonst steht das Symbol abgesetzt neben einem zweizeiligen Text (Katalog-Zeile „Installed … — not tracked“). */
.asl-status .okit-status-label { white-space: nowrap; }
/* Traeger an der Pruef-Zeile: haelt die Breite nicht, wenn er leer ist. */
.asl-check-status:not(:empty) { margin-right: var(--size-4-2); }

/* Zeilen mit Status und Knöpfen (Updates, Installierte, Katalog, Suche) am Telefon: die Bedienung bekommt eine eigene Reihe und bricht um,
   statt über den Rand zu ragen (Vorbild .okit-model-row im Kit; ohne dies bei 402 px Breite 421 px rechter Knopfrand). */
.is-mobile .asl-row.setting-item { flex-wrap: wrap; }
.is-mobile .asl-row.setting-item .setting-item-info { flex: 1 1 100%; }
.is-mobile .asl-row.setting-item .setting-item-control { flex: 1 1 100%; flex-wrap: wrap; justify-content: flex-end; gap: var(--size-4-2); }
.is-mobile .asl-row .okit-status-label { white-space: normal; }
.is-mobile .asl-row .search-input-container { flex: 1 1 100%; }

.asl-release-notes-empty { color: var(--text-muted); }
/* Der Link-Waechter nimmt nur das Ziel: was kein href mehr hat, sieht aus wie Text (Regel wie .okit-stream-body im Kit). */
.asl-release-notes a:not([href]) { color: inherit; text-decoration: none; cursor: inherit; }

/* Empty-State / Hinweiszeile (UI-STANDARD §8): in den Einstellungen eine Setting-Zeile ohne Namen, ohne diese Regel unsichtbar. */
.setting-item.asl-empty { border-top: none; padding-top: 0; }
.setting-item.asl-empty .setting-item-description { color: var(--text-muted); }`;

export const ANYSOURCE_SIDELOADER_CSS: string = [
  MODAL_TITLE_CSS.trim(),
  "/* Status-Indikator (Kit: STATUS_INDICATOR_CSS). */",
  STATUS_INDICATOR_CSS.trim(),
  "/* Meldung unter dem Token-Feld (Kit: SETTING_STATUS_CSS). */",
  SETTING_STATUS_CSS.trim(),
  "/* Einstellungs-Übersicht: Bereiche, Warnzeile (Kit: SETTINGS_OVERVIEW_CSS). */",
  SETTINGS_OVERVIEW_CSS.trim(),
  "/* Katalog-Liste: Zeile je Katalog, Bearbeiten im Fenster (Kit: NAMED_LIST_SETTINGS_CSS). */",
  NAMED_LIST_SETTINGS_CSS.trim(),
  SIDELOADER_OWN_CSS.trim(),
  "/* Dialog „Install plugin from URL“ (Kit: PROMPT_TEXT_CSS). */",
  PROMPT_TEXT_CSS.trim(),
  // Die App ruft `settingBodyHost` nicht selbst; der `settings_walker` bringt es mit, und der CSS-Wächter eines Konsumenten verlangt die Regel.
  "/* Kit: SETTING_BODY_HOST_CSS (src/obsidian/setting-body-host.ts). */",
  SETTING_BODY_HOST_CSS.trim(),
].join("\n") + "\n";
