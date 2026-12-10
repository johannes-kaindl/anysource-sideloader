// styles.css aus ANYSOURCE_SIDELOADER_CSS erzeugen (Quelle im Kit; die App-CSS trägt SETTING_BODY_HOST_CSS seit 0.145.0 selbst). Nach jedem Neu-Vendoring: `npm run styles`.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import esbuild from "esbuild";

const root = fileURLToPath(new URL("..", import.meta.url));
const out = await esbuild.build({
  stdin: { contents: 'export { ANYSOURCE_SIDELOADER_CSS } from "./src/vendor/kit-app/anysource-sideloader/css";', resolveDir: root, loader: "ts" },
  bundle: true, write: false, format: "esm", platform: "node", logLevel: "warning",
  alias: { obsidian: "./tests/__mocks__/obsidian.ts" },
});
const { ANYSOURCE_SIDELOADER_CSS } = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);
export const STYLES_HEAD = "/* Erzeugt aus ANYSOURCE_SIDELOADER_CSS (obsidian-kit src/apps/anysource-sideloader/css.ts) mit `npm run styles`. Nicht von Hand ändern. Eigene Klassen tragen das Präfix asl-. */\n";
writeFileSync(`${root}styles.css`, STYLES_HEAD + ANYSOURCE_SIDELOADER_CSS);
console.log("styles.css erzeugt");
