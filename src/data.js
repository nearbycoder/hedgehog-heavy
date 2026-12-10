// All the tunable game content lives here: areas, enemies, bosses, guns, perks, upgrades.

export const STORY = {
  intro: [
    'Bristle had exactly one rule: <b>nobody messes with the garden.</b>',
    'Then, one summer night, the sky went <i>plop</i>.',
    'Jellies. Thousands of them. Wobbling out of a glowing meteor and eating every leaf, bean and berry in sight.',
    'Bristle marched into Grandpa\'s old shed, blew the dust off something heavy, and smiled.',
    '<b>One hedgehog. One heavy gun.</b>',
  ],
  ending: [
    'The Mothergel let out one last, sad <i>blorp</i>, and melted into the crater.',
    'The garden was quiet again. Bees came back. The beans grew.',
    'Bristle put the gun back in the shed. Mostly.',
    '<b>Thanks for playing Hedgehog Heavy!</b>',
  ],
};

export const AREAS = [
  {
    id: 'patch', name: 'The Veggie Patch', tag: 'Where the first jellies landed.',
    hpMult: 1, dmgMult: 1, berryMult: 1,
    pool: { blobby: 6, zoomer: 3, spitter: 2 }, late: { bruiser: 1 },
    boss: 'wobbles', music: 0,
  },
  {
    id: 'greenhouse', name: 'The Greenhouse', tag: 'Hot, sticky, and full of goo.',
    hpMult: 2, dmgMult: 1.2, berryMult: 2,
    pool: { blobby: 5, zoomer: 3, spitter: 3, splitter: 2 }, late: { bruiser: 1 },
    boss: 'thornqueen', music: 1,
  },
  {
    id: 'pond', name: 'The Lily Pond', tag: 'Something big is floating out there.',
    hpMult: 3.3, dmgMult: 1.38, berryMult: 3.4,
    pool: { blobby: 4, zoomer: 4, spitter: 2, splitter: 2, bomber: 2 }, late: { bruiser: 2 },
    boss: 'admiral', music: 2,
  },
  {
    id: 'shed', name: 'The Old Shed', tag: 'The jellies found Grandpa\'s tools.',
    hpMult: 5.2, dmgMult: 1.58, berryMult: 5.4,
    pool: { blobby: 4, zoomer: 3, spitter: 3, splitter: 2, bomber: 3, bruiser: 1 }, late: { bruiser: 2 },
    boss: 'rustbucket', music: 3,
  },
  {
    id: 'crater', name: 'The Crater', tag: 'Where it all fell from the sky.',
    hpMult: 8, dmgMult: 1.8, berryMult: 8.5,
    pool: { blobby: 4, zoomer: 4, spitter: 3, splitter: 3, bomber: 3, bruiser: 2 }, late: { bruiser: 2 },
    boss: 'mothergel', music: 4,
  },
];

export const WAVES_PER_AREA = 10;

export const ENEMIES = {
  blobby:  { name: 'Blobby',  hp: 28,  speed: 3.0, dmg: 6,  radius: 0.5,  color: 0x86e36a, berries: 1, ai: 'hop' },
  zoomer:  { name: 'Zoomer',  hp: 16,  speed: 5.8, dmg: 5,  radius: 0.38, color: 0x62d6f5, berries: 1, ai: 'weave', fly: true },
  spitter: { name: 'Spitter', hp: 42,  speed: 2.4, dmg: 10, radius: 0.55, color: 0xf59ad0, berries: 2, ai: 'ranged', range: 13, fireEvery: 2.2 },
  splitter:{ name: 'Splitter',hp: 75,  speed: 2.6, dmg: 10, radius: 0.72, color: 0xa47cf2, berries: 2, ai: 'hop', splits: 3 },
  bomber:  { name: 'Bomber',  hp: 34,  speed: 4.8, dmg: 26, radius: 0.5,  color: 0xff9b3d, berries: 2, ai: 'bomber', blast: 2.8 },
  bruiser: { name: 'Bruiser', hp: 240, speed: 1.9, dmg: 18, radius: 1.0,  color: 0x3cbf92, berries: 6, ai: 'walk', heavy: true },
};

export const BOSSES = {
  wobbles:    { name: 'Big Wobbles',     hp: 2600, color: 0x8fe36a, radius: 2.6, speed: 2.4, dmg: 20, attacks: ['slam', 'slam', 'spawn', 'ring'],              title: 'King of the Veggie Patch', look: 'crown' },
  thornqueen: { name: 'The Thornqueen',  hp: 2800, color: 0xff5c8a, radius: 2.4, speed: 2.2, dmg: 20, attacks: ['ring', 'spray', 'spawn', 'spiral'],           title: 'Bloom of Doom', look: 'rose' },
  admiral:    { name: 'Admiral Squelch', hp: 3000, color: 0x5ac8ff, radius: 2.5, speed: 2.6, dmg: 22, attacks: ['spiral', 'spray', 'slam', 'spawn'],           title: 'Terror of the Lily Pond', look: 'hat', fly: true },
  rustbucket: { name: 'Rustbucket',      hp: 3400, color: 0xb9c2cc, radius: 2.7, speed: 2.2, dmg: 25, attacks: ['charge', 'charge', 'slam', 'spray', 'spawn'], title: 'The Tin Can Tyrant', look: 'can' },
  mothergel:  { name: 'The Mothergel',   hp: 4200, color: 0xc77dff, radius: 3.2, speed: 2.4, dmg: 26, attacks: ['ring', 'slam', 'spawn', 'spiral', 'charge', 'spray'], title: 'Mother of All Jellies', look: 'halo' },
};

// Guns. dmg per projectile, rate = shots/sec, reload in seconds.
export const GUNS = {
  pea: {
    name: 'Pea Popper', desc: 'Grandpa\'s old reliable. Pop, pop, pop.', price: 0, tier: 1,
    dmg: 16, rate: 4.5, mag: 14, reload: 1.0, spread: 0.012, speed: 60, pellets: 1, kind: 'pea',
    callout: 'POP POP!', colors: [0x5fae3e, 0x8a5a3a, 0xe8d6a8],
  },
  thistle: {
    name: 'Thistle Thrasher', desc: 'Sprays thistle needles. Never stops to think.', price: 150, tier: 1.5,
    dmg: 9, rate: 14, mag: 48, reload: 1.6, spread: 0.05, speed: 65, pellets: 1, kind: 'needle',
    callout: 'THRRRRRT!', colors: [0x9b5de5, 0x3d3340, 0xf2c14e],
  },
  acorn: {
    name: 'Acorn Scattergun', desc: 'A fistful of acorns at point-blank range.', price: 500, tier: 2.5,
    dmg: 18, rate: 1.8, mag: 6, reload: 1.4, spread: 0.13, speed: 48, pellets: 8, kind: 'acorn', knock: 3,
    callout: 'KA-CHUNK!', colors: [0xa0522d, 0x5b3a29, 0xd9b26f],
  },
  pinecone: {
    name: 'Pinecone Lobber', desc: 'Lobs pinecones that go off like fireworks.', price: 1200, tier: 4,
    dmg: 90, rate: 1.5, mag: 6, reload: 1.7, spread: 0.02, speed: 24, pellets: 1, kind: 'pinecone', gravity: 16, explode: 3.2,
    callout: 'FWOOMP!', colors: [0x6b8e23, 0x4b3621, 0xff7f3f],
  },
  dew: {
    name: 'Dewdrop Laser', desc: 'Focused morning dew. Goes through three jellies at once.', price: 2500, tier: 6,
    dmg: 32, rate: 7, mag: 30, reload: 1.3, spread: 0.008, speed: 95, pellets: 1, kind: 'dew', pierce: 3,
    callout: 'PEW PEW!', colors: [0x4cc9f0, 0xe0fbfc, 0x3a86ff],
  },
  firefly: {
    name: 'Firefly Zapper', desc: 'A jar of very angry fireflies. Zaps chain between jellies.', price: 5000, tier: 9,
    dmg: 45, rate: 5.5, mag: 24, reload: 1.4, spread: 0, speed: 0, pellets: 1, kind: 'zap', chain: 4,
    callout: 'BZZZAP!', colors: [0xffe66d, 0x2b2d42, 0x9ef01a],
  },
  honey: {
    name: 'Honey Hurler', desc: 'Lobs honey bombs. The puddle keeps on stinging.', price: 8000, tier: 13,
    dmg: 140, rate: 2.2, mag: 9, reload: 1.6, spread: 0.02, speed: 21, pellets: 1, kind: 'honey', gravity: 14, explode: 2.2, puddle: 3,
    callout: 'SPLORT!', colors: [0xf4a261, 0x6d4c2f, 0xffd166],
  },
  thorn: {
    name: 'The Big Thorn', desc: 'A rose thorn on a rail. Passes through everything.', price: 15000, tier: 20,
    dmg: 650, rate: 1.0, mag: 5, reload: 2.0, spread: 0, speed: 170, pellets: 1, kind: 'thorn', pierce: 99, knock: 6,
    callout: 'KRA-KOOM!', colors: [0xd62839, 0x2d6a4f, 0xf1faee],
  },
};
export const GUN_ORDER = ['pea', 'thistle', 'acorn', 'pinecone', 'dew', 'firefly', 'honey', 'thorn'];

export const GUN_UPGRADES = {
  dmg:    { name: 'Damage',    max: 10, base: 40, per: 0.25 },
  rate:   { name: 'Fire rate', max: 10, base: 50, per: 0.07 },
  mag:    { name: 'Magazine',  max: 10, base: 30, per: 0.15 },
  reload: { name: 'Reload',    max: 10, base: 30, per: 0.09 },
};
export function gunUpgradeCost(gunId, stat, level) {
  const g = GUNS[gunId]; const u = GUN_UPGRADES[stat];
  return Math.round(u.base * g.tier * Math.pow(1.62, level));
}

export const BRISTLE_UPGRADES = {
  hp:     { name: 'Thick Hide',   desc: '+20 max health',       max: 10, base: 60, icon: '❤️' },
  speed:  { name: 'Quick Feet',   desc: '+5% move speed',       max: 8,  base: 70, icon: '👟' },
  magnet: { name: 'Berry Sniffer',desc: '+25% pickup range',    max: 6,  base: 50, icon: '👃' },
  roll:   { name: 'Curl Master',  desc: '-8% roll cooldown',    max: 6,  base: 80, icon: '🌀' },
  bounty: { name: 'Forager',      desc: '+10% berries earned',  max: 10, base: 100, icon: '🫐' },
};
export function bristleCost(stat, level) {
  return Math.round(BRISTLE_UPGRADES[stat].base * Math.pow(1.7, level));
}

// Perks: picked between waves, last for one run.
export const PERKS = [
  { id: 'quills',  name: 'Sharp Quills',  desc: '+20% damage',                 rarity: 'common', icon: '🗡️', apply: m => { m.dmg *= 1.2; } },
  { id: 'paws',    name: 'Quick Paws',    desc: '+15% fire rate',              rarity: 'common', icon: '⚡', apply: m => { m.rate *= 1.15; } },
  { id: 'pockets', name: 'Deep Pockets',  desc: '+35% magazine size',          rarity: 'common', icon: '🎒', apply: m => { m.mag *= 1.35; } },
  { id: 'fingers', name: 'Nimble Claws',  desc: '+30% reload speed',           rarity: 'common', icon: '🔄', apply: m => { m.reload *= 1.3; } },
  { id: 'skin',    name: 'Thick Skin',    desc: '+25 max health, full heal',   rarity: 'common', icon: '🛡️', apply: (m, p) => { m.maxHp += 25; p && p.fullHeal(); } },
  { id: 'feet',    name: 'Fleet Feet',    desc: '+10% move speed',             rarity: 'common', icon: '💨', apply: m => { m.speed *= 1.1; } },
  { id: 'bounty',  name: 'Berry Bounty',  desc: '+30% berries',                rarity: 'common', icon: '🫐', apply: m => { m.berry *= 1.3; } },
  { id: 'nose',    name: 'Long Nose',     desc: '+60% pickup range',           rarity: 'common', icon: '👃', apply: m => { m.magnet *= 1.6; } },
  { id: 'lucky',   name: 'Lucky Clover',  desc: '+10% crit chance',            rarity: 'rare',   icon: '🍀', apply: m => { m.crit += 0.1; } },
  { id: 'double',  name: 'Double Tap',    desc: '+20% chance to fire twice',   rarity: 'rare',   icon: '✌️', apply: m => { m.extraShot += 0.2; } },
  { id: 'prickly', name: 'Prickly Roll',  desc: 'Rolling hurts jellies a lot. -25% roll cooldown', rarity: 'rare', icon: '🦔', apply: m => { m.rollDmg += 3; m.rollCd *= 0.75; } },
  { id: 'snack',   name: 'Snack Break',   desc: 'Heal 2 health per kill',      rarity: 'rare',   icon: '🍓', apply: m => { m.lifesteal += 2; } },
  { id: 'pierce',  name: 'Bramble Tips',  desc: 'Shots pass through +1 jelly', rarity: 'rare',   icon: '🌿', apply: m => { m.pierce += 1; } },
  { id: 'nova',    name: 'Quill Nova',    desc: 'Every 3s, fire a ring of quills', rarity: 'epic', icon: '✴️', apply: m => { m.nova += 1; } },
  { id: 'burst',   name: 'Jelly Burst',   desc: 'Jellies explode when they pop', rarity: 'epic', icon: '💥', apply: m => { m.burst += 1; } },
  { id: 'shield',  name: 'Acorn Shield',  desc: 'Block one hit every 8 seconds', rarity: 'epic', icon: '🌰', apply: m => { m.shield += 1; } },
  { id: 'heavy',   name: 'Heavy Hitter',  desc: '+50% damage, -10% fire rate', rarity: 'epic',   icon: '🔨', apply: m => { m.dmg *= 1.5; m.rate *= 0.9; } },
];
export const RARITY_WEIGHT = { common: 10, rare: 4.5, epic: 1.6 };

export function freshMods() {
  return { dmg: 1, rate: 1, mag: 1, reload: 1, speed: 1, maxHp: 0, crit: 0.05, berry: 1, magnet: 1,
    extraShot: 0, pierce: 0, lifesteal: 0, rollDmg: 0, rollCd: 1, nova: 0, burst: 0, shield: 0 };
}
