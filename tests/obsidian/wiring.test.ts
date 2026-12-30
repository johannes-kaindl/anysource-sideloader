import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Plugin } from "obsidian";
import { runCli } from "../vendor/kit/obsidian-mock";
import AnySourceSideloaderPlugin from "../../src/main";
import { ANYSOURCE_SIDELOADER_CSS } from "../../src/vendor/kit-app/anysource-sideloader/css";
import { SETTING_BODY_HOST_CSS } from "../../src/vendor/kit-obsidian/setting-body-host";
import { DEFAULT_CATALOG_URL } from "../../src/vendor/kit-app/anysource-sideloader/core/settings";
import { validateCliEnvelope, validateCliStatus } from "../../src/vendor/code-kit/cli-contract";

// Ein Vault ohne Einstellungsdatei: der Start-Schutz des Kits fragt den Ordner, ehe er mit Vorgaben startet.
const leereApp = () => ({
  workspace: { onLayoutReady: () => undefined },
  secretStorage: undefined,
  vault: {
    configDir: ".obsidian",
    adapter: {
      list: async () => ({ files: [] as string[], folders: [] as string[] }),
      stat: async () => null,
      read: async () => { throw new Error("ENOENT"); },
    },
  },
});

// Die Fachtests laufen im Kit (`tests/apps/anysource-sideloader/`). Hier steht nur, was das Plugin selbst verdrahtet und zusagt.
describe("Verdrahtung", () => {
  it("onload hängt die App ein: drei Befehle mit unveränderten Ids, ein Einstellungs-Tab", async () => {
    const app = leereApp();
    const plugin = new AnySourceSideloaderPlugin(app as never, { id: "anysource-sideloader" } as never);
    await plugin.onload();
    const p = plugin as unknown as Plugin & { commands: { id: string }[]; settingTabs: unknown[] };
    expect(p.commands.map((c) => c.id)).toEqual(["open-store", "check-updates", "install-from-url"]);
    expect(p.settingTabs).toHaveLength(1);
    expect(plugin.controller?.settings.catalogs).toEqual([DEFAULT_CATALOG_URL]);
  });

  it("onload meldet die Befehle am Obsidian-CLI ohne Mangel an, jede Aktion antwortet im Vertrag", async () => {
    const app = leereApp();
    const plugin = new AnySourceSideloaderPlugin(app as never, { id: "anysource-sideloader", version: "0.0.0" } as never);
    await plugin.onload();
    expect(plugin.controller?.cli.defects).toEqual([]);
    expect(validateCliStatus(JSON.parse(await runCli(plugin, "anysource-sideloader:status", { format: "json" })))).toEqual([]);
    // Ohne verfolgtes Plugin: die zwei Sammel-Aktionen antworten ruhig, die zwei mit Pflicht-ID nennen den fehlenden Parameter.
    for (const [action, ok] of [["list", true], ["outdated", true], ["release-notes", false], ["preview-update", false]] as const) {
      const answer = JSON.parse(await runCli(plugin, `anysource-sideloader:${action}`, { format: "json" })) as { ok: boolean };
      expect(validateCliEnvelope(answer), action).toEqual([]);
      expect(answer.ok, action).toBe(ok);
    }
  });

  it("styles.css trägt ANYSOURCE_SIDELOADER_CSS wortgleich, SETTING_BODY_HOST_CSS genau einmal darin (sonst `npm run styles`)", () => {
    const css = readFileSync("styles.css", "utf8");
    expect(css.slice(css.indexOf("\n") + 1)).toBe(ANYSOURCE_SIDELOADER_CSS);
    expect(css.split(SETTING_BODY_HOST_CSS.trim()).length - 1).toBe(1);
  });

  it.each(["README.md", "README.de.md"])("%s nennt genau die Katalog-URL, die die App vorabonniert", (name) => {
    const found = [...new Set(readFileSync(name, "utf8").match(/https:\/\/git\.jkaindl\.de\/\S+?\/raw\/branch\/\S+?\/catalog\.json/g) ?? [])];
    // Gegenprobe: ohne diese Zeile hielte eine umformulierte README den Test grün (CORE-TEST-16).
    expect(found.length).toBeGreaterThan(0);
    expect(found).toEqual([DEFAULT_CATALOG_URL]);
  });
});
