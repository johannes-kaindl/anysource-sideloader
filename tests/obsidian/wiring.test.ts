import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Plugin } from "obsidian";
import AnySourceSideloaderPlugin from "../../src/main";
import { ANYSOURCE_SIDELOADER_CSS } from "../../src/vendor/kit-app/anysource-sideloader/css";
import { SETTING_BODY_HOST_CSS } from "../../src/vendor/kit-obsidian/setting-body-host";
import { DEFAULT_CATALOG_URL } from "../../src/vendor/kit-app/anysource-sideloader/core/settings";

// Die Fachtests laufen im Kit (`tests/apps/anysource-sideloader/`). Hier steht nur, was das Plugin selbst verdrahtet und zusagt.
describe("Verdrahtung", () => {
  it("onload hängt die App ein: drei Befehle mit unveränderten Ids, ein Einstellungs-Tab", async () => {
    const app = { workspace: { onLayoutReady: () => undefined }, secretStorage: undefined, vault: { configDir: ".obsidian" } };
    const plugin = new AnySourceSideloaderPlugin(app as never, { id: "anysource-sideloader" } as never);
    await plugin.onload();
    const p = plugin as unknown as Plugin & { commands: { id: string }[]; settingTabs: unknown[] };
    expect(p.commands.map((c) => c.id)).toEqual(["open-store", "check-updates", "install-from-url"]);
    expect(p.settingTabs).toHaveLength(1);
    expect(plugin.controller?.settings.catalogs).toEqual([DEFAULT_CATALOG_URL]);
  });

  it("styles.css trägt ANYSOURCE_SIDELOADER_CSS und SETTING_BODY_HOST_CSS wortgleich (sonst `npm run styles`)", () => {
    const css = readFileSync("styles.css", "utf8");
    expect(css.slice(css.indexOf("\n") + 1)).toBe(ANYSOURCE_SIDELOADER_CSS + SETTING_BODY_HOST_CSS);
  });

  it.each(["README.md", "README.de.md"])("%s nennt genau die Katalog-URL, die die App vorabonniert", (name) => {
    const found = [...new Set(readFileSync(name, "utf8").match(/https:\/\/git\.jkaindl\.de\/\S+?\/raw\/branch\/\S+?\/catalog\.json/g) ?? [])];
    // Gegenprobe: ohne diese Zeile hielte eine umformulierte README den Test grün (CORE-TEST-16).
    expect(found.length).toBeGreaterThan(0);
    expect(found).toEqual([DEFAULT_CATALOG_URL]);
  });
});
