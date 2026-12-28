/**
 * Records what the coach says, one clip per sentence, into apps/web/voice (never in the repo: a voice is personal).
 * Only sentences without a clip are recorded, so run it again after changing the rules text.
 *
 *   SNUG_NARRATE="python3 /path/to/narrate.py" node scripts/record-voice.ts [game-id...] [both-devices]
 *
 * The command is given `--in words.txt --out clip.mp3`.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GAMES } from '../packages/engine/src/index.ts';
import { BOTH_PAIRS, bothLines } from '../apps/web/src/coach/both-lines.ts';
import { clipName, coachLines } from '../apps/web/src/coach/clips.ts';

const command = process.env.SNUG_NARRATE?.split(' ');
if (!command) throw new Error('Set SNUG_NARRATE to a command that turns --in words.txt into --out clip.mp3');
const out = join(dirname(fileURLToPath(import.meta.url)), '../apps/web/voice');
mkdirSync(out, { recursive: true });
/** The page about playing on two devices, which the coach reads too. */
const BOTH = 'both-devices';
/** A game's lines, and its welcome again if it has a clean name for when children are about. */
const linesOf = (id: string) => {
  if (id === BOTH) return [...new Set(BOTH_PAIRS.flatMap(([has, adding]) => bothLines(has, adding)))];
  const clean = GAMES.find((g) => g.id === id)?.cleanName;
  return [...coachLines(id), ...(clean ? [coachLines(id, clean)[0]!] : [])];
};
const wanted = process.argv.slice(2);
const ids = wanted.length ? wanted : [...GAMES.map((g) => g.id), BOTH];

const work = mkdtempSync(join(tmpdir(), 'snug-voice-'));
for (const id of ids) {
  for (const line of linesOf(id)) {
    const file = clipName(line);
    if (existsSync(join(out, file))) continue;
    writeFileSync(join(work, 'words.txt'), line);
    execFileSync(command[0]!, [...command.slice(1), '--in', join(work, 'words.txt'), '--out', join(work, file)], { stdio: ['ignore', 'ignore', 'inherit'] });
    renameSync(join(work, file), join(out, file));
    console.log(`${id}: ${file}  ${line}`);
  }
}
rmSync(work, { recursive: true });

if (!wanted.length) {
  const used = new Set(ids.flatMap((id) => linesOf(id).map(clipName)));
  for (const old of readdirSync(out)) if (old.endsWith('.mp3') && !used.has(old)) rmSync(join(out, old));
}
