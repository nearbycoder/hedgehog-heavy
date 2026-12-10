(() => {
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const mm = q => matchMedia(q).matches;
  const reduceMotion = mm('(prefers-reduced-motion: reduce)');
  const touchFirst = mm('(pointer: coarse)') && !mm('(pointer: fine)');
  const small = mm('(max-width: 760px)');
  const GAME_URL = 'play/';
  const AUDIO = 'play/audio/';
  const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };

  // ---------------------------------------------------------------- data
  const AREAS = [
    { id: 'patch', name: 'The Veggie Patch', tag: 'Where the first jellies landed.', threat: 1 },
    { id: 'greenhouse', name: 'The Greenhouse', tag: 'Hot, sticky, and full of goo.', threat: 2 },
    { id: 'pond', name: 'The Lily Pond', tag: 'Something big is floating out there.', threat: 3 },
    { id: 'shed', name: 'The Old Shed', tag: "The jellies found Grandpa's tools.", threat: 4 },
    { id: 'crater', name: 'The Crater', tag: 'Where it all fell from the sky.', threat: 5 },
  ];
  const MOVES = { slam: 'Ground Slam', ring: 'Goo Ring', spray: 'Spit Spray', spawn: 'Brood Call', spiral: 'Spiral Barrage', charge: 'Bulldoze Charge' };
  const BOSSES = [
    { id: 'wobbles', name: 'Big Wobbles', title: 'King of the Veggie Patch', hp: 2600, color: '#8fe36a', moves: ['slam', 'spawn', 'ring'] },
    { id: 'thornqueen', name: 'The Thornqueen', title: 'Bloom of Doom', hp: 2800, color: '#ff5c8a', moves: ['ring', 'spray', 'spawn', 'spiral'] },
    { id: 'admiral', name: 'Admiral Squelch', title: 'Terror of the Lily Pond', hp: 3000, color: '#5ac8ff', moves: ['spiral', 'spray', 'slam', 'spawn'] },
    { id: 'rustbucket', name: 'Rustbucket', title: 'The Tin Can Tyrant', hp: 3400, color: '#c9d1d9', moves: ['charge', 'slam', 'spray', 'spawn'] },
    { id: 'mothergel', name: 'The Mothergel', title: 'Mother of All Jellies', hp: 4200, color: '#c77dff', moves: ['ring', 'slam', 'spawn', 'spiral', 'charge', 'spray'] },
  ];
  const JELLIES = [
    { id: 'blobby', name: 'Blobby', desc: 'Hops straight at you. There are always more.', tag: 'Swarm', c: '#86e36a' },
    { id: 'zoomer', name: 'Zoomer', desc: 'Flies fast and weaves. Hard to pin down.', tag: 'Fast', c: '#62d6f5' },
    { id: 'spitter', name: 'Spitter', desc: 'Hangs back and lobs goo from range.', tag: 'Ranged', c: '#f59ad0' },
    { id: 'splitter', name: 'Splitter', desc: 'Pop it once and you get three more.', tag: 'Splits', c: '#a47cf2' },
    { id: 'bomber', name: 'Bomber', desc: 'Charges in and goes off. Roll away!', tag: 'Explodes', c: '#ff9b3d' },
    { id: 'bruiser', name: 'Bruiser', desc: 'Slow, huge, bucket on its head, hits very hard.', tag: 'Heavy', c: '#3cbf92' },
  ];
  // stats straight from the game's data.js
  const GUNS = [
    { id: 'pea', name: 'Pea Popper', desc: "Grandpa's old reliable. Pop, pop, pop.", price: 0, dmg: 16, rate: 4.5, mag: 14, reload: 1.0, pellets: 1, c: '#7bd35a', sfx: 'shoot_pea' },
    { id: 'thistle', name: 'Thistle Thrasher', desc: 'Sprays thistle needles. Never stops to think.', price: 150, dmg: 9, rate: 14, mag: 48, reload: 1.6, pellets: 1, c: '#b07cf2', sfx: 'shoot_needle' },
    { id: 'acorn', name: 'Acorn Scattergun', desc: 'A fistful of acorns at point-blank range. Eight pellets a shot.', price: 500, dmg: 18, rate: 1.8, mag: 6, reload: 1.4, pellets: 8, c: '#d98b45', sfx: 'shoot_acorn' },
    { id: 'pinecone', name: 'Pinecone Lobber', desc: 'Lobs pinecones that go off like fireworks.', price: 1200, dmg: 90, rate: 1.5, mag: 6, reload: 1.7, pellets: 1, c: '#ff9b3d', sfx: 'shoot_pinecone' },
    { id: 'dew', name: 'Dewdrop Laser', desc: 'Focused morning dew. Goes through three jellies at once.', price: 2500, dmg: 32, rate: 7, mag: 30, reload: 1.3, pellets: 1, c: '#4cc9f0', sfx: 'shoot_dew' },
    { id: 'firefly', name: 'Firefly Zapper', desc: 'A jar of very angry fireflies. Zaps chain between jellies.', price: 5000, dmg: 45, rate: 5.5, mag: 24, reload: 1.4, pellets: 1, c: '#d9ff5c', sfx: 'shoot_zap' },
    { id: 'honey', name: 'Honey Hurler', desc: 'Lobs honey bombs. The puddle keeps on stinging.', price: 8000, dmg: 140, rate: 2.2, mag: 9, reload: 1.6, pellets: 1, c: '#ffc23f', sfx: 'shoot_honey' },
    { id: 'thorn', name: 'The Big Thorn', desc: 'A rose thorn on a rail. Passes through everything.', price: 15000, dmg: 650, rate: 1.0, mag: 5, reload: 2.0, pellets: 1, c: '#ff5c8a', sfx: 'shoot_thorn' },
  ];
  const TRACKS = [
    { id: 'hub', name: 'The Burrow', sub: 'Hub theme', dur: '1:15', c: '#ffd23f' },
    { id: 'patch', name: 'The Veggie Patch', sub: 'Area 1', dur: '1:30', c: '#7bd35a' },
    { id: 'greenhouse', name: 'The Greenhouse', sub: 'Area 2', dur: '1:30', c: '#ffb36b' },
    { id: 'pond', name: 'The Lily Pond', sub: 'Area 3', dur: '1:30', c: '#4cc9f0' },
    { id: 'shed', name: 'The Old Shed', sub: 'Area 4', dur: '1:30', c: '#d08a4a' },
    { id: 'crater', name: 'The Crater', sub: 'Area 5', dur: '1:30', c: '#c77dff' },
    { id: 'boss', name: 'Something Big', sub: 'Boss battle', dur: '1:15', c: '#ff5c8a' },
  ];
  const SHOTS = [
    'Bristle holding the line in the Veggie Patch', 'Admiral Squelch rises from the Lily Pond', 'A swarm bursting into goo in the Crater',
    'Big Wobbles goes down in slow motion', 'Thinning a jelly swarm in the Greenhouse', 'Rustbucket, the Tin Can Tyrant',
    'Surrounded by Bruisers in the Veggie Patch', 'Honey puddles in the Old Shed', 'The Thornqueen makes an entrance',
    'Facing the Mothergel', 'Pinecones going off at the Lily Pond', 'The Thornqueen pops',
  ];

  // ---------------------------------------------------------------- sound
  const sound = {
    on: store.get('hh-sound') === '1',
    cache: new Map(),
    play(name, vol = 0.35) {
      if (!this.on) return;
      let pool = this.cache.get(name);
      if (!pool) { pool = [0, 1, 2].map(() => { const a = new Audio(`${AUDIO}sfx/${name}_1.mp3`); a.preload = 'auto'; return a; }); pool.i = 0; this.cache.set(name, pool); }
      const a = pool[pool.i++ % pool.length];
      a.volume = vol; a.currentTime = 0; a.play().catch(() => {});
    },
  };
  const soundBtn = $('#sound-toggle');
  const syncSound = () => { soundBtn.setAttribute('aria-pressed', String(sound.on)); soundBtn.title = sound.on ? 'Sound effects on' : 'Sound effects off'; };
  syncSound();
  soundBtn.addEventListener('click', () => { sound.on = !sound.on; store.set('hh-sound', sound.on ? '1' : '0'); syncSound(); sound.play('click', 0.4); });
  let lastHover = 0;
  document.addEventListener('pointerover', e => {
    const b = e.target.closest('.btn, .round-btn, .boss-pick, .gun-pick, .area-tab');
    if (!b || e.pointerType !== 'mouse') return;
    const now = performance.now(); if (now - lastHover < 90) return; lastHover = now;
    sound.play('click', 0.18);
  });

  // ---------------------------------------------------------------- intro + hero
  const intro = $('#intro');
  const endIntro = () => intro.classList.add('done');
  if (reduceMotion) endIntro(); else { setTimeout(endIntro, 1500); }
  const heroVideo = $('#hero-video');
  heroVideo.src = small ? 'media/video/hero-720.mp4' : 'media/video/hero.mp4';
  heroVideo.play().catch(() => {});
  new IntersectionObserver(([e]) => { if (e.isIntersecting && !document.querySelector('dialog[open]')) heroVideo.play().catch(() => {}); else heroVideo.pause(); }).observe(heroVideo);

  // ticker
  const words = ['POP!', 'SPLAT!', 'FWOOMP!', 'BZZZAP!', 'THRRRRT!', 'BLORP!', 'KA-SPLOOSH!', 'WOBBLE!'];
  const tick = $('#ticker');
  tick.innerHTML = [...words, ...words].map(w => `<span>${w}</span><i class="berry"></i>`).join('');

  // nav
  const nav = $('#nav');
  const onScroll = () => nav.classList.toggle('solid', scrollY > 40);
  addEventListener('scroll', onScroll, { passive: true }); onScroll();
  const navLinks = $$('.nav-links a');
  const secObs = new IntersectionObserver(entries => {
    for (const e of entries) if (e.isIntersecting) navLinks.forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + e.target.id));
  }, { rootMargin: '-45% 0px -50% 0px' });
  ['story', 'garden', 'bosses', 'arsenal', 'soundtrack', 'media'].forEach(id => secObs.observe(document.getElementById(id)));

  // ---------------------------------------------------------------- lazy videos
  const lazyObs = new IntersectionObserver(entries => {
    for (const e of entries) {
      const v = e.target;
      if (e.isIntersecting) { if (!v.src && v.dataset.src) v.src = v.dataset.src; v.play().catch(() => {}); } else v.pause();
    }
  }, { rootMargin: '150px 0px' });
  $$('video[data-src]').forEach(v => lazyObs.observe(v));

  // ---------------------------------------------------------------- parallax (story floats)
  const floats = $$('.float');
  const story = $('#story');
  let ticking = false;
  function parallax() {
    ticking = false;
    const r = story.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) return;
    const p = (r.top + r.height / 2 - innerHeight / 2);
    for (const f of floats) { const d = +f.dataset.depth; f.style.transform = `translate3d(0, ${p * d * -0.35}px, 0) rotate(${p * d * 0.02}deg)`; }
  }
  if (!reduceMotion) addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(parallax); } }, { passive: true });

  // ---------------------------------------------------------------- garden stage
  const stageVids = $$('.stage-video');
  const tabs = $('#area-tabs');
  let areaIdx = 0, front = 0, areaTimer = 0, gardenVisible = false;
  const AREA_DUR = 8000;
  tabs.innerHTML = AREAS.map((a, i) => `<button class="area-tab" role="tab" aria-selected="${i === 0}" data-i="${i}" style="--dur:${AREA_DUR}ms"><img src="media/shots/area-${a.id}.jpg" alt="" loading="lazy" /><span>${a.name}</span><b></b></button>`).join('');
  function showArea(i, user) {
    areaIdx = (i + AREAS.length) % AREAS.length;
    const a = AREAS[areaIdx];
    const next = stageVids[1 - front];
    next.src = `media/video/area-${a.id}.mp4`;
    next.play().catch(() => {});
    const swap = () => { next.classList.add('on'); stageVids[front].classList.remove('on'); const old = stageVids[front]; setTimeout(() => old.pause(), 900); front = 1 - front; };
    if (next.readyState >= 2) swap(); else next.addEventListener('loadeddata', swap, { once: true });
    $('#area-num').textContent = String(areaIdx + 1).padStart(2, '0');
    $('#area-name').textContent = a.name;
    $('#area-tag').textContent = a.tag;
    $$('.threat i').forEach((el, k) => el.classList.toggle('on', k < a.threat));
    const info = $('.area-info'); info.classList.remove('swap'); void info.offsetWidth; info.classList.add('swap');
    $$('.area-tab').forEach((t, k) => { t.setAttribute('aria-selected', String(k === areaIdx)); const b = t.querySelector('b'); b.style.animation = 'none'; void b.offsetWidth; b.style.animation = ''; });
    if (user) sound.play('card', 0.3);
    clearTimeout(areaTimer);
    if (gardenVisible) areaTimer = setTimeout(() => showArea(areaIdx + 1), AREA_DUR);
  }
  tabs.addEventListener('click', e => { const t = e.target.closest('.area-tab'); if (t) showArea(+t.dataset.i, true); });
  new IntersectionObserver(([e]) => {
    gardenVisible = e.isIntersecting;
    if (gardenVisible) { if (!stageVids[front].src) showArea(0); else { stageVids[front].play().catch(() => {}); clearTimeout(areaTimer); areaTimer = setTimeout(() => showArea(areaIdx + 1), AREA_DUR); } }
    else { clearTimeout(areaTimer); stageVids.forEach(v => v.pause()); }
  }, { threshold: 0.25 }).observe($('.stage'));

  // ---------------------------------------------------------------- turntables
  class Spinner {
    constructor(el, { frames = 48, cols = 8, rows = 6, speed = 11 } = {}) {
      Object.assign(this, { el, frames, cols, rows, speed, f: 0, drag: null, visible: false, last: 0, vel: 0 });
      el.addEventListener('pointerdown', e => { this.drag = { x: e.clientX, f: this.f }; this.vel = 0; el.setPointerCapture(e.pointerId); });
      el.addEventListener('pointermove', e => {
        if (!this.drag) return;
        const nf = this.drag.f - (e.clientX - this.drag.x) / 7;
        this.vel = (nf - this.f) * 60; this.f = nf; this.paint();
      });
      const up = () => { this.drag = null; };
      el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
      new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; if (this.visible) this.loop(); }).observe(el);
    }
    load(url) {
      this.el.classList.add('loading');
      const img = new Image();
      img.onload = () => { this.el.style.backgroundImage = `url(${url})`; this.el.classList.remove('loading'); this.paint(); };
      img.src = url;
    }
    paint() {
      const i = ((Math.round(this.f) % this.frames) + this.frames) % this.frames;
      const c = i % this.cols, r = Math.floor(i / this.cols);
      this.el.style.backgroundPosition = `${(c / (this.cols - 1)) * 100}% ${(r / (this.rows - 1)) * 100}%`;
    }
    loop() {
      if (this.raf) return;
      this.last = performance.now();
      const step = now => {
        const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
        if (!this.drag) {
          if (Math.abs(this.vel) > 0.5) {
            // coast after a flick
            this.f += this.vel * dt; this.vel *= Math.exp(-dt * 3);
          } else {
            // then settle into a gentle sway around the front view
            const n = this.frames;
            this.f = ((this.f % n) + n) % n; if (this.f > n / 2) this.f -= n;
            const target = reduceMotion ? 0 : Math.sin(now / 1000 * this.speed / 10) * 6;
            this.f += (target - this.f) * Math.min(1, dt * 2.2);
          }
          this.paint();
        }
        this.raf = this.visible ? requestAnimationFrame(step) : 0;
      };
      this.raf = requestAnimationFrame(step);
    }
  }

  // ---------------------------------------------------------------- bosses
  const bossSpin = new Spinner($('#boss-spin'), { speed: 9 });
  const bossBg = $('#boss-bg');
  const bossSec = $('#bosses');
  let bossVisible = false, bossIdx = 0;
  $('#boss-picks').innerHTML = BOSSES.map((b, i) => `<button class="boss-pick" role="tab" aria-selected="${i === 0}" data-i="${i}" style="--c:${b.color}"><img src="media/art/boss-${b.id}.webp" alt="" loading="lazy" /><span>${b.name}</span><small>${AREAS[i].name}</small></button>`).join('');
  function showBoss(i, user) {
    bossIdx = i;
    const b = BOSSES[i];
    bossSec.style.setProperty('--accent', b.color);
    $('#boss-label').textContent = `${i === 4 ? 'Final boss' : 'Boss ' + (i + 1)} · ${AREAS[i].name}`;
    $('#boss-name').textContent = b.name;
    $('#boss-title').textContent = b.title;
    $('#boss-hp').style.width = `${(b.hp / 4200) * 100}%`;
    $('#boss-hp-n').textContent = b.hp.toLocaleString('en-US');
    $('#boss-moves').innerHTML = b.moves.map(m => `<li>${MOVES[m]}</li>`).join('');
    const copy = $('.boss-copy'); copy.classList.remove('swap'); void copy.offsetWidth; copy.classList.add('swap');
    $$('.boss-pick').forEach((p, k) => p.setAttribute('aria-selected', String(k === i)));
    bossSpin.load(`media/spin/${b.id}.webp`);
    if (bossVisible) { bossBg.src = `media/video/boss-${i}.mp4`; bossBg.play().catch(() => {}); }
    if (user) sound.play('roar', 0.25);
  }
  $('#boss-picks').addEventListener('click', e => { const p = e.target.closest('.boss-pick'); if (p) showBoss(+p.dataset.i, true); });
  new IntersectionObserver(([e]) => {
    bossVisible = e.isIntersecting;
    if (bossVisible) { if (!bossBg.src) bossBg.src = `media/video/boss-${bossIdx}.mp4`; bossBg.play().catch(() => {}); } else bossBg.pause();
  }, { rootMargin: '100px 0px' }).observe(bossSec);
  showBoss(0);

  // ---------------------------------------------------------------- Bristle + bestiary
  new Spinner($('#bristle-spin'), { speed: 10 }).load('media/spin/bristle.webp');
  $('#bestiary').innerHTML = JELLIES.map(j => `<button class="jelly reveal" type="button" style="--c:${j.c}"><span class="tag">${j.tag}</span><img src="media/art/jelly-${j.id}.webp" alt="" loading="lazy" /><h4>${j.name}</h4><p>${j.desc}</p></button>`).join('');
  $('#bestiary').addEventListener('click', e => {
    const j = e.target.closest('.jelly'); if (!j) return;
    j.classList.remove('boing'); void j.offsetWidth; j.classList.add('boing'); sound.play('pop', 0.4);
  });

  // ---------------------------------------------------------------- arsenal
  const maxDps = Math.max(...GUNS.map(g => g.dmg * g.pellets * g.rate));
  const tierOf = p => p === 0 ? 'Starter' : p < 1000 ? 'Common' : p < 4000 ? 'Rare' : p < 10000 ? 'Epic' : 'Legendary';
  $('#gun-picks').innerHTML = GUNS.map((g, i) => `<button class="gun-pick" role="tab" aria-selected="${i === 0}" data-i="${i}"><img src="media/art/gun-${g.id}.webp" alt="" loading="lazy" /><span>${g.name}</span></button>`).join('');
  let gunIdx = 0;
  function showGun(i, user) {
    gunIdx = (i + GUNS.length) % GUNS.length;
    const g = GUNS[gunIdx];
    const card = $('.armory');
    card.style.setProperty('--gc', g.c);
    const img = $('#gun-img');
    img.src = `media/art/gun-${g.id}.webp`; img.alt = g.name;
    img.classList.remove('swap'); void img.offsetWidth; img.classList.add('swap');
    $('#gun-tier').textContent = tierOf(g.price);
    $('#gun-name').textContent = g.name;
    $('#gun-desc').textContent = g.desc;
    const stats = [
      ['Damage', Math.log(1 + g.dmg * g.pellets) / Math.log(651), g.pellets > 1 ? `${g.dmg}×${g.pellets}` : g.dmg],
      ['Fire rate', g.rate / 14, `${g.rate}/s`],
      ['Magazine', g.mag / 48, g.mag],
      ['Reload', 1 / g.reload, `${g.reload}s`],
      ['Pop power', g.dmg * g.pellets * g.rate / maxDps, Math.round(g.dmg * g.pellets * g.rate)],
    ];
    $('#gun-stats').innerHTML = stats.map(([k, v, label]) => `<div class="stat"><span>${k}</span><div class="bar"><i style="width:${Math.max(6, Math.min(100, v * 100))}%"></i></div><b>${label}</b></div>`).join('');
    $('#gun-price').innerHTML = g.price ? `<i class="berry"></i>${g.price.toLocaleString('en-US')} berries` : 'Free from the start';
    $$('.gun-pick').forEach((p, k) => p.setAttribute('aria-selected', String(k === gunIdx)));
    if (user) sound.play(g.sfx, 0.3);
  }
  $('#gun-picks').addEventListener('click', e => { const p = e.target.closest('.gun-pick'); if (p) showGun(+p.dataset.i, true); });
  $('#gun-prev').addEventListener('click', () => showGun(gunIdx - 1, true));
  $('#gun-next').addEventListener('click', () => showGun(gunIdx + 1, true));
  showGun(0);

  // ---------------------------------------------------------------- soundtrack
  const ICON_PLAY = '<svg class="play" viewBox="0 0 24 24"><path d="M7 4.5v15l13-7.5z" fill="currentColor"/></svg><svg class="pause" viewBox="0 0 24 24"><path d="M6 4h4v16H6zM14 4h4v16h-4z" fill="currentColor"/></svg>';
  $('#tracks').innerHTML = TRACKS.map((t, i) => `<li class="track" data-i="${i}" style="--c:${t.c}" tabindex="0" role="button" aria-label="Play ${t.name}"><span class="tp">${ICON_PLAY}</span><div><h4>${t.name}</h4><small>${t.sub}</small></div><span class="dur">${t.dur}</span><i class="prog"></i></li>`).join('');
  const music = new Audio(); music.preload = 'none'; music.crossOrigin = 'anonymous';
  let trackIdx = -1, analyser = null, freq = null;
  function ensureAnalyser() {
    if (analyser) return;
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const src = ctx.createMediaElementSource(music);
      analyser = ctx.createAnalyser(); analyser.fftSize = 128; analyser.smoothingTimeConstant = 0.82;
      src.connect(analyser); analyser.connect(ctx.destination);
      freq = new Uint8Array(analyser.frequencyBinCount);
      music._ctx = ctx;
    } catch { analyser = null; }
  }
  function playTrack(i) {
    const items = $$('.track');
    if (i === trackIdx && !music.paused) { music.pause(); return; }
    if (i !== trackIdx) { trackIdx = i; music.src = `${AUDIO}music/${TRACKS[i].id}.mp3`; items.forEach(t => t.querySelector('.prog').style.width = '0'); }
    ensureAnalyser(); music._ctx?.resume();
    pauseOthers('music');
    music.play().catch(() => {});
  }
  const syncTracks = () => $$('.track').forEach((t, k) => { t.classList.toggle('on', k === trackIdx); t.classList.toggle('playing', k === trackIdx && !music.paused); });
  music.addEventListener('play', syncTracks); music.addEventListener('pause', syncTracks);
  music.addEventListener('ended', () => playTrack((trackIdx + 1) % TRACKS.length));
  music.addEventListener('timeupdate', () => { const t = $$('.track')[trackIdx]; if (t && music.duration) t.querySelector('.prog').style.width = `${(music.currentTime / music.duration) * 100}%`; });
  $('#tracks').addEventListener('click', e => { const t = e.target.closest('.track'); if (t) playTrack(+t.dataset.i); });
  $('#tracks').addEventListener('keydown', e => { const t = e.target.closest('.track'); if (t && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); playTrack(+t.dataset.i); } });

  // visualiser: real spectrum while playing, a gentle idle wave otherwise
  const viz = $('#viz'), vctx = viz.getContext('2d');
  let vizVisible = false;
  function sizeViz() { const r = viz.getBoundingClientRect(); const d = Math.min(2, devicePixelRatio); viz.width = r.width * d; viz.height = r.height * d; }
  sizeViz(); addEventListener('resize', sizeViz);
  function drawViz(now) {
    if (!vizVisible) return;
    requestAnimationFrame(drawViz);
    const W = viz.width, H = viz.height, N = 40, gap = W / N, bw = gap * 0.62;
    vctx.clearRect(0, 0, W, H);
    const live = analyser && !music.paused;
    if (live) analyser.getByteFrequencyData(freq);
    const color = TRACKS[Math.max(0, trackIdx)].c;
    for (let i = 0; i < N; i++) {
      const v = live ? freq[Math.min(freq.length - 1, Math.floor(i * 1.3) + 1)] / 255 : 0.08 + 0.06 * Math.sin(now / 600 + i * 0.45);
      const h = Math.max(6, v * H * 0.95);
      vctx.fillStyle = live ? color : 'rgba(255,255,255,0.18)';
      const x = i * gap + (gap - bw) / 2, y = (H - h) / 2, r = Math.min(bw / 2, 8);
      vctx.beginPath(); vctx.roundRect ? vctx.roundRect(x, y, bw, h, r) : vctx.rect(x, y, bw, h); vctx.fill();
    }
  }
  new IntersectionObserver(([e]) => { vizVisible = e.isIntersecting; if (vizVisible) requestAnimationFrame(drawViz); }).observe(viz);

  // ---------------------------------------------------------------- gallery + lightbox
  $('#gallery').innerHTML = SHOTS.map((alt, i) => { const n = String(i + 1).padStart(2, '0'); return `<button class="shot reveal" type="button" data-i="${i}"><img src="media/shots/g${n}-t.webp" alt="${alt}" loading="lazy" /></button>`; }).join('');
  const lb = $('#lightbox'), lbImg = $('#lb-img');
  let shotIdx = 0;
  const showShot = i => { shotIdx = (i + SHOTS.length) % SHOTS.length; const n = String(shotIdx + 1).padStart(2, '0'); lbImg.src = `media/shots/g${n}.webp`; lbImg.alt = SHOTS[shotIdx]; };
  $('#gallery').addEventListener('click', e => { const s = e.target.closest('.shot'); if (!s) return; showShot(+s.dataset.i); lb.showModal(); });
  lb.querySelector('.prev').addEventListener('click', () => showShot(shotIdx - 1));
  lb.querySelector('.next').addEventListener('click', () => showShot(shotIdx + 1));
  lb.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') showShot(shotIdx - 1); if (e.key === 'ArrowRight') showShot(shotIdx + 1); });

  // ---------------------------------------------------------------- trailer modal
  const tm = $('#trailer-modal'), trailer = $('#trailer');
  $('#open-trailer').addEventListener('click', () => {
    if (!trailer.src) trailer.src = 'media/video/trailer.mp4';
    pauseOthers('trailer');
    tm.showModal(); trailer.currentTime = 0; trailer.play().catch(() => {});
  });
  tm.addEventListener('close', () => { trailer.pause(); if (scrollY < innerHeight) heroVideo.play().catch(() => {}); });
  // close modals on backdrop click or the ✕
  $$('dialog.modal').forEach(d => d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-close]')) d.close(); }));
  function pauseOthers(who) {
    if (who !== 'music') music.pause();
    if (who !== 'trailer') trailer.pause();
    heroVideo.pause();
  }

  // ---------------------------------------------------------------- play the game
  const frame = $('#player-frame'), cover = $('#player-cover');
  let iframe = null;
  function launch() {
    if (touchFirst) { location.href = GAME_URL; return; }
    if (iframe) { iframe.focus(); return; }
    pauseOthers('game');
    frame.classList.add('loading');
    iframe = document.createElement('iframe');
    iframe.title = 'Hedgehog Heavy';
    iframe.src = GAME_URL;
    iframe.allow = 'fullscreen; gamepad; autoplay; pointer-lock';
    iframe.setAttribute('allowfullscreen', '');
    iframe.addEventListener('load', () => { cover.remove(); frame.classList.remove('loading'); iframe.focus(); });
    frame.appendChild(iframe);
  }
  cover.addEventListener('click', launch);
  $$('[data-play]').forEach(a => a.addEventListener('click', e => {
    e.preventDefault();
    if (touchFirst) { location.href = GAME_URL; return; }
    frame.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
    setTimeout(launch, reduceMotion ? 0 : 550);
  }));
  $('#btn-full').addEventListener('click', () => {
    if (touchFirst) { location.href = GAME_URL; return; }
    launch();
    (frame.requestFullscreen || frame.webkitRequestFullscreen)?.call(frame);
    iframe?.focus();
  });

  // ---------------------------------------------------------------- reveal on scroll
  const items = $$('.reveal');
  if (reduceMotion || !('IntersectionObserver' in window)) items.forEach(el => el.classList.add('in'));
  else {
    const io = new IntersectionObserver(entries => {
      for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
    }, { threshold: 0.1, rootMargin: '0px 0px -40px 0px' });
    items.forEach((el, i) => { el.style.transitionDelay = `${(i % 4) * 60}ms`; io.observe(el); });
  }
})();
