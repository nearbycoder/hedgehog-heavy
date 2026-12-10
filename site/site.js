(() => {
  const GAME_URL = 'play/';
  const frame = document.getElementById('player-frame');
  const cover = document.getElementById('player-cover');
  const trailer = document.getElementById('trailer');
  // Phones and tablets get the game full-page: touch controls, rotation and fullscreen all work better there.
  const touchFirst = matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches;
  let iframe = null;

  function launch() {
    if (touchFirst) { location.href = GAME_URL; return; }
    if (iframe) { iframe.focus(); return; }
    frame.classList.add('loading');
    iframe = document.createElement('iframe');
    iframe.title = 'Hedgehog Heavy';
    iframe.src = GAME_URL;
    iframe.allow = 'fullscreen; gamepad; autoplay; pointer-lock';
    iframe.setAttribute('allowfullscreen', '');
    iframe.addEventListener('load', () => {
      cover.remove();
      frame.classList.remove('loading');
      iframe.focus();
    });
    frame.appendChild(iframe);
    if (trailer) trailer.pause();
  }

  cover.addEventListener('click', launch);
  document.querySelectorAll('[data-play]').forEach(a => a.addEventListener('click', e => {
    if (touchFirst) { e.preventDefault(); location.href = GAME_URL; return; }
    e.preventDefault();
    frame.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(launch, 450);
  }));

  document.getElementById('btn-full').addEventListener('click', () => {
    if (touchFirst) { location.href = GAME_URL; return; }
    launch();
    const el = frame;
    (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el);
    iframe?.focus();
  });

  // Keep the trailer running only while it's on screen and the game isn't.
  if (trailer && 'IntersectionObserver' in window) {
    new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !iframe) trailer.play().catch(() => {});
      else trailer.pause();
    }, { threshold: 0.2 }).observe(trailer);
  }

  // Scroll reveal
  const items = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const io = new IntersectionObserver(entries => {
      for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    items.forEach((el, i) => { el.style.transitionDelay = `${(i % 4) * 70}ms`; io.observe(el); });
  } else items.forEach(el => el.classList.add('in'));
})();
