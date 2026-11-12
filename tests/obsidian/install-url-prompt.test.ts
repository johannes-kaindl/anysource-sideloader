import { beforeEach, describe, expect, it, vi } from "vitest";

const promptMock = vi.hoisted(() => vi.fn<(app: unknown, opts: { title: string; message?: string | string[]; placeholder?: string; okLabel?: string; cancelLabel?: string; validate?: (v: string) => string | null }) => Promise<string | null>>());
vi.mock("../../src/vendor/kit-obsidian/prompt-text", () => ({ promptText: promptMock }));

import { askInstallUrl } from "../../src/obsidian/flows";
import { STRINGS } from "../../src/i18n/strings";

beforeEach(() => promptMock.mockReset());

describe("askInstallUrl — Kit-Dialog statt eigenem Modal", () => {
  it("beschriftet den Dialog aus STRINGS und reicht die Antwort durch", async () => {
    promptMock.mockResolvedValue("https://github.com/o/r");
    expect(await askInstallUrl({} as never)).toBe("https://github.com/o/r");
    const opts = promptMock.mock.calls[0]![1];
    expect(opts.title).toBe(STRINGS.installUrl.title);
    expect(opts.placeholder).toBe(STRINGS.installUrl.placeholder);
    expect(opts.okLabel).toBe(STRINGS.confirm.install);
    expect(opts.cancelLabel).toBe(STRINGS.confirm.cancel);
  });
  it("Abbruch liefert null", async () => {
    promptMock.mockResolvedValue(null);
    expect(await askInstallUrl({} as never)).toBeNull();
  });
  it("validate meldet im Dialog, was die Erkennung sonst nach dem Schließen als Notice sagte", async () => {
    promptMock.mockResolvedValue(null);
    await askInstallUrl({} as never);
    const validate = promptMock.mock.calls[0]![1].validate!;
    for (const bad of ["kein url", "ftp://github.com/o/r", "https://github.com/nur-owner", "javascript:alert(1)"]) {
      expect(validate(bad)).toBe(STRINGS.notices.invalidSource);
    }
    for (const good of ["https://github.com/o/r", "http://127.0.0.1:3000/o/r.git", "https://git.example.com/o/r/"]) {
      expect(validate(good)).toBeNull();
    }
  });
});
