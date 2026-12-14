// Ashfall Tactics — make.fun game entry handover (Node 22, standard library only).
//
// The game is the static site under game/ (index.html + ES modules, no network).
// This program hands it in: it copies game/ and screenshots/ into the output
// directory and writes dossier.json with the vendored make.fun library, so the
// scorer can rebuild the identical dossier byte for byte from the same files.
//
// Output directory: $MAKEFUN_OUTPUT_DIR, else /output when it exists (the
// grader's mount), else a local out/ beside this file for manual runs:
//   node main.ts            # writes ./out
// The output directory itself is never removed or chmodded — only its
// contents are cleared — and every written file is made 0644 so the grader
// (running as a different user) can read the whole tree.

import {
  chmodSync, cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR
  ?? (existsSync('/output') ? '/output' : join(here, 'out'));

mkdirSync(out, { recursive: true });
for (const name of readdirSync(out)) {
  rmSync(join(out, name), { recursive: true, force: true });
}

cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's caps: only text_max_bytes shapes the dossier bytes; the rest
// refuse an entry the scorer would refuse (screenshot count/size, game tree).
writeFileSync(
  join(out, 'dossier.json'),
  buildDossier(out, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  }),
);

function chmodTree(dir: string): void {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      chmodSync(path, 0o755);
      chmodTree(path);
    } else {
      chmodSync(path, 0o644);
    }
  }
}
chmodTree(out);

console.log(`Ashfall Tactics handed in: game/, screenshots/ and dossier.json written to ${out}`);
