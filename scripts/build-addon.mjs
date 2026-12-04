// Builds dist/MarginCall.mnaddon: LZString + addon/addon.js, version synced from manifest.json
import fs from "fs";
import { execFileSync } from "child_process";
const version = JSON.parse(fs.readFileSync("manifest.json", "utf8")).version;
const out = "dist/addon";
fs.rmSync("dist", { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const lz = fs.readFileSync("node_modules/lz-string/libs/lz-string.min.js", "utf8");
fs.writeFileSync(`${out}/main.js`, lz + "\n" + fs.readFileSync("addon/addon.js", "utf8"));
const meta = JSON.parse(fs.readFileSync("addon/mnaddon.json", "utf8"));
meta.version = version;
fs.writeFileSync(`${out}/mnaddon.json`, JSON.stringify(meta, null, 2) + "\n");
fs.copyFileSync("addon/logo.png", `${out}/logo.png`);
execFileSync("zip", ["-q", "-X", "../MarginCall.mnaddon", "main.js", "mnaddon.json", "logo.png"], { cwd: out });
console.log(`Built dist/MarginCall.mnaddon (v${version})`);
