#!/usr/bin/env node
// Generates every sound effect and music track in src/audio-manifest.js with ElevenLabs
// and writes them to public/audio/. Existing files are skipped, so it is safe to re-run.
//
//   ELEVENLABS_API_KEY=sk_... npm run gen-audio
//   npm run gen-audio -- --key-file path/to/key        read the key from a file
//   npm run gen-audio -- --only hit,pop,boss           (re)generate just these names
//   npm run gen-audio -- --force                       regenerate everything
//   npm run gen-audio -- --sfx | --music               one kind only
import { mkdir, writeFile, readFile, access } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SFX, MUSIC, sfxFile, musicFile } from '../src/audio-manifest.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = f => args.includes(f);
const opt = f => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };

let key = process.env.ELEVENLABS_API_KEY;
if (opt('--key-file')) key = (await readFile(opt('--key-file'), 'utf8')).trim();
if (!key) { console.error('Set ELEVENLABS_API_KEY or pass --key-file <path>.'); process.exit(1); }

const only = opt('--only')?.split(',');
const force = flag('--force');
const wantSfx = !flag('--music');
const wantMusic = !flag('--sfx');
const API = 'https://api.elevenlabs.io/v1';

const exists = p => access(p).then(() => true, () => false);

async function post(path, body, attempt = 1) {
  const res = await fetch(`${API}${path}?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: { 'xi-api-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if ((res.status === 429 || res.status >= 500) && attempt < 5) {
    await new Promise(r => setTimeout(r, 2000 * attempt));
    return post(path, body, attempt + 1);
  }
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  return Buffer.from(await res.arrayBuffer());
}

const jobs = [];
if (wantSfx) for (const [name, s] of Object.entries(SFX)) {
  if (only && !only.includes(name)) continue;
  for (let i = 0; i < s.variants; i++) jobs.push({
    label: `sfx ${name} #${i + 1}`, out: join(root, 'public', sfxFile(name, i)),
    run: () => post('/sound-generation', {
      text: s.prompt, duration_seconds: Math.max(0.5, s.dur), prompt_influence: 0.6, model_id: 'eleven_text_to_sound_v2',
    }),
  });
}
if (wantMusic) for (const [name, m] of Object.entries(MUSIC)) {
  if (only && !only.includes(name)) continue;
  jobs.push({
    label: `music ${name}`, out: join(root, 'public', musicFile(name)), music: true,
    run: () => post('/music', { prompt: m.prompt, music_length_ms: m.ms, model_id: 'music_v1', force_instrumental: true }),
  });
}

const todo = [];
for (const j of jobs) if (force || !(await exists(j.out))) todo.push(j);
console.log(`${jobs.length} assets, ${todo.length} to generate.`);

// Music is slow, so run it alongside SFX, with a small concurrency limit for the API.
let failed = 0, done = 0;
async function worker(queue) {
  for (let j; (j = queue.shift());) {
    try {
      const buf = await j.run();
      await mkdir(dirname(j.out), { recursive: true });
      await writeFile(j.out, buf);
      console.log(`  [${++done}/${todo.length}] ${j.label} (${(buf.length / 1024).toFixed(0)} KB)`);
    } catch (e) { failed++; console.error(`  FAILED ${j.label}: ${e.message}`); }
  }
}
const music = todo.filter(j => j.music), sfx = todo.filter(j => !j.music);
await Promise.all([worker(music), worker(music), worker(sfx), worker(sfx)]);
console.log(failed ? `${failed} failed; re-run to retry them.` : 'All done.');
process.exit(failed ? 1 : 0);
