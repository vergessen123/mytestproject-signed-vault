import { build } from "esbuild";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");

await build({
  entryPoints: [path.join(projectRoot, "src/client/app.js")],
  outfile: path.join(projectRoot, "public/app.bundle.js"),
  bundle: true,
  format: "esm",
  platform: "browser",
  target: ["es2022"],
  sourcemap: true,
  minify: false,
  legalComments: "none"
});

console.log("[frontend] bundle generated: public/app.bundle.js");
