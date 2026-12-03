// styles.css aus ANYSOURCE_SIDELOADER_CSS und SETTING_BODY_HOST_CSS erzeugen (Quellen im Kit; die zweite kommt mit dem settings_walker herein und fehlt in der App-CSS von 0.117.0). Nach jedem Neu-Vendoring: `npm run styles`.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import esbuild from "esbuild";

const root = fileURLToPath(new URL("..", import.meta.url));
const out = await esbuild.build({
  stdin: { contents: 'export { ANYSOURCE_SIDELOADER_CSS } from "./src/vendor/kit-app/anysource-sideloader/css"; export { SETTING_BODY_HOST_CSS } from "./src/vendor/kit-obsidian/setting-body-host";', resolveDir: root, loader: "ts" },
  bundle: true, write: false, format: "esm", platform: "node", logLevel: "warning",
  alias: { obsidian: "./tests/__mocks__/obsidian.ts" },
});
const { ANYSOURCE_SIDELOADER_CSS, SETTING_BODY_HOST_CSS } = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);
export const STYLES_HEAD = "/* Erzeugt aus ANYSOURCE_SIDELOADER_CSS (obsidian-kit src/apps/anysource-sideloader/css.ts) und SETTING_BODY_HOST_CSS (src/obsidian/setting-body-host.ts) mit `npm run styles`. Nicht von Hand ändern. Eigene Klassen tragen das Präfix asl-. */\n";
writeFileSync(`${root}styles.css`, STYLES_HEAD + ANYSOURCE_SIDELOADER_CSS + SETTING_BODY_HOST_CSS);
console.log("styles.css erzeugt");
