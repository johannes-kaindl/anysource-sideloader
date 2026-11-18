import { afterEach, describe, expect, it } from "vitest";
import { setLang } from "../../src/vendor/code-kit/i18n";
import { STRINGS, t, type StringKey } from "../../src/i18n/strings";

const placeholders = (s: string): string[] => (s.match(/\{\d+\}/g) ?? []).sort();

// PROF-OBS-07: EN kanonisch, DE vollständig; dieselben Schlüssel, dieselben Platzhalter.
describe("strings", () => {
  afterEach(() => setLang("en"));

  it("EN und DE haben dieselben Schlüssel", () => {
    expect(Object.keys(STRINGS.de).sort()).toEqual(Object.keys(STRINGS.en).sort());
  });

  it("kein Wert ist leer", () => {
    for (const lang of ["en", "de"] as const) {
      for (const [key, value] of Object.entries(STRINGS[lang])) expect(value.trim(), `${lang}: ${key}`).not.toBe("");
    }
  });

  it("Platzhalter stimmen zwischen EN und DE überein", () => {
    for (const [key, en] of Object.entries(STRINGS.en)) {
      expect(placeholders(STRINGS.de[key as StringKey]), key).toEqual(placeholders(en));
    }
  });

  it("jede Zählform .one hat ein .many in beiden Sprachen", () => {
    for (const lang of ["en", "de"] as const) {
      for (const key of Object.keys(STRINGS[lang])) {
        if (key.endsWith(".one")) expect(STRINGS[lang], `${lang}: ${key}`).toHaveProperty([key.replace(/\.one$/, ".many")]);
      }
    }
  });

  it("Platzhalter sind lückenlos positional und jeder Text füllt sich vollständig (EN und DE)", () => {
    for (const lang of ["en", "de"] as const) {
      setLang(lang);
      for (const [key, raw] of Object.entries(STRINGS[lang])) {
        const idx = (raw.match(/\{(\d+)\}/g) ?? []).map((m) => Number(m.slice(1, -1)));
        const count = idx.length === 0 ? 0 : Math.max(...idx) + 1;
        expect([...new Set(idx)].sort(), `${lang}: ${key}`).toEqual(Array.from({ length: count }, (_, i) => i));
        expect(t(key as StringKey, ...Array.from({ length: count }, (_, i) => `v${i}`)), `${lang}: ${key}`).not.toMatch(/\{\d+\}/);
      }
    }
  });

  it("EN enthält keine deutschen Wörter (Fehler der Quellen werden in der Doku wörtlich zitiert)", () => {
    for (const [key, text] of Object.entries(STRINGS.en)) {
      expect(text, key).not.toMatch(/\b(fuer|fehlgeschlagen|fehlt|nicht|ungueltig\w*|kein\w*|Katalog|Antwort)\b/);
    }
  });

  it("DE nutzt echte Umlaute, keine ASCII-Ersatzschreibung", () => {
    const ascii = /\b(fuer|ueber|waehl|Aender|Loesch|koenn|gross|Groess|Schluessel|Bestaetig|laeuft|gemaess|waere|Ueber|pruef|Pruef|fuege|Kataloge? loesch)/i;
    for (const [key, de] of Object.entries(STRINGS.de)) expect(de, key).not.toMatch(ascii);
  });

  it("t fällt auf EN zurück und ersetzt positionale Platzhalter", () => {
    expect(t("confirm.install")).toBe("Install");
    expect(t("notices.installed", "Demo", "1.0.0")).toBe("Installed Demo 1.0.0.");
    setLang("de");
    expect(t("confirm.install")).toBe("Installieren");
    expect(t("notices.installed", "Demo", "1.0.0")).toBe("Demo 1.0.0 installiert.");
  });

  it("Argumente dürfen in DE in anderer Reihenfolge stehen als in EN", () => {
    expect(t("confirm.idChanged", "alt", "neu")).toContain('"neu" instead of "alt"');
    setLang("de");
    expect(t("confirm.idChanged", "alt", "neu")).toContain("„neu“ statt „alt“");
  });

  it("Befehlsnamen folgen UI-STANDARD §11: ohne Plugin-Namen, Dialog-Befehl endet auf „…“", () => {
    for (const lang of ["en", "de"] as const) {
      for (const key of ["cmd.openStore", "cmd.checkUpdates", "cmd.installFromUrl"] as const) {
        expect(STRINGS[lang][key], `${lang}: ${key}`).not.toMatch(/sideloader/i);
      }
      expect(STRINGS[lang]["cmd.installFromUrl"].endsWith("…"), lang).toBe(true);
      expect(STRINGS[lang]["cmd.openStore"].endsWith("…"), lang).toBe(false);
    }
  });
});

// Die Fehler der Quellen erscheinen als Notice und werden in der Doku zitiert: in EN wörtlich stabil.
describe("errors", () => {
  afterEach(() => setLang("en"));

  it("nennt URL und Status in der Download-Meldung (EN)", () => {
    expect(t("errors.downloadFailedAt", "manifest.json", "https://e/m", 404)).toBe("Download failed for manifest.json (https://e/m): HTTP 404");
    expect(t("errors.downloadFailed", "styles.css", 500)).toBe("Download failed for styles.css: HTTP 500");
  });

  it("Download-Meldung in DE", () => {
    setLang("de");
    expect(t("errors.downloadFailedAt", t("errors.what.githubRelease"), "https://e/r", 404)).toBe("Download von GitHub-Release (https://e/r) fehlgeschlagen: HTTP 404");
  });
});
