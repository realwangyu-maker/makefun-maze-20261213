// Hand-in program for The Lantern Vault (make.fun "best maze game").
//
// Copies game/ and screenshots/ from this repository to the output
// directory and writes dossier.json there with the kit's buildDossier.
// Output is MAKEFUN_OUTPUT_DIR when set, else /output when it exists,
// else ./out beside this file. Everything is resolved from this file's
// own URL, never the working directory, and the copy is deterministic:
// sorted entries, fixed permissions, no timestamps in any output file,
// so two runs produce byte-identical trees.

import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));

function outputDir(): string {
  const fromEnv = process.env.MAKEFUN_OUTPUT_DIR;
  if (fromEnv) return resolve(fromEnv);
  if (existsSync('/output')) return '/output';
  return join(repoRoot, 'out');
}

function copyTree(from: string, to: string): number {
  mkdirSync(to, { recursive: true });
  chmodSync(to, 0o755);
  let files = 0;
  const entries = readdirSync(from, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const src = join(from, entry.name);
    const dst = join(to, entry.name);
    if (entry.isDirectory()) {
      files += copyTree(src, dst);
    } else if (entry.isFile()) {
      copyFileSync(src, dst);
      chmodSync(dst, 0o644);
      files++;
    } else {
      throw new Error(`refusing to copy non-regular file: ${src}`);
    }
  }
  return files;
}

function main(): void {
  const out = outputDir();
  for (const required of ['game/index.html', 'screenshots']) {
    if (!existsSync(join(repoRoot, required))) {
      throw new Error(`missing ${required} beside main.ts`);
    }
  }
  mkdirSync(out, { recursive: true });
  // Start from a clean slate for the parts we own, so a stale file from an
  // earlier run can never leak into the hand-in.
  for (const owned of ['game', 'screenshots', 'dossier.json']) {
    rmSync(join(out, owned), { recursive: true, force: true });
  }
  const gameFiles = copyTree(join(repoRoot, 'game'), join(out, 'game'));
  const shots = copyTree(join(repoRoot, 'screenshots'), join(out, 'screenshots'));
  if (shots < 3 || shots > 4) {
    throw new Error(`screenshots/ must hold 3 or 4 images, found ${shots}`);
  }
  const dossier = buildDossier(out, {
    text_max_bytes: 163_840,
    screenshots: { max: 4, max_bytes: 262_144 },
    game_max_files: 993,
    game_max_bytes: 48 * 1024 * 1024,
    game_path_max_bytes: 1000,
  });
  const dossierPath = join(out, 'dossier.json');
  writeFileSync(dossierPath, dossier);
  chmodSync(dossierPath, 0o644);
  chmodSync(out, 0o755);
  const size = statSync(dossierPath).size;
  console.log(`The Lantern Vault handed in: ${gameFiles} game files, ${shots} screenshots, dossier.json ${size} bytes -> ${out}`);
}

main();
