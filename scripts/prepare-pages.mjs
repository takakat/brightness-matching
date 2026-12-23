import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");
const outputRoot = path.join(projectRoot, "dist", "pages");

const filesToCopy = [
  ".nojekyll",
  "app.js",
  "index.html",
  "runtime-config.js",
  "styles.css",
  "vendor/jspsych-8.2.1-plugins-2.1.0.js",
  "vendor/jspsych-8.2.1.css",
  "vendor/NOTICE.txt",
];

const directoriesToCopy = [
  "assets",
  "config",
  "logic",
  "pages",
];

async function resetOutputDirectory() {
  await fs.rm(outputRoot, { recursive: true, force: true });
  await fs.mkdir(outputRoot, { recursive: true });
}

async function copyFile(relativePath) {
  const sourcePath = path.join(projectRoot, relativePath);
  const destinationPath = path.join(outputRoot, relativePath);

  await fs.mkdir(path.dirname(destinationPath), { recursive: true });
  await fs.copyFile(sourcePath, destinationPath);
}

async function includePublicFile(source) {
  const stat = await fs.lstat(source);
  if (stat.isSymbolicLink()) throw new Error("Links are not allowed in the public build");
  if (stat.isDirectory()) return true;
  const name = path.relative(projectRoot, source).split(path.sep).join("/");
  if (!/^(?:(?:config|logic|pages)\/[\w-]+\.js|assets\/[\w/-]+\.jpg|config\/invitations\.json)$/.test(name)) {
    throw new Error("Unrecognized file in public directory. Check the build inputs.");
  }
  return true;
}

async function validateInvitations() {
  const publicFile = path.join(projectRoot, "config", "invitations.json");
  const manifest = JSON.parse(await fs.readFile(publicFile, "utf8"));
  const entries = Object.entries(manifest.entries);
  if (manifest.test !== false || manifest.version !== 1 ||
      Object.keys(manifest).length !== 3 || entries.length !== 60 ||
      !entries.every(([key]) => /^[a-f0-9]{64}$/.test(key)) ||
      ![0, 1, 2].every((i) => entries.filter(([, group]) => group === i).length === 20)) {
    throw new Error("Expected 60 public invitation hashes, 20 per group, without private fields.");
  }
}

async function copyDirectory(relativePath) {
  const sourcePath = path.join(projectRoot, relativePath);
  const destinationPath = path.join(outputRoot, relativePath);

  await fs.cp(sourcePath, destinationPath, {
    force: true,
    recursive: true,
    filter: includePublicFile,
  });
}

async function writeManifest() {
  const manifestPath = path.join(outputRoot, "deploy-manifest.json");
  const manifest = {
    generatedAt: new Date().toISOString(),
    files: filesToCopy,
    directories: directoriesToCopy,
  };

  await fs.writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
}

async function main() {
  await validateInvitations();
  await resetOutputDirectory();

  for (const filePath of filesToCopy) {
    await copyFile(filePath);
  }

  for (const directoryPath of directoriesToCopy) {
    await copyDirectory(directoryPath);
  }

  await writeManifest();

  console.log(`Prepared GitHub Pages artifact at ${outputRoot}`);
}

await main();
