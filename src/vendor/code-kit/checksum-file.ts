// vendored from code-kit@0.131.0, src/ts/pure/checksum-file.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Reading a checksum file (`<sha256>  <name>` per line, the output of `sha256sum` / `shasum -a 256`) and checking bytes against it.
 *
 *  A line is a 64-digit hex sum, white space, an optional `*` (binary mode) and the name; every other line is ignored. The name is
 *  taken as written (`./main.js` is not `main.js`); of two lines with the same name the later one counts. Upper-case sums are read
 *  and stored lower case.
 *
 *  **What this is worth:** a sum that comes from the same place as the file proves an intact transfer, not an honest sender.
 *  **`"absent"` is not `"ok"`:** no file, no line for the name, or an unreadable line — the caller decides whether unchecked bytes
 *  are acceptable.
 *
 *  Origin: obsidian-kit `apps/anysource-sideloader/core/install.ts` `parseChecksums` / `verifyChecksum` (Welle 48). Two differences:
 *  the app read upper-case sums as absent (the file was then installed unchecked), and its pattern `\s+\*?(.+)$` took quadratic time
 *  on a long blank run followed by U+2028. Pure, no I/O, linear. */
import { sha256Hex } from "./sha256";

export type ChecksumVerdict = "ok" | "mismatch" | "absent";

/** Name → lower-case hex sum. */
export function parseChecksums(text: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const head = /^([0-9a-fA-F]{64})\s+/.exec(line);
    if (head === null) continue;
    let name = line.slice(head[0].length);
    if (name.length > 1 && name.startsWith("*")) name = name.slice(1);
    if (name === "" || /[\r\u2028\u2029]/.test(name)) continue;
    map.set(name, (head[1] ?? "").toLowerCase());
  }
  return map;
}

export function verifyChecksum(checksums: ReadonlyMap<string, string> | null, name: string, data: Uint8Array): ChecksumVerdict {
  const expected = checksums?.get(name);
  if (expected === undefined || expected === "") return "absent";
  return sha256Hex(data) === expected.toLowerCase() ? "ok" : "mismatch";
}
