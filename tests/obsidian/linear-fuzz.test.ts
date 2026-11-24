/**
 * Linearität des Wegs, auf dem fremder Katalogtext ankommt (ReDoS-Konvention, CORE-TEST-26 (b)): der erschöpfende Fuzz `pruefeLinearFuzz` aus dem Kit-Testmodul.
 * Gemessen wird ein Quotient t(50 000)/t(10 000), keine Millisekunden.
 *
 * Geprüft ist `ReleaseNotesModal.onOpen` mit dem Text der Release-Notes (Katalog, also von Fremden): Bildklammern, Linkklammern, dataviewjs-Zaun, Tag-Anfang.
 * Die feste Eingabe (`![` n-mal) steht in `release-notes-modal-render.test.ts`; dieser Test ergänzt sie um alle Einheiten bis drei Alphabet-Einträge.
 * Der Renderer ist wie dort durch einen Zähler ersetzt: gemessen wird die Neutralisierung vor dem Render, nicht Obsidians Markdown-Renderer.
 * Die Gegenprobe (eine absichtlich quadratische Fassung wird rot) steht am Ende dieser Datei.
 */
import { describe, expect, it, vi } from "vitest";

const { render } = vi.hoisted(() => ({ render: vi.fn(async () => {}) }));
vi.mock("obsidian", async (orig) => {
  const m = await orig<typeof import("obsidian")>();
  return {
    ...m,
    MarkdownRenderer: { render },
    Component: class {
      load(): void {}
      unload(): void {}
    },
  };
});

import { App } from "obsidian";
import { ReleaseNotesModal } from "../../src/obsidian/release-notes-modal";
import { pruefeLinearFuzz } from "../vendor/kit/linear-probe";

const FUZZ_MS = 180_000;

/** Befund als lesbarer Text, damit eine rote Zeile ohne Nachlesen verständlich ist (CORE-TEST-14). */
const befund = (r: { verdaechtig: ReadonlyArray<{ message: string }> }): string => r.verdaechtig.map((v) => v.message).join("\n");

describe("ReleaseNotesModal: Text aus dem Katalog", () => {
  it("onOpen: Fuzz über Bild- und Linkklammern, dataviewjs-Zaun und Tag-Anfang", () => {
    const f = pruefeLinearFuzz(
      (notes) => new ReleaseNotesModal(new App(), "Notes", [{ version: "1.0.0", notes }]).onOpen(),
      { alphabet: ["![", "](", ")", "```dataviewjs\n", "```\n", "<"], maxLaenge: 3 },
    );
    expect(f.linear, befund(f)).toBe(true);
    expect(f.gemessen, "der Fuzz hat Eingaben gemessen").toBeGreaterThan(20);
  }, FUZZ_MS);
});

describe("Gegenprobe: der Fuzz kann rot werden (CORE-TEST-01)", () => {
  /** Absichtlich quadratisch: dieselbe Form wie `notes.replace(/\n*$/, …)` auf dem Notes-Text. */
  const quadratisch = (s: string): string => s.replace(/\n*$/, "\n\n");

  it("pruefeLinearFuzz meldet die quadratische Form als Verdacht", () => {
    const f = pruefeLinearFuzz((s) => quadratisch(`Fix\n${s}\nEnde`), { alphabet: ["\n", "x"], maxLaenge: 1, verschachtelt: false });
    expect(f.linear).toBe(false);
    expect(f.verdaechtig.map((v) => v.einheit)).toContain("\n");
  }, FUZZ_MS);
});
