// Every sound in the game, generated with ElevenLabs (scripts/gen-audio.mjs).
// Shared by the generator (prompts) and the runtime (mixing: volume, pitch, voices).
//
//  prompt     text sent to the ElevenLabs sound-generation API
//  dur        requested length in seconds (API minimum 0.5)
//  variants   how many takes to generate; the game picks one at random each play
//  vol        mix level (0..1)
//  pitch      [min, max] random playback-rate range, keeps repeats from sounding robotic
//  cut        optional: fade out and stop after this many seconds (tames long tails)
//  voices     max simultaneous instances (oldest is stopped)
//  throttle   min ms between plays
const STYLE = 'cartoon video game sound effect, clean, dry, no music, no voice';

export const SFX = {
  // ---- guns ----
  shoot_pea:      { prompt: `single shot from a cartoon toy blaster, loud punchy springy pop, like a cork gun firing a pea, ${STYLE}`, dur: 0.6, variants: 3, vol: 0.45, pitch: [0.93, 1.07], cut: 0.35, voices: 4 },
  shoot_needle:   { prompt: `single tiny thistle needle dart fired from a rapid-fire blowgun, very short sharp thwip tick, ${STYLE}`, dur: 0.5, variants: 3, vol: 0.28, pitch: [0.9, 1.12], cut: 0.16, voices: 4, throttle: 40 },
  shoot_acorn:    { prompt: `chunky cartoon shotgun blast loaded with acorns, wooden boom with rattling pellets, punchy, ${STYLE}`, dur: 0.7, variants: 2, vol: 0.6, pitch: [0.94, 1.05], cut: 0.6, voices: 3 },
  shoot_pinecone: { prompt: `hollow mortar launcher lobbing a pinecone, deep round foomp thump, ${STYLE}`, dur: 0.6, variants: 2, vol: 0.55, pitch: [0.94, 1.06], cut: 0.5, voices: 3 },
  shoot_dew:      { prompt: `bright sparkly water droplet laser pew, liquid sci-fi zap, short, ${STYLE}`, dur: 0.5, variants: 3, vol: 0.32, pitch: [0.92, 1.1], cut: 0.3, voices: 4 },
  shoot_zap:      { prompt: `electric bug zapper burst, short crackling buzzing electric zap, ${STYLE}`, dur: 0.5, variants: 3, vol: 0.35, pitch: [0.9, 1.1], cut: 0.35, voices: 4 },
  shoot_honey:    { prompt: `sticky gloopy slingshot launching a glob of honey, wet thunk, ${STYLE}`, dur: 0.6, variants: 2, vol: 0.5, pitch: [0.93, 1.07], cut: 0.5, voices: 3 },
  shoot_thorn:    { prompt: `massive railgun shot, short charge whine snapping into a huge cracking boom, ${STYLE}`, dur: 1.2, variants: 2, vol: 0.7, pitch: [0.96, 1.04], voices: 2 },
  shoot_nova:     { prompt: `magical sparkle burst, quick shimmering whoosh with a chime, ${STYLE}`, dur: 0.6, variants: 2, vol: 0.3, pitch: [0.95, 1.08], voices: 2 },

  // ---- combat ----
  enemy_shoot: { prompt: `small jelly creature spitting a ball of slime, wet cartoon spit, ${STYLE}`, dur: 0.5, variants: 3, vol: 0.35, pitch: [0.9, 1.12], cut: 0.35, voices: 3, throttle: 60 },
  hit:         { prompt: `bullet hitting a soft jelly blob, small squishy wet thwack, ${STYLE}`, dur: 0.5, variants: 4, vol: 0.3, pitch: [0.88, 1.15], cut: 0.2, voices: 4, throttle: 35 },
  crit:        { prompt: `critical hit, bright satisfying metallic tink with a squish, ${STYLE}`, dur: 0.5, variants: 2, vol: 0.3, pitch: [0.95, 1.1], cut: 0.3, voices: 2, throttle: 50 },
  pop:         { prompt: `small jelly blob bursting, wet bubbly cartoon pop and splat, ${STYLE}`, dur: 0.5, variants: 4, vol: 0.45, pitch: [0.88, 1.18], cut: 0.4, voices: 5, throttle: 30 },
  pop_big:     { prompt: `large jelly monster bursting apart, big gooey splat with splatter, ${STYLE}`, dur: 0.8, variants: 2, vol: 0.6, pitch: [0.92, 1.06], voices: 3, throttle: 30 },
  boom:        { prompt: `cartoon explosion, short punchy boom with goo splatter debris, ${STYLE}`, dur: 1.0, variants: 3, vol: 0.65, pitch: [0.92, 1.06], voices: 3, throttle: 60 },
  fuse:        { prompt: `quick fizzing fuse hiss with a tick, bomb about to go off, ${STYLE}`, dur: 0.5, variants: 2, vol: 0.25, pitch: [0.95, 1.1], cut: 0.25, voices: 2, throttle: 150 },
  slam:        { prompt: `giant heavy ground slam, deep thud with rumble and goo splat, ${STYLE}`, dur: 1.5, variants: 2, vol: 0.75, pitch: [0.95, 1.03], voices: 2 },
  roar:        { prompt: `giant jelly boss monster roar, wet gurgling bellow, cartoonish but menacing, ${STYLE}`, dur: 2.5, variants: 2, vol: 0.7, pitch: [0.95, 1.03], voices: 1 },

  // ---- player ----
  hurt:     { prompt: `small cartoon hedgehog yelp of pain, short oof with a soft impact, ${STYLE.replace(', no voice', '')}`, dur: 0.5, variants: 3, vol: 0.5, pitch: [0.95, 1.08], voices: 1, throttle: 120 },
  block:    { prompt: `magic shield blocking a hit, bright glassy ping, ${STYLE}`, dur: 0.6, variants: 1, vol: 0.4, pitch: [0.97, 1.05], voices: 2 },
  roll:     { prompt: `quick dodge roll, cartoon whoosh with a leafy rustle, ${STYLE}`, dur: 0.5, variants: 2, vol: 0.4, pitch: [0.95, 1.08], voices: 1 },
  reload:   { prompt: `toy gun reload, magazine sliding out and clicking back in, plastic mechanical clicks, ${STYLE}`, dur: 0.8, variants: 2, vol: 0.4, pitch: [0.97, 1.05], voices: 1 },
  reloaded: { prompt: `single crisp gun cocking click-clack, ready to fire, ${STYLE}`, dur: 0.5, variants: 1, vol: 0.35, pitch: [0.98, 1.04], cut: 0.3, voices: 1 },
  berry:    { prompt: `collecting a berry, tiny bright soft fruity pickup blip, ${STYLE}`, dur: 0.5, variants: 3, vol: 0.3, pitch: [0.9, 1.25], cut: 0.3, voices: 4, throttle: 40 },
  lowhp:    { prompt: `single deep heartbeat thump-thump, tense, low health warning, ${STYLE}`, dur: 0.8, variants: 1, vol: 0.55, pitch: [1, 1], voices: 1 },
  heart:    { prompt: `health pickup, warm rising two-note chime with sparkle, ${STYLE}`, dur: 0.8, variants: 1, vol: 0.45, pitch: [0.98, 1.03], voices: 1 },

  // ---- UI / flow ----
  click: { prompt: `soft UI button click, clean wooden tick, ${STYLE}`, dur: 0.5, variants: 2, vol: 0.35, pitch: [0.97, 1.05], cut: 0.15, voices: 2 },
  card:  { prompt: `playing card flipped and swished onto a table, ${STYLE}`, dur: 0.5, variants: 2, vol: 0.35, pitch: [0.95, 1.08], cut: 0.35, voices: 3 },
  buy:   { prompt: `shop purchase, cheerful coin jingle with a bright register ding, ${STYLE}`, dur: 0.9, variants: 1, vol: 0.45, pitch: [1, 1], voices: 1 },
  deny:  { prompt: `UI error, low dull buzz meaning nope, short, ${STYLE}`, dur: 0.5, variants: 1, vol: 0.35, pitch: [1, 1], cut: 0.3, voices: 1 },
  wave:  { prompt: `short heroic brass fanfare stinger announcing a new wave of enemies, cartoon, two seconds`, dur: 2, variants: 1, vol: 0.45, pitch: [1, 1], voices: 1 },
  perk:  { prompt: `magical power-up chime, ascending sparkly arpeggio, cartoon video game level up`, dur: 1.5, variants: 1, vol: 0.45, pitch: [1, 1], voices: 1 },
  win:   { prompt: `triumphant cartoon victory jingle, brass and xylophone fanfare, three seconds, ends cleanly`, dur: 3.5, variants: 1, vol: 0.55, pitch: [1, 1], voices: 1 },
  lose:  { prompt: `sad trombone defeat jingle, cartoon wah wah wah, ends cleanly`, dur: 3, variants: 1, vol: 0.55, pitch: [1, 1], voices: 1 },
};

// Music, generated with the ElevenLabs music API. Looped in-game with a crossfade.
const LOOP = 'instrumental, steady energy start to finish, no intro, no outro, no fade, loopable';
export const MUSIC = {
  hub:        { ms: 75000, vol: 0.8, prompt: `cozy relaxed garden workshop theme for a cartoon hedgehog hero, warm acoustic guitar, marimba, soft shaker, 92 bpm, ${LOOP}` },
  patch:      { ms: 90000, vol: 0.8, prompt: `upbeat bouncy cartoon action music, a hedgehog battling jelly blobs in a vegetable garden, plucky marimba, banjo, punchy drums, 118 bpm, playful, ${LOOP}` },
  greenhouse: { ms: 90000, vol: 0.8, prompt: `hot humid funky action groove in a greenhouse, slap bass, steel drums, bongos, wah guitar, energetic, 112 bpm, ${LOOP}` },
  pond:       { ms: 90000, vol: 0.8, prompt: `mysterious but driving action music by a lily pond at dusk, plucked strings, kalimba, deep toms, minor key, 104 bpm, ${LOOP}` },
  shed:       { ms: 90000, vol: 0.8, prompt: `gritty junkyard rock action music in an old tool shed, crunchy guitar riffs, clanky metallic percussion, 126 bpm, fun cartoon energy, ${LOOP}` },
  crater:     { ms: 90000, vol: 0.8, prompt: `epic intense sci-fi showdown at an alien crater, driving synth bass, orchestral hits, fast drums, 132 bpm, heroic, ${LOOP}` },
  boss:       { ms: 75000, vol: 0.85, prompt: `boss battle music, huge cartoon jelly monster, pounding drums, brass stabs, urgent string ostinato, 140 bpm, thrilling, ${LOOP}` },
};
// AREAS[i].music indexes this list; 5 is the hub.
export const MUSIC_BY_INDEX = ['patch', 'greenhouse', 'pond', 'shed', 'crater', 'hub'];

export const sfxFile = (name, i) => `audio/sfx/${name}_${i + 1}.mp3`;
export const musicFile = name => `audio/music/${name}.mp3`;
