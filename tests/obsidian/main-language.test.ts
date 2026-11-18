import { afterEach, describe, expect, it, vi } from "vitest";

// Sprachwahl (PROF-OBS-07): `onload` setzt die Sprache aus `getLanguage()` zuerst, danach tragen die Befehle den Namen der Sprache.
const language = vi.hoisted(() => ({ value: "en" as string | Error }));
vi.mock("obsidian", async (orig) => ({
  ...(await orig<typeof import("obsidian")>()),
  getLanguage: () => {
    if (language.value instanceof Error) throw language.value;
    return language.value;
  },
}));

import AnySourceSideloaderPlugin from "../../src/main";
import { setLang } from "../../src/vendor/code-kit/i18n";

async function geladen(): Promise<{ commands: { id: string; name: string }[] }> {
  const app = { workspace: { onLayoutReady: () => undefined }, secretStorage: undefined, vault: { configDir: ".obsidian" } };
  const plugin = new AnySourceSideloaderPlugin(app as never, { id: "anysource-sideloader" } as never);
  await plugin.onload();
  return plugin as never;
}

describe("Sprachwahl beim Laden", () => {
  afterEach(() => setLang("en"));
  const namen = (p: { commands: { id: string; name: string }[] }) => Object.fromEntries(p.commands.map((c) => [c.id, c.name]));

  it("Obsidian auf Deutsch: die drei Befehle heißen deutsch, die Ids bleiben", async () => {
    language.value = "de";
    expect(namen(await geladen())).toEqual({
      "open-store": "Einstellungen öffnen",
      "check-updates": "Auf Updates prüfen",
      "install-from-url": "Plugin von URL installieren…",
    });
  });

  it("regionale Variante de-AT zählt als Deutsch", async () => {
    language.value = "de-AT";
    expect((await geladen()).commands.map((c) => c.name)).toContain("Einstellungen öffnen");
  });

  it("jede andere Sprache fällt auf Englisch", async () => {
    language.value = "fr";
    expect(namen(await geladen())).toEqual({
      "open-store": "Open settings",
      "check-updates": "Check for updates",
      "install-from-url": "Install plugin from URL…",
    });
  });

  it("scheitert die Abfrage, gilt Englisch", async () => {
    language.value = new Error("kein getLanguage");
    expect(namen(await geladen())["open-store"]).toBe("Open settings");
  });
});
