import { beforeEach, describe, expect, it, vi } from "vitest";

// Der Link-Waechter braucht ein echtes DOM (MutationObserver); sein Verhalten ist im Kit und am laufenden Obsidian gemessen.
// Hier zaehlt, WAS an ihn geht: der neutralisierte Text, mit der Vorgabe (ohne `allowObsidianLinks`).
const { render } = vi.hoisted(() => ({ render: vi.fn(async () => {}) }));
vi.mock("../../src/vendor/kit-obsidian/dom-guard", () => ({ renderMarkdownGuarded: render }));
vi.mock("obsidian", async (orig) => {
  const m = await orig<typeof import("obsidian")>();
  return {
    ...m,
    Component: class {
      load(): void {}
      unload(): void {}
    },
  };
});

import { App } from "obsidian";
import { ReleaseNotesModal } from "../../src/obsidian/release-notes-modal";
import { pruefeLinear } from "../vendor/kit/linear-probe";

// Release-Notes kommen aus dem Katalog, also von Fremden. Ein ```dataviewjs-Fence im Text
// wuerde von Dataview im Modal AUSGEFUEHRT; deshalb geht der Text neutralisiert zum Renderer.
describe("ReleaseNotesModal — fremder Text wird neutralisiert", () => {
  beforeEach(() => render.mockClear());

  it("uebergibt keinen Fence und kein '<' an den Renderer", () => {
    const modal = new ReleaseNotesModal(new App(), "Notes", [
      { version: "1.0.0", notes: "Fix\n\n```dataviewjs\ndv.paragraph(app.vault.getName())\n```\n\n<script>x</script>" },
    ]);
    modal.onOpen();
    expect(render).toHaveBeenCalledTimes(1);
    const text = String((render.mock.calls[0] as unknown[])[1]);
    expect(text).not.toContain("```");
    expect(text).toContain("ˋˋˋdataviewjs");
    expect(text).not.toContain("<");
    // Die eigene Struktur bleibt: Versions-Ueberschrift.
    expect(text).toMatch(/^## 1\.0\.0/);
    // Keine Lockerung des Waechters: `obsidian://`-Links aus dem Katalog bleiben gekappt.
    expect((render.mock.calls[0] as unknown[])[5]).toBeUndefined();
  });

  it("bleibt bei wachsendem '![' linear (ReDoS)", () => {
    // Messung statt absoluter Zeitgrenze: eine feste Grenze kippt unter Last (7 s bei Load ~320), der Quotient nicht.
    // Eingabe: "![" läuft den teuren Pfad an, ohne dass ein Bild zustande kommt (CORE-TEST-26 a).
    const r = pruefeLinear(
      (notes: string) => new ReleaseNotesModal(new App(), "Notes", [{ version: "1.0.0", notes }]).onOpen(),
      (n) => "![".repeat(n),
    );
    expect(r.linear, r.message).toBe(true);
  });
});
