// Forsiden: én side per skjerm, og alt i 3D-scenen er en funksjon av scrollposisjonen.
// I pose() er p = 0 Gul bolle, så DJ-siden er -2, velkomstsiden -1 og UV-siden 4.
import * as T from 'three';

const root = document.documentElement, pages = [...document.querySelectorAll('.page')], links = [...document.querySelectorAll('nav a')];
const theme = document.querySelector('meta[name=theme-color]');
const calm = matchMedia('(prefers-reduced-motion:reduce)');
const LAST = pages.length - 1, DJ = 0, HI = 1, VIN = 3; // DJ-siden, velkomstsiden og Vinprofil
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const seg = (p, a, b) => { const t = clamp((p - a) / (b - a)); return t * t * (3 - 2 * t) };
const where = () => clamp(scrollY / pages[0].offsetHeight, 0, LAST);

/* ---------- Fingeren styrer: aim følger bevegelsen din, pos glir etter, og scenen tegner pos ---------- */
const GLIDE = 1700;  // ms for en hel side når du slipper, eller trykker på en prikk
const SPEED = 1;     // høyeste fart i sider per sekund, så et kjapt sveip ikke hopper over animasjonen
const pager = () => !calm.matches, feet = pages.map(s => s.querySelector('.foot'));
let pageH = pages[0].offsetHeight, pos = where(), aim = pos, base = Math.round(pos), lo = 0, hi = LAST;
let run = null, chase = null, touch = null, wheelEnd = 0, renderer;
const idle = () => !run && !touch && !wheelEnd && aim === pos;
function go(i, ms, v = 0) { // v = fart i sider per ms idet du slipper
  i = clamp(i, 0, LAST);
  if (calm.matches) { scrollTo(0, pages[i].offsetTop); return }
  if (run && base === i) return;
  base = i; run = null;
  const d = i - aim, far = Math.abs(d);
  if (far < .0005) { aim = i; return }
  ms ??= GLIDE * (far < 1 ? Math.max(.35, far) : 1 + (far - 1) * .45);
  run = { from: aim, d, ms, v: clamp(v * ms / d, 0, 2.4), t0: performance.now() };
}
// Ta tak i det som er på skjermen nå. Én bevegelse kommer aldri lenger enn til nabosiden.
function grab() {
  chase = run && { to: base, way: Math.sign(run.d), t: performance.now() };
  if (run) { run = null; aim = pos }
  const near = Math.round(aim), at = Math.abs(aim - near) < .2;
  lo = Math.max(0, at ? near - 1 : Math.floor(aim)); hi = Math.min(LAST, at ? near + 1 : Math.ceil(aim));
}
const pull = px => aim = clamp(aim + px / pageH, lo, hi);
function release(v) {
  const near = Math.round(aim), a = Math.floor(aim), f = aim - a;
  // Et nytt, kjapt sveip samme vei før siden er fremme betyr én side til
  if (chase && Math.sign(v) === chase.way && Math.abs(v) > .0002 && performance.now() - chase.t < 250) return go(chase.to + chase.way, undefined, v);
  if (Math.abs(aim - near) < .003) return go(near);
  // Et sveip bestemmer retningen. Stopper du først, avgjør det hvor langt du har dratt.
  go(clamp(Math.abs(v) > .0002 ? a + (v > 0) : a + (base <= a ? f > .25 : f > .75), lo, hi), undefined, v);
}
let last = performance.now();
function tick(now) {
  requestAnimationFrame(tick);
  const dt = clamp((now - last) / 1000, 0, .05); last = now;
  if (calm.matches) return;
  if (run) {
    const t = clamp((now - run.t0) / run.ms);
    aim = run.from + run.d * (t * t * (3 - 2 * t) + run.v * t * (1 - t) ** 2);
    if (t === 1) { aim = base; run = null }
  }
  if (aim === pos) return;
  const most = Math.max(SPEED, run ? Math.abs(run.d) / run.ms * 1600 : 0) * dt;
  pos += clamp((aim - pos) * (1 - Math.exp(-dt * (touch ? 30 : 9))), -most, most);
  if (Math.abs(aim - pos) < .0004) pos = aim;
  scrollTo(0, pos * pageH);
}
requestAnimationFrame(tick);

const zoomed = () => visualViewport.scale > 1.01; // knipezoom skal kunne panoreres fritt
visualViewport.addEventListener('resize', () => root.classList.toggle('zoomed', zoomed()));
const letGo = e => {
  if (!touch) return;
  const [first] = touch.trail, end = touch.trail.at(-1), still = e.timeStamp - end.t > 70, ms = end.t - first.t;
  touch = null; release(still || ms < 8 ? 0 : (first.y - end.y) / ms / pageH);
};
addEventListener('touchstart', e => {
  if (!pager() || e.touches.length > 1 || zoomed()) return letGo(e);
  grab(); touch = { on: false, trail: [{ t: e.timeStamp, y: e.touches[0].clientY }] };
}, { passive: true });
addEventListener('touchmove', e => {
  if (!touch) return;
  const y = e.touches[0].clientY, t = e.timeStamp, prev = touch.trail.at(-1);
  if (!touch.on) { if (Math.abs(y - prev.y) < 6) return; touch.on = true; touch.trail = [{ t, y }]; return } // et trykk er ikke et sveip
  if (e.cancelable) e.preventDefault();
  pull(prev.y - y);
  touch.trail.push({ t, y }); while (t - touch.trail[0].t > 90) touch.trail.shift();
}, { passive: false });
addEventListener('touchend', letGo); addEventListener('touchcancel', letGo);

// Ett sveip på trackpaden flytter høyst én side. Etter fingeren kommer et langt etterslep, og det kan være
// ujevnt eller ha hull. Derfor låses hjulet når siden er bestemt, til du løfter og begynner på nytt.
let lastWheel = -1e4, locked = false, tail = false, way = 0, flow = 0, low = 0, moved = 0;
const lock = () => { locked = true; low = flow };
addEventListener('wheel', e => {
  if (!pager() || e.ctrlKey || zoomed()) return;
  e.preventDefault();
  const dy = e.deltaY * [1, 16, pageH][e.deltaMode], mag = Math.abs(dy), gap = e.timeStamp - lastWheel;
  if (!dy) return;
  lastWheel = e.timeStamp;
  flow = gap > 180 ? mag : mix(flow, mag, .3); low = Math.min(low, flow);
  // Nytt sveip: en pause, motsatt vei, eller tydelig ny fart etter at siden er kommet på plass
  const again = locked && (Math.sign(dy) !== way && mag > 3 || Math.abs(base - pos) < .1 && flow > low * 2.5 + 12);
  if (gap > 180 || again) { locked = false; moved = 0; tail = gap > 180 && gap < 900; if (!tail) grab() }
  if (locked) return;
  way = Math.sign(dy);
  if (tail) { if (Math.abs(moved += dy) < 14) return; tail = false; grab() } // siste rest av forrige sveip skal ikke bla
  pull(dy);
  clearTimeout(wheelEnd); wheelEnd = 0;
  if (aim === lo || aim === hi) { base = aim; lock() } else wheelEnd = setTimeout(() => { wheelEnd = 0; lock(); release(way * .0004) }, 180);
}, { passive: false });
addEventListener('keydown', e => {
  if (!pager() || e.metaKey || e.ctrlKey || e.altKey) return;
  const to = { ArrowDown: base + 1, PageDown: base + 1, ' ': base + (e.shiftKey ? -1 : 1), ArrowUp: base - 1, PageUp: base - 1, Home: 0, End: LAST }[e.key];
  if (to !== undefined) { e.preventDefault(); if (!e.repeat) go(to) }
});
document.querySelectorAll('a[href^="#"]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); history.replaceState(null, '', a.hash); go(pages.findIndex(s => '#' + s.id === a.hash)) }));
// Rullefelt, søk i siden og tabulator flytter siden utenom motoren.
addEventListener('scroll', () => { if (idle() && Math.abs(scrollY - pos * pageH) > 1.5) pos = aim = where() }, { passive: true });
addEventListener('scrollend', () => { if (pager() && idle()) go(Math.round(pos), 700) });
pages.forEach((s, i) => s.addEventListener('focusin', () => { if (base !== i || (idle() && where() !== i)) go(i, 700) }));
addEventListener('resize', () => { pageH = pages[0].offsetHeight; if (pager()) scrollTo(0, pos * pageH) });
const setPager = () => root.classList.toggle('pager', pager());
calm.addEventListener('change', setPager); setPager();

/* ---------- Spilledatoer ---------- */
let party = 0, alle = 0; // party: 1 mens du peker på en dato, da koker det på miksepulten. alle: 1 når hele listen er åpen
{
  const box = document.getElementById('gigs'), today = new Date().toLocaleDateString('sv');
  const mer = document.getElementById('mer'), igjen = [...box.children].filter(li => li.dataset.dato >= today);
  const neste = igjen.slice(0, 3); // den tredje toner ut, så det ser ut som listen fortsetter
  let rows;
  const vis = () => {
    rows = alle ? igjen : neste; [...box.children].forEach(li => { li.hidden = !rows.includes(li); li.classList.toggle('ut', !alle && !mer.hidden && li === rows[2]); li.style.animationDelay = rows.indexOf(li) * 18 + 'ms' });
    box.style.setProperty('--n', Math.max(1, rows.length)); box.classList.toggle('alle', !!alle); mer.textContent = alle ? 'Se mindre' : 'Se mer'; mer.setAttribute('aria-expanded', !!alle);
  };
  mer.hidden = neste.length === igjen.length; mer.onclick = () => { alle = 1 - alle; pick(); vis() };
  // Linjene vokser etter hvor nær musa er, som i Dock på Mac. Målt mot hvileplassene, så de ikke flytter seg unna musa
  const pick = y => {
    const r = box.getBoundingClientRect(), h = r.height / rows.length, at = y === undefined ? -9 : (y - r.top) / h;
    rows.forEach((li, i) => { li.style.setProperty('--g', seg(1 - Math.abs(i + .5 - at) / 2.4, 0, 1).toFixed(3)); li.firstChild.classList.toggle('on', i === Math.floor(at)) });
    party = at < 0 ? 0 : 1;
  };
  const flat = () => getComputedStyle(box).display === 'grid'; // to spalter på liggende mobil: ingen linjer vokser, bare stedet vises
  const mid = li => { if (flat()) return rows.forEach(r => r.firstChild.classList.toggle('on', r === li)); const r = box.getBoundingClientRect(); pick(r.top + (rows.indexOf(li) + .5) * r.height / rows.length) };
  box.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') return; if (flat()) { const li = e.target.closest('li'); if (li) mid(li) } else pick(e.clientY) });
  box.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') pick() });
  box.addEventListener('click', e => { const li = e.target.closest('li'); if (li) e.pointerType === 'touch' && li.firstChild.classList.contains('on') ? pick() : mid(li) }); // nytt trykk på samme dato slår av igjen
  box.addEventListener('focusin', e => { if (e.target.matches(':focus-visible')) mid(e.target.closest('li')) });
  vis();
  box.addEventListener('focusout', () => pick());
}

/* ---------- Booking ---------- */
const BOOK_TIL = 'https://formsubmit.co/ajax/67bc66b43ccd8cc82ee22c733c2d31ca'; // FormSubmit sender skjemaet videre som e-post. Koden står for adressen
const BOOK_LAGRE = 'https://qcxxtvzarpxstlmyguqi.supabase.co/rest/v1/bookinger', BOOK_NOKKEL = 'sb_publishable_5m5Hsz9YfHSPK1MZhsXiHA_GjlwYQrW'; // åpen nøkkel, kan bare legge inn (se booking.sql)
{
  const FEIL = 'Det gikk ikke å sende. Prøv igjen, eller skriv til meg på Instagram: jeppehr.', box = document.getElementById('booking'), form = box.querySelector('form'), info = form.querySelector('p'), send = form.querySelector('[type=submit]');
  document.getElementById('book').onclick = () => { if (box.classList.contains('sendt')) { box.classList.remove('sendt'); form.reset() } info.textContent = ''; box.showModal() };
  form.querySelector('[type=button]').onclick = () => box.close();
  form.onsubmit = async e => {
    e.preventDefault(); if (send.disabled) return;
    const data = new URLSearchParams(new FormData(form)); data.set('_subject', `Booking: ${data.get('event')}, ${data.get('navn')}`); send.disabled = true; info.textContent = 'Sender … det kan ta noen sekunder.';
    try {
      // Bookingen lagres i Supabase og sendes som e-post. Det holder at én av dem går bra. E-posten går som skjemadata, så vi slipper en treg forhåndssjekk
      const lagret = fetch(BOOK_LAGRE, { method: 'POST', headers: { apikey: BOOK_NOKKEL, 'Content-Type': 'application/json', Prefer: 'return=minimal' }, keepalive: true,
        body: JSON.stringify({ navn: data.get('navn'), epost: data.get('email'), telefon: data.get('telefon'), event: data.get('event') }) }).then(res => { if (!res.ok) throw 0; return true });
      const epost = fetch(BOOK_TIL, { method: 'POST', headers: { Accept: 'application/json' }, body: data, keepalive: true }).then(async res => { if (!res.ok || String((await res.json()).success) !== 'true') throw 0; return true });
      const svar = Promise.any([lagret, epost]);
      const sikker = await Promise.race([svar, new Promise(r => setTimeout(r, 12000, false))]);
      box.classList.add('sendt'); info.textContent = sikker ? 'Takk! Forespørselen er sendt, og du hører fra meg.' : 'Takk! Forespørselen er sendt, men jeg har ikke fått bekreftet at den kom fram. Hører du ikke fra meg, skriv på Instagram: jeppehr.';
      if (!sikker) svar.then(() => { if (box.classList.contains('sendt')) info.textContent = 'Takk! Forespørselen er sendt, og du hører fra meg.' }, () => { box.classList.remove('sendt'); info.textContent = FEIL; box.scrollTop = 1e4 });
    } catch { info.textContent = FEIL }
    send.disabled = false;
  };
  for (const t of ['touchstart', 'touchmove', 'wheel', 'keydown']) box.addEventListener(t, e => e.stopPropagation(), { passive: true }); // sidene bak skal stå stille
}

/* ---------- Farger og tekst ---------- */
const bgs = pages.map(s => s.style.getPropertyValue('--c').trim()), inks = pages.map(s => s.style.getPropertyValue('--i').trim());
const bar = document.querySelector('header'); let current = -1, top = -1;
function chrome(p) {
  // Teksten viker mens gjenstandene skifter form, så ingenting ligger over dem.
  if (renderer) feet.forEach((f, i) => { f.style.opacity = pager() ? 1 - clamp((Math.abs(p - i) - .08) / .2) : 1 });
  const near = Math.round(p), over = Math.floor(p + .04);
  if (over !== top) { top = over; bar.style.color = inks[over] }
  bar.classList.toggle('off', Math.abs(p - HI) < .35);
  if (near !== current) {
    current = near;
    root.style.setProperty('--ink', inks[near]); root.style.setProperty('--nav', pages[near].style.getPropertyValue('--n') || inks[near]); root.style.setProperty('--bg', bgs[near]);
    theme.content = bgs[near];
    links.forEach((a, k) => k === near ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'));
  }
}

try { renderer = new T.WebGLRenderer({ canvas: document.getElementById('scene'), antialias: true, powerPreference: 'high-performance' }) }
catch { /* Uten WebGL står fargesidene og lenkene igjen. */ }
if (renderer) start(); else addEventListener('scroll', () => chrome(where()), { passive: true });

async function start() {
  await Promise.race([Promise.all([document.fonts.load('900 expanded 80px Anybody', 'Gulø'), document.fonts.load('700 40px Caveat', 'Bø')]), new Promise(r => setTimeout(r, 2500))]).catch(() => {});

  renderer.toneMapping = T.NeutralToneMapping; renderer.toneMappingExposure = .95;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(30, 1, .1, 60); cam.position.z = 12;

  /* Studio: tre lysflater som gir refleksene i lakk og glass. */
  {
    const s = new T.Scene(); s.background = new T.Color(.42, .43, .46);
    const box = (w, h, x, y, z, k) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(k, k, k), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m) };
    box(9, 5, -5, 8, 4, 9); box(3, 11, 9, 1, 3, 6); box(2, 10, -10, 0, 0, 5); box(14, 3, 0, -8, 3, .9);
    const pm = new T.PMREMGenerator(renderer); scene.environment = pm.fromScene(s, .02).texture; pm.dispose();
  }
  const sun = new T.DirectionalLight(0xffffff, 2.3); sun.position.set(-3.4, 5.6, 10.5); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024); sun.shadow.radius = 5; sun.shadow.bias = -.0004; sun.shadow.normalBias = .03;
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 26 }); scene.add(sun);
  const wall = new T.Mesh(new T.PlaneGeometry(60, 40), new T.ShadowMaterial({ opacity: .2, depthWrite: false })); wall.position.z = -2.1; wall.receiveShadow = true; scene.add(wall);

  const world = new T.Group(); scene.add(world);
  const shade = o => { o.traverse(m => { if (m.isMesh) m.castShadow = m.receiveShadow = true }); return o };
  const paint = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t };
  let seed = 7; const rnd = (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (b - a) * seed / 2147483647 };

  /* ---------- Ballen / bollen / sola ---------- */
  const ABSORB = 'vec3(2.6, 8.6, 7.1)', wet = { value: 0 }, disco = { value: 0 };
  const R = 1.3, ball = new T.Group(), lack = new T.MeshPhysicalMaterial({ color: '#FFCB00', roughness: .32, clearcoat: 1, clearcoatRoughness: .06, side: T.DoubleSide });
  lack.onBeforeCompile = s => { // wet = 1: samme vin i dråpen som i glasset. disco = 1: speilfliser i gull
    s.uniforms.wet = wet; s.uniforms.disco = disco;
    s.vertexShader = 'varying vec3 vFlis;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlis = position;');
    s.fragmentShader = 'uniform float wet, disco; uniform mat3 normalMatrix; varying vec3 vFlis;\n' + s.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.7, .3, .28) * exp(-${ABSORB} * abs(dot(normal, normalize(vViewPosition))) * 1.3), wet);
      if (disco > 0.) {
        vec3 q = normalize(vFlis); float D = PI / 26., rad = (floor(asin(clamp(q.y, -1., 1.)) / D) + .5) * D, antall = max(3., floor(PI2 * cos(rad) / D)), u = (atan(q.z, q.x) + PI) / PI2 * antall;
        float lon = (floor(u) + .5) / antall * PI2 - PI, tilf = fract(sin(dot(vec2(floor(u), rad), vec2(127.1, 311.7))) * 43758.5453);
        vec2 kant = abs(fract(vec2(u, asin(clamp(q.y, -1., 1.)) / D)) - .5); float fuge = smoothstep(.5, .43, max(kant.x, kant.y));
        vec3 flis = normalize(normalMatrix * vec3(cos(rad) * cos(lon), sin(rad), cos(rad) * sin(lon)) + (tilf - .5) * .09), v = normalize(vViewPosition), sp = reflect(-v, flis);
        normal = normalize(mix(normal, flis, disco)); roughnessFactor = mix(roughnessFactor, .16, disco); metalnessFactor = disco;
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.10, .03, .02), mix(vec3(1., .5, .08), vec3(1., .74, .26), tilf), fuge), disco);
        float glimt = pow(max(dot(sp, normalize(vec3(-.45, .62, .64))), 0.), 26.) + .8 * pow(max(dot(sp, normalize(vec3(.75, .1, .65))), 0.), 40.) + .5 * pow(max(dot(sp, normalize(vec3(-.2, -.7, .7))), 0.), 30.);
        totalEmissiveRadiance += disco * fuge * (vec3(1., .72, .3) * glimt * 1.5 + vec3(.32, .10, .03) * (.35 + tilf * .5));
      }`);
  };
  const half = (() => {
    const pts = [], th = .1, n = 40;
    for (let i = 0; i <= n; i++) { const a = i / n * Math.PI / 2; pts.push(new T.Vector2(Math.sin(a) * R, -Math.cos(a) * R)) }
    for (let i = 1; i < 8; i++) { const a = i / 8 * Math.PI; pts.push(new T.Vector2(R - th / 2 + Math.cos(a) * th / 2, Math.sin(a) * .035)) }
    for (let i = n; i >= 0; i--) { const a = i / n * Math.PI / 2; pts.push(new T.Vector2(Math.sin(a) * (R - th), -Math.cos(a) * (R - th))) }
    return new T.LatheGeometry(pts, 96);
  })();
  const bowl = new T.Mesh(half, lack), lid = new T.Mesh(half.clone(), lack); lid.rotation.x = Math.PI;
  { // Lokket kan trekkes ut til spissen på en dråpe
    const g = lid.geometry, P = g.attributes.position, tip = P.clone();
    for (let i = 0; i < P.count; i++) {
      const h = clamp(P.getY(i) / -R), u = Math.asin(h) / (Math.PI / 2), k = h > .9999 ? 0 : (1 - u * u) * (1 - .22 * u * u) / Math.sqrt(1 - h * h);
      tip.setXYZ(i, P.getX(i) * k, -R * 1.72 * u, P.getZ(i) * k);
    }
    const n = g.clone(); n.setAttribute('position', tip); n.computeVertexNormals();
    g.morphAttributes.position = [tip]; g.morphAttributes.normal = [n.attributes.normal]; lid.updateMorphTargets();
  }
  ball.add(bowl, lid); shade(ball); world.add(ball);

  const words = ['Brunost', 'Elg', 'Dugnad', 'Rulletrapp', 'Kongen', 'Slalåm', 'Vaffel', 'Tannlege', 'Bunad', 'Sjøorm', 'Trikk', 'Solbrent', 'Matpakke', 'Hytte', 'Måke', 'Ostehøvel', 'Påske', 'Badstue'];
  const slips = new T.Group(); ball.add(slips);
  const slipGeo = new T.PlaneGeometry(.78, .42, 12, 1);
  { const a = slipGeo.attributes.position; for (let i = 0; i < a.count; i++) a.setZ(i, .1 * Math.cos(a.getX(i) * 4.2)); slipGeo.computeVertexNormals() }
  words.forEach((w, i) => {
    const map = paint(384, 208, (c, W, H) => { c.fillStyle = '#fff'; c.fillRect(0, 0, W, H); c.fillStyle = '#16244F'; c.font = '700 84px Caveat, cursive'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(w, W / 2, H / 2, W - 40) });
    const m = new T.Mesh(slipGeo, new T.MeshStandardMaterial({ map, roughness: .85, side: T.DoubleSide }));
    const a = i / words.length * Math.PI * 2 + rnd(-.25, .25), inside = i % 3 === 2, r = inside ? rnd(.1, .7) : rnd(1.25, 2.35);
    m.userData = { from: new T.Vector3(Math.cos(a) * rnd(.05, .55), rnd(-.75, -.1), Math.sin(a) * rnd(.05, .55)),
      to: inside ? new T.Vector3(Math.cos(a) * r, rnd(-.25, .3), Math.sin(a) * r) : new T.Vector3(Math.cos(a) * r, rnd(.35, 1.75), Math.sin(a) * r * .55 + .3),
      r0: [rnd(-1, 1), rnd(-3, 3), rnd(-1, 1)], r1: [rnd(-.7, .3), rnd(-.5, .5), rnd(-.6, .6)], spin: rnd(-1, 1) * 5, late: rnd(0, .3) };
    slips.add(m);
  }); slips.children[1].userData.to.y -= .3; shade(slips); // «Elg» lå over «Brunost»

  /* ---------- Vinglasset ---------- */
  const glass = new T.Group(), prof = [[0, 0], [.2, .02], [.45, .12], [.72, .36], [.9, .7], [.95, 1.02], [.92, 1.35], [.84, 1.72], [.74, 2.1]];
  const curve = new T.SplineCurve(prof.map(a => new T.Vector2(...a))), inner = curve.getPoints(60);
  const radius = y => { for (let i = 1; i < inner.length; i++) if (inner[i].y >= y) { const a = inner[i - 1], b = inner[i]; return mix(a.x, b.x, (y - a.y) / (b.y - a.y || 1)) } return inner.at(-1).x };
  {
    const w = .03, pts = [new T.Vector2(0, -1.42), new T.Vector2(.74, -1.42), new T.Vector2(.77, -1.4), new T.Vector2(.74, -1.375), new T.Vector2(.3, -1.32), new T.Vector2(.09, -1.2), new T.Vector2(.055, -1), new T.Vector2(.05, -.4), new T.Vector2(.075, -.12), new T.Vector2(.2, -.03)];
    inner.slice(10).forEach(v => pts.push(new T.Vector2(v.x + w, v.y))); pts.push(new T.Vector2(.755, 2.12));
    [...inner].reverse().forEach(v => pts.push(new T.Vector2(v.x, v.y)));
    const g = new T.Mesh(new T.LatheGeometry(pts, 96), new T.MeshPhysicalMaterial({ color: '#fff', roughness: 0, transmission: 1, thickness: .45, ior: 1.48, dispersion: 1.5, envMapIntensity: 1.25 }));
    glass.add(g);
  }
  const A = 64, V = 18, C = 22, wineGeo = new T.BufferGeometry(), wineRows = V + C;
  wineGeo.setAttribute('position', new T.BufferAttribute(new Float32Array(wineRows * (A + 1) * 3), 3));
  { const ix = []; for (let r = 0; r < wineRows - 1; r++) for (let a = 0; a < A; a++) { const i = r * (A + 1) + a, j = i + A + 1; ix.push(i, j, i + 1, i + 1, j, j + 1) } wineGeo.setIndex(ix) }
  wineGeo.setAttribute('top', new T.BufferAttribute(Float32Array.from({ length: wineRows * (A + 1) }, (_, n) => Math.max(0, (Math.floor(n / (A + 1)) - V + 1) / C)), 1));
  wineGeo.setAttribute('thick', new T.BufferAttribute(new Float32Array(wineRows * (A + 1)), 1)); // fra flaten og ut til glasset
  // Vin farger lyset som går gjennom den: nesten svart der glasset er tykt, rubinrød der det er tynt.
  const wine = new T.Mesh(wineGeo, new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { back: { value: new T.Color(bgs[VIN]) }, bowl: { value: new T.Vector4() }, turn: { value: 0 } },
    vertexShader: `attribute float top, thick; varying float vTop, vR, vThick; varying vec3 vN, vV, vP, vEye;
      void main() { vTop = top; vThick = thick; vP = position; vEye = inverse(modelViewMatrix)[3].xyz; vR = length(position.xz); vec4 m = modelViewMatrix * vec4(position, 1.); vN = normalMatrix * normal; vV = -m.xyz; gl_Position = projectionMatrix * m; }`,
    fragmentShader: `uniform vec3 back; uniform vec4 bowl; uniform float turn; uniform mat3 normalMatrix; varying float vTop, vR, vThick; varying vec3 vN, vV, vP, vEye;
      float lamp(vec3 r, vec3 d, float w) { return smoothstep(1. - w, 1. - w * .4, dot(r, normalize(d))); }
      void main() {
        vec3 n = normalize(vN), v = normalize(vV); if (dot(n, v) < 0.) n = -n;
        float face = dot(n, v), surface = step(.0001, vTop), F = .03 + .97 * pow(1. - face, 5.);
        float across = 2. * vR * face, swirl = smoothstep(.05, .9, bowl.y), inner = 0., ang = atan(vP.z, vP.x);
        if (swirl > 0.) { // synslinjen går gjennom hulrommet i virvelen: trekk fra den biten, så lyset slipper gjennom der det er tomt
          vec3 d = normalize(vP - vEye); float a = max(bowl.y * dot(d.xz, d.xz), 1e-4), b = d.y - 2. * bowl.y * dot(vP.xz, d.xz) - dot(bowl.zw, d.xz), e = vP.y - bowl.x - bowl.y * dot(vP.xz, vP.xz) - dot(bowl.zw, vP.xz), q = b * b + 4. * a * e;
          if (q > 0.) { q = sqrt(q); float near = max((b - q) / (2. * a), 0.), gap = max(0., min((b + q) / (2. * a), across) - near); across -= swirl * gap;
            vec3 at = vP + d * near, m = normalize(normalMatrix * vec3(-2. * bowl.y * at.xz - bowl.zw, 1.).xzy), k = reflect(-v, dot(m, v) < 0. ? -m : m); // innsiden av virvelen blinker også
            inner = swirl * smoothstep(0., .3, gap) * (lamp(k, vec3(-.3, .72, .5), .16) + lamp(k, vec3(.8, .3, .5), .1)); }
        }
        float deep = mix(across, mix(.34 + 1.9 * smoothstep(0., .5, vTop), vThick * 1.5, swirl), surface);
        deep = mix(deep, max(.58, (1. + 5.5 * smoothstep(.3, 5., bowl.y)) * deep) * (1. + .36 * sin(2. * ang - turn + vP.y * 3.4) + .2 * sin(5. * ang - turn * 1.6 - vP.y * 5.)), swirl); // striper som løper rundt med vinen
        vec3 c = back * mix(vec3(1.), vec3(.95, .6, .5), mix(1., smoothstep(0., .22, deep), swirl)) * exp(-${ABSORB} * deep) + vec3(.0075, .0004, .0012);
        float glow = pow(max(dot(n, normalize(vec3(.55, -.75, .35))), 0.), 4.) * (1. - surface); // lyset samler seg nede på skyggesiden
        c += vec3(.07, .0015, .003) * glow;
        // Blank væske: studiolampene speiler seg, og ringene på overflaten bryter speilbildet
        vec3 r = reflect(-v, n);
        float light = lamp(r, vec3(-.3, .72, -.62), .1) + lamp(r, vec3(-.5, .8, .4), .09) + .6 * lamp(r, vec3(.95, .12, .1), .05);
        c += mix(vec3(.05, .035, .035), vec3(.62, .55, .55), surface) * light * (F + .12) + back * F * .16 * surface + vec3(.5, .2, .2) * inner * exp(-1.6 * deep) * (1. - surface);
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` }));
  wine.frustumCulled = false; glass.add(wine);
  // Vinen under en virvel: flaten er en skål, y = h + k * r². Jo brattere skål, jo mer samles vinen i et bånd der glasset er bredest, og bunnen blir tom
  const cross = (f, lo, hi) => { for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; if (f(m)) lo = m; else hi = m } return (lo + hi) / 2 }; // f er sann ved lo og usann ved hi
  function pour(level, tx, tz, ring = 0, t = 0, suck = 0) { // ring = hvor urolig overflaten er, suck = 0–1: hvor hardt virvelen presser vinen ut til siden
    wine.visible = level > .03; if (!wine.visible) return;
    const k = 21 * suck ** 1.8, crest = mix(level, 1.52, suck), h = crest - k * radius(crest) ** 2;
    const P = wineGeo.attributes.position, D = wineGeo.attributes.thick, edge = radius(level); let n = 0;
    wine.material.uniforms.bowl.value.set(h, k, tx, tz);
    const rims = Array.from({ length: A + 1 }, (_, a) => {
      const th = a / A * Math.PI * 2, cx = Math.cos(th), sz = Math.sin(th), lean = cx * tx + sz * tz;
      let hi = clamp(level + lean * edge, .02, 2.05), lo = 0;
      if (k > .01) {
        const wet = y => { const r = radius(y); return h + k * r * r + lean * r > y }; let y = 2.05;
        while (y > .1 && !wet(y)) y -= .1; hi = cross(wet, y, y + .1);
        while (y > 0 && wet(y)) y -= .1; lo = y > 0 ? Math.min(hi, cross(v => !wet(v), y, y + .1)) : 0; // her slipper vinen bunnen
      }
      return { cx, sz, lean, hi, lo, R1: radius(hi), R0: lo && radius(lo) };
    });
    for (let r = 0; r < wineRows; r++) for (let a = 0; a <= A; a++) {
      const { cx, sz, lean, hi, lo, R1, R0 } = rims[a], th = a / A * Math.PI * 2, q = r < V ? 0 : (r - V + 1) / C, rr = mix(R1, R0, q);
      const y = (r < V ? mix(lo, hi, r / (V - 1)) : k > .01 ? h + k * rr * rr + lean * rr : mix(hi, level, q)) + (q && ring * (Math.cos((1 - q) * 15 - t * 170) * (.35 + q * q) + .5 * Math.sin(3 * th + t * 60) * q * (1 - q) * 4) * Math.min(1, q * 6));
      const rad = (r < V ? radius(y) : rr) * .985;
      D.setX(n, Math.max(0, radius(y) - rad)); P.setXYZ(n++, cx * rad, y + .012, sz * rad);
    }
    P.needsUpdate = D.needsUpdate = true; wineGeo.computeVertexNormals();
  }
  world.add(glass); wine.castShadow = true;
  // Virvelen: glasset (gx, gz) følger musa, og vinen (x, z) henger etter i en fjær med litt demping. Kjører du i sirkel, løper bølgen rundt som på vinsmaking
  const swirl = { gx: 0, gz: 0, x: 0, z: 0, vx: 0, vz: 0, turn: 0, suck: 0, phase: 0 };
  function stir(dt, ax, az) {
    const W0 = 7.5, o = swirl;
    for (let n = Math.ceil(dt * 120), h = dt / n; n > 0; n--) {
      const f = 1 - Math.exp(-14 * h), dx = (ax - o.gx) * f, dz = (az - o.gz) * f; o.gx += dx; o.gz += dz;
      o.vx += (W0 * W0 * (o.gx - o.x) + 1.3 * (dx / h - o.vx)) * h; o.vz += (W0 * W0 * (o.gz - o.z) + 1.3 * (dz / h - o.vz)) * h;
      o.x += o.vx * h; o.z += o.vz * h;
      const x = o.x - o.gx, z = o.z - o.gz, m = x * x + z * z;
      o.turn = mix(o.turn, (x * (o.vz - dz / h) - z * (o.vx - dx / h)) / (m + .003), 1 - Math.exp(-5 * h)); // hvor fort bølgen løper rundt; risting fram og tilbake gir null
      const pull = Math.tanh(Math.sqrt(m) * 4) * clamp(Math.abs(o.turn) / 7) ** 1.5; o.phase += o.turn * h; o.suck = mix(o.suck, pull, 1 - Math.exp(-(pull > o.suck ? 2.6 : 1.3) * h));
    }
    return Math.hypot(o.x - o.gx, o.z - o.gz) + Math.hypot(o.vx, o.vz) * .1 + o.suck > .008; // sant så lenge vinen er i bevegelse
  }

  /* Strålen, kronen og dråpene. Alt er en funksjon av p, så spruten går baklengs når du sveiper tilbake. */
  const juice = new T.MeshPhysicalMaterial({ color: '#4C0310', emissive: '#180003', roughness: .3, specularIntensity: .35, clearcoat: .75, clearcoatRoughness: .02, envMapIntensity: .55, side: T.DoubleSide });
  juice.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      diffuseColor.rgb *= mix(vec3(2.6, 1.5, 1.7), vec3(.55), abs(dot(normal, normalize(vViewPosition))));`) }; // lysere rød i kantene, der væsken er tynn
  const grid = (cols, rows) => { // et rør vi former selv hvert bilde
    const g = new T.BufferGeometry(), ix = []; g.setAttribute('position', new T.BufferAttribute(new Float32Array((cols + 1) * rows * 3), 3));
    for (let r = 0; r < rows - 1; r++) for (let a = 0; a < cols; a++) { const i = r * (cols + 1) + a, j = i + cols + 1; ix.push(i, i + 1, j, i + 1, j + 1, j) } g.setIndex(ix);
    const m = new T.Mesh(g, juice); m.frustumCulled = false; m.castShadow = true; m.visible = false;
    m.form = f => { const P = g.attributes.position; let n = 0; for (let r = 0; r < rows; r++) for (let a = 0; a <= cols; a++) P.setXYZ(n++, ...f(r / (rows - 1), a % cols / cols * Math.PI * 2)); P.needsUpdate = true; g.computeVertexNormals() };
    return m;
  };
  const jet = grid(18, 40), crown = grid(88, 14), DROPS = 46, spray = new T.InstancedMesh(new T.SphereGeometry(1, 14, 10), juice, DROPS); world.add(jet); glass.add(crown, spray);
  spray.frustumCulled = false; spray.castShadow = true;
  const flung = Array.from({ length: DROPS }, (_, i) => ({ a: i * 2.4 + rnd(-.3, .3), out: rnd(.35, 1.25), up: i % 7 ? rnd(2.2, 4.4) : rnd(5, 5.9), at: i < 30 ? rnd(.7, .725) : rnd(.74, .86), size: rnd(.016, .052) * (i % 5 ? 1 : 1.35) })), DM = new T.Matrix4();
  function splash(p, level, top) {
    const on = p > .59 && p < .96, inside = y => y < 2.08 ? radius(clamp(y, 0, 2.08)) * .95 : 9;
    jet.visible = on; crown.visible = p > .7 && p < .87; spray.visible = p > .7 && p < .98;
    if (jet.visible) { // tyngdekraften strekker strålen tynnere nedover
      const front = clamp((p - .6) / .1), tail = clamp((p - .855) / .09), floor = glass.position.y + level * .98 + .02, hi = mix(top, floor, tail * tail), lo = Math.max(floor, mix(top, floor - .02, front * front));
      if (hi - lo < .02) jet.visible = false; else jet.form((u, th) => { const y = mix(hi, lo, u), end = Math.min(1, u * 7 + (tail ? 0 : 1), front < 1 ? (1 - u) * 9 : 1), r = (.115 / Math.sqrt(1 + (top - y) * 1.1) + Math.sin(y * 8 + p * 150) * .009 + Math.sin(th * 2 + y * 5) * .008) * Math.sqrt(end) * Math.min(1, ball.scale.x * 3 + u * 5) + .001; return [Math.cos(th) * r, y, Math.sin(th) * r] });
    }
    if (crown.visible) {
      const t = (p - .7) / .17, tall = .78 * Math.sin(Math.PI * t ** .72), wide = .16 + .62 * t ** .55;
      crown.form((u, th) => {
        const tip = 1 + u ** 2 * (.24 * Math.cos(7 * th + 1) + .1 * Math.cos(11 * th) + .16 * Math.cos(3 * th + 2)), y = level - .03 + tall * u * tip, r = Math.min(wide * (.86 + .5 * u * u) * (1 + .05 * Math.cos(9 * th + 1) * u), inside(y));
        return [Math.cos(th) * r, y, Math.sin(th) * r];
      });
    }
    if (spray.visible) {
      flung.forEach((d, i) => {
        const t = (p - d.at) * 8.5, y = level * .8 + d.up * t - 5 * t * t, far = .1 + d.out * t, vy = d.up - 10 * t, r = i % 7 ? Math.min(far, inside(y)) : far, k = t <= 0 || (y < level && r < .95) || y < -3 ? 0 : d.size * Math.min(1, t * 9);
        DM.makeScale(k, k * (1 + Math.min(1.3, Math.abs(vy) * .22)), k).setPosition(Math.cos(d.a) * r, y, Math.sin(d.a) * r); spray.setMatrixAt(i, DM);
      }); spray.instanceMatrix.needsUpdate = true;
    }
  }

  /* ---------- Kort og mobiler ---------- */
  const SUIT = {
    h: new Path2D('M50 90C20 62 6 46 6 29 6 15 16 7 28 7c9 0 17 5 22 14C55 12 63 7 72 7c12 0 22 8 22 22 0 17-14 33-44 61z'),
    d: new Path2D('M50 4L86 50 50 96 14 50z'),
    s: new Path2D('M50 5C66 26 92 40 92 60c0 12-9 20-20 20-7 0-13-3-17-8 1 10 5 17 12 22H33c7-5 11-12 12-22-4 5-10 8-17 8C17 80 8 72 8 60 8 40 34 26 50 5z'),
    c: new Path2D('M50 5a20 20 0 0 1 15 33 20 20 0 1 1-10 34c1 10 5 17 12 22H33c7-5 11-12 12-22a20 20 0 1 1-10-34A20 20 0 0 1 50 5z')
  };
  const suit = (c, s, x, y, k) => { c.save(); c.translate(x, y); c.scale(k / 100, k / 100); c.fill(SUIT[s]); c.restore() };
  const card = (c, x, y, w, h, rank, s) => {
    c.fillStyle = '#fff'; c.beginPath(); c.roundRect(x, y, w, h, w * .09); c.fill();
    c.fillStyle = s === 'h' || s === 'd' ? '#D7261E' : '#15171C';
    const corner = () => { c.font = `800 ${w * .27}px Anybody, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'top'; c.fillText(rank, x + w * .17, y + w * .08, w * .27); suit(c, s, x + w * .085, y + w * .37, w * .17) };
    corner(); c.save(); c.translate(2 * x + w, 2 * y + h); c.rotate(Math.PI); corner(); c.restore();
    suit(c, s, x + w * .24, y + h / 2 - w * .26, w * .52);
  };
  const rr = (w, h, r) => { const s = new T.Shape(), x = -w / 2, y = -h / 2; s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0); s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2); s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI); s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5); return s };
  const face = (w, h, r) => { const g = new T.ShapeGeometry(rr(w, h, r), 10), P = g.attributes.position, U = g.attributes.uv; for (let i = 0; i < P.count; i++) U.setXY(i, P.getX(i) / w + .5, P.getY(i) / h + .5); return g };
  const slab = (w, h, r, d, b) => { const g = new T.ExtrudeGeometry(rr(w - 2 * b, h - 2 * b, r - b), { depth: d - 2 * b, bevelSize: b, bevelThickness: b, bevelSegments: 4, curveSegments: 10 }); g.translate(0, 0, -d / 2 + b); return g };

  const phones = new T.Group(); world.add(phones);
  {
    const body = slab(1.06, 2.16, .17, .11, .025), scr = face(.98, 2.08, .135), metal = new T.MeshPhysicalMaterial({ color: '#20242B', metalness: .85, roughness: .28, clearcoat: .6 });
    [['7', 'h'], ['8', 'h'], ['9', 'h'], ['10', 'h'], ['J', 'h']].forEach(([r, s]) => {
      const map = paint(512, 1088, (c, W, H) => {
        c.fillStyle = '#12432F'; c.fillRect(0, 0, W, H); card(c, 36, 150, W - 72, (W - 72) * 1.5, r, s);
        c.fillStyle = '#F7C548'; c.beginPath(); c.roundRect(36, H - 190, W - 72, 104, 52); c.fill();
        c.fillStyle = '#10261C'; c.font = '800 44px Anybody, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('Legg kortet', W / 2, H - 136);
        c.fillStyle = '#000'; c.beginPath(); c.roundRect(W / 2 - 70, 34, 140, 40, 20); c.fill();
      });
      const g = new T.Group(), m = new T.Mesh(scr, new T.MeshPhysicalMaterial({ color: '#000', emissive: '#fff', emissiveMap: map, emissiveIntensity: .92, roughness: .16, envMapIntensity: .55 }));
      m.position.z = .0565; g.add(new T.Mesh(body, metal), m); phones.add(g);
    }); shade(phones);
  }

  const deck = new T.Group(), N = 26; world.add(deck);
  {
    const W = .92, H = 1.32, edge = slab(W, H, .075, .016, .003), f = face(W, H, .075), ranks = ['A', 'K', 'Q', 'J', '10', '9', '8', '7', '6', '5', '4', '3', '2'], paper = new T.MeshStandardMaterial({ color: '#F6F4EF', roughness: .6 });
    const back = new T.MeshPhysicalMaterial({ roughness: .4, clearcoat: .4, map: paint(256, 368, (c, w, h) => {
      c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); c.fillStyle = '#17357E'; c.beginPath(); c.roundRect(14, 14, w - 28, h - 28, 12); c.fill(); c.clip();
      c.strokeStyle = '#fff'; c.lineWidth = 3; for (let i = -h; i < w + h; i += 26) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i + h, h); c.moveTo(i, h); c.lineTo(i + h, 0); c.stroke() } }) });
    for (let i = 0; i < N; i++) {
      const g = new T.Group(), map = paint(256, 368, c => card(c, 0, 0, 256, 368, ranks[i % 13], 'hsdc'[(i + (i / 13 | 0)) % 4]));
      const a = new T.Mesh(f, new T.MeshPhysicalMaterial({ map, roughness: .75, envMapIntensity: .6 })), b = new T.Mesh(f, back);
      a.position.z = .0085; b.position.z = -.0085; b.rotation.y = Math.PI; g.add(new T.Mesh(edge, paper), a, b); deck.add(g);
    } shade(deck);
  }

  /* ---------- Solstråler og briller ---------- */
  const rays = new T.Group(), rayMat = new T.MeshPhysicalMaterial({ color: '#FFCB00', roughness: .32, clearcoat: 1, clearcoatRoughness: .06 }), rayGeo = new T.CapsuleGeometry(.105, .36, 8, 20);
  for (let i = 0; i < 14; i++) { const g = new T.Group(); g.rotation.z = i / 14 * Math.PI * 2; g.add(new T.Mesh(rayGeo, rayMat)); rays.add(g) }
  shade(rays); world.add(rays);
  const specs = new T.Group(), arms = [];
  {
    const black = new T.MeshPhysicalMaterial({ color: '#0B0C10', roughness: .18, clearcoat: 1, clearcoatRoughness: .04, side: T.DoubleSide }), lensM = new T.MeshPhysicalMaterial({ roughness: .08, clearcoat: 1, side: T.DoubleSide, map: paint(256, 256, (c, w, h) => {
      const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#0A1020'); g.addColorStop(.55, '#25407A'); g.addColorStop(1, '#FF8A3C'); c.fillStyle = g; c.fillRect(0, 0, w, h);
      c.fillStyle = 'rgba(255,255,255,.55)'; c.beginPath(); c.moveTo(66, 0); c.lineTo(112, 0); c.lineTo(52, h); c.lineTo(6, h); c.fill(); c.beginPath(); c.moveTo(130, 0); c.lineTo(146, 0); c.lineTo(86, h); c.lineTo(70, h); c.fill() }) });
    const lens = k => { const s = new T.Shape(); s.moveTo(-.5 * k, .34 * k); s.bezierCurveTo(-.2 * k, .42 * k, .3 * k, .42 * k, .52 * k, .32 * k); s.bezierCurveTo(.56 * k, -.05 * k, .4 * k, -.42 * k, .02 * k, -.42 * k); s.bezierCurveTo(-.36 * k, -.42 * k, -.5 * k, -.1 * k, -.5 * k, .34 * k); return s };
    [-1, 1].forEach(d => {
      const s = lens(1.12), hole = lens(.92); s.holes.push(hole);
      const frame = new T.Mesh(new T.ExtrudeGeometry(s, { depth: .07, bevelSize: .03, bevelThickness: .03, bevelSegments: 5, curveSegments: 24 }), black), gl = new T.Mesh(new T.ShapeGeometry(lens(.96), 24), lensM), U = gl.geometry.attributes.uv;
      for (let i = 0; i < U.count; i++) U.setXY(i, .5 + d * U.getX(i) * .95, U.getY(i) * 1.2 + .5);
      gl.position.z = .055; const eye = new T.Group(); eye.add(frame, gl); eye.scale.x = d; eye.position.x = d * .68; eye.rotation.y = d * .1; specs.add(eye);
      const hinge = new T.Group(), arm = new T.Mesh(new T.BoxGeometry(.07, .13, 1.7, 1, 1, 1), black); arm.position.z = -.85; hinge.add(arm); hinge.position.set(d * 1.27, .3, .02); hinge.userData.d = d; arms.push(hinge); specs.add(hinge);
    });
    const br = new T.Mesh(new T.TorusGeometry(.17, .05, 12, 24, Math.PI), black); br.position.set(0, .16, .05); specs.add(br);
    shade(specs); world.add(specs);
  }


  /* ---------- DJ: solnedgang over fjellet, to spillere og en mikser ---------- */
  const sky = new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShaderMaterial({ depthWrite: false, uniforms: { sun: { value: new T.Vector4() }, day: { value: 1 }, spin: { value: 0 } },
    vertexShader: 'varying vec2 u;void main(){u=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform vec4 sun; uniform float day, spin; varying vec2 u;
      void main() {
        vec3 c = mix(vec3(1., .62, .40), vec3(.89, .36, .27), smoothstep(-.1, .5, u.y));
        float d = length(vec2(u.x * sun.z - sun.w, u.y - sun.x));
        c += vec3(1., .55, .18) * exp(-d * 5.) * .75 * sun.y;
        c = mix(vec3(.045, .012, .06) + vec3(.35, .05, .06) * smoothstep(.35, -.5, u.y), c, day); // skumring når du ruller videre
        float v = atan(u.y - sun.x, u.x * sun.z - sun.w), s = pow(.5 + .5 * sin(v * 9. + spin), 7.) + .7 * pow(.5 + .5 * sin(v * 14. - spin * .7 + 1.3), 9.) + .5 * pow(.5 + .5 * sin(v * 5. + spin * .5 + 4.), 12.);
        c += vec3(1., .66, .24) * s * exp(-d * 2.1) * .3 * sun.y; // stråler fra discokula
        gl_FragColor = vec4(min(c, 1.), 1.);
        #include <colorspace_fragment>
      }` }));
  sky.position.z = -34; scene.add(sky);
  const mount = (() => {
    const hash = (x, y) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n) };
    const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), a = seg(x, i, i + 1), b = seg(y, j, j + 1); return mix(mix(hash(i, j), hash(i + 1, j), a), mix(hash(i, j + 1), hash(i + 1, j + 1), a), b) };
    const ridge = (x, y) => { let h = 0, a = .5, f = 1, w = 1; for (let o = 0; o < 6; o++) { let n = 1 - Math.abs(noise(x * f, y * f) * 2 - 1); n *= n * w; w = clamp(n * 1.6); h += n * a; a *= .5; f *= 2.07 } return h };
    const g = new T.PlaneGeometry(52, 18, 220, 90); g.rotateX(-Math.PI / 2); g.translate(0, 0, -18);
    const P = g.attributes.position;
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), z = P.getZ(i), t = (-9 - z) / 18, side = seg(Math.abs(x + 1), 1.5, 10);
      P.setY(i, mix(-6.4, -2.7, seg(t, 0, .7)) + 5.6 * seg(t, .1, .72) * ridge(x * .13 + 7.3, z * .15 + 2.1) * (.4 + 1.05 * side) - 4 * seg(t, .84, 1) - (t < .005 ? 14 : 0));
    }
    g.computeVertexNormals();
    const m = new T.Mesh(g, new T.ShaderMaterial({ uniforms: { spin: { value: 0 }, dim: { value: new T.Vector3() }, mist: { value: new T.Color(.02, .004, .024) } },
      vertexShader: 'varying vec3 n,w;void main(){n=normal;w=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec3 n, w; uniform vec3 dim, mist; uniform float spin;
        float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float v(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + 1.), f.x), f.y); }
        float grov(vec2 p) { return v(p) * .5 + v(p * 2.1) * .3 + v(p * 4.7) * .2; }
        void main() {
          vec2 q = vec2(w.x * 1.1 + w.y * .5, w.z * 1.1 - w.y * .9); float e = grov(q);
          vec3 k = normalize(normalize(n) + vec3(e - grov(q + vec2(.12, 0.)), 0., e - grov(q + vec2(0., .12))) * 1.15); float far = clamp((-9. - w.z) / 14., 0., 1.);
          float lit = smoothstep(.18, .86, dot(k, normalize(vec3(.8, .38, .3)))), steep = smoothstep(.66, .5, k.y + (e - .5) * .35);
          vec3 snow = mix(vec3(.20, .095, .27), vec3(1., .47, .36), lit) + vec3(.0, .16, .14) * lit * lit, rock = mix(vec3(.045, .018, .06), vec3(.27, .08, .09), lit);
          vec3 c = mix(snow, rock, steep * .85);
          c *= vec3(.3, .2, .42);
          vec2 g = vec2(w.x * .8 + spin * .9, w.y * .9 - w.z * .45), i = floor(g); float t = h(i); // lysprikker fra discokula
          c += vec3(1., .6, .2) * step(.52, t) * smoothstep(.2, .1, length(fract(g) - .5 - vec2(h(i + 7.) - .5, h(i + 3.) - .5) * .5)) * (.12 + .3 * t) * (.35 + .65 * lit); c = mix(mist, c, smoothstep(dim.x, dim.y, gl_FragCoord.y / dim.z));
          c = mix(c, vec3(.95, .42, .30), .066 * far * far);
          gl_FragColor = vec4(c, 1.);
          #include <colorspace_fragment>
        }` }));
    scene.add(m); return m;
  })();

  // To CDJ-3000 og en DJM-A9, med knappene der de sitter på ekte. Alt er målt i px fra Pioneers produktbilde (1 px = .55 mm) og skalert ned med S
  const rig = new T.Group(), jogs = [], waves = [], tid = [0, 0], S = .00251; world.add(rig);
  const ink = new T.MeshPhysicalMaterial({ color: '#17151C', roughness: .38, clearcoat: .5 }), steel = new T.MeshStandardMaterial({ color: '#C9C9D2', metalness: 1, roughness: .24 });
  const body = new T.MeshPhysicalMaterial({ color: '#1D1C21', roughness: .36, clearcoat: .6, clearcoatRoughness: .3 }), rim = new T.MeshStandardMaterial({ color: '#8E8E98', metalness: 1, roughness: .32 });
  const lamp = c => new T.MeshBasicMaterial({ color: c, toneMapped: false }), glow = [];
  const put = (o, x, y, z, to) => { o.position.set(x, y, z); to.add(o); return o };
  const puck = (rad, d, m, seg = 40, top = rad) => new T.Mesh(new T.CylinderGeometry(top, rad, d, seg).rotateX(Math.PI / 2), m);
  const lightUp = (o, at) => { o.material = o.material.clone(); glow.push({ m: o.material, c: o.material.color.clone(), at }); return o };
  const many = (geo, m, list, to) => { // list: [x, y, z, vridning, farge]
    const I = new T.InstancedMesh(geo, m, list.length), M = new T.Matrix4(), c = new T.Color();
    list.forEach(([x, y, z, a = 0, col], i) => { I.setMatrixAt(i, M.makeRotationZ(a).setPosition(x, y, z)); if (col) I.setColorAt(i, c.set(col)) }); to.add(I); return I;
  };
  // Trykket på toppen: tegnes i samme mål som delene, med y oppover
  const print = (w, h, k, f) => paint(w * k, h * k, c => {
    c.scale(k, k); c.translate(w / 2, h / 2); c.textAlign = 'center'; c.textBaseline = 'middle';
    f({ c, text: (t, x, y, s = 7, col = '#D6D5DB', b = 600) => { c.fillStyle = col; c.font = `${b} ${s}px Helvetica, Arial, sans-serif`; c.fillText(t, x, -y) },
      box: (x, y, w, h, fill, line, r = 3) => { c.beginPath(); c.roundRect(x - w / 2, -y - h / 2, w, h, r); if (fill) { c.fillStyle = fill; c.fill() } if (line) { c.strokeStyle = line; c.lineWidth = 1.2; c.stroke() } },
      line: (x, y, X, Y, col = '#C9C8CF', t = 1.4) => { c.strokeStyle = col; c.lineWidth = t; c.beginPath(); c.moveTo(x, -y); c.lineTo(X, -Y); c.stroke() },
      ticks: (x, y, r, n = 11) => { c.fillStyle = '#C9C8CF'; for (let i = 0; i < n; i++) { const a = -2.4 + 4.8 * i / (n - 1); c.beginPath(); c.arc(x + Math.sin(a) * r, -y - Math.cos(a) * r, 1, 0, 7); c.fill() } },
      logo: (x, y, s, col = '#E9E8EC') => { c.fillStyle = col; c.font = `italic 800 expanded ${s}px Anybody, sans-serif`; c.fillText('Pioneer DJ', x, -y) } });
  });
  const plate = (w, h, r, map, rough = .5) => new T.Mesh(face(w, h, r), new T.MeshPhysicalMaterial({ map, roughness: rough, clearcoat: .35, clearcoatRoughness: .35 }));
  const shine = (w, h, map) => new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map, toneMapped: false, transparent: true }));
  const backside = (w, h, map) => { const m = shine(w, h, map); m.rotation.set(-Math.PI / 2, 0, Math.PI); return m }; // baksiden er den publikum ser
  const knobGeo = r => { const g = new T.CylinderGeometry(r * .72, r, 24, 24); g.rotateX(Math.PI / 2); return g };
  const CUES = ['#FF4B4B', '#36D6F0', '#C6F03A', '#B07CFF', '#4BE36A', '#FFA62B', '#2F9BFF', '#FFF04A'];

  function player(side) {
    const out = new T.Group(), g = new T.Group(); out.add(g); g.scale.setScalar(S);
    const top = 75; g.add(put(new T.Mesh(slab(598, 770, 16, 150, 7), body), 0, -26, 0, g));
    put(plate(584, 756, 10, print(584, 756, 1.75, ({ c, text, box, line, ticks, logo }) => {
      const Y = y => y + 26;
      c.fillStyle = '#212026'; c.fillRect(-300, -400, 600, 800); c.globalAlpha = .05; c.fillStyle = '#fff'; for (let x = -292; x < 292; x += 2) if (hashN(x + 700) > .5) c.fillRect(x, -400, 1, 800); c.globalAlpha = 1;
      text('USB STOP', -232, Y(330), 7); box(-255, Y(262), 64, 36, '#4B4B55', '#8A8A94'); box(-255, Y(246), 44, 3, '#2F9BFF'); text('SD', -248, Y(230), 8);
      box(-272, Y(163), 26, 13, '#7A1420', '#FF4B4B'); text('SLIP', -272, Y(163), 7, '#FF8A8A'); box(-236, Y(163), 26, 13, '#2A2930', '#7A2A32'); text('QUANTIZE', -236, Y(163), 4.6, '#FF7A7A');
      text('CALL / DELETE', -266, Y(124), 6); box(-266, Y(106), 40, 22, '#0F0E13', '#77767F'); line(-190, Y(125), 208, Y(125)); text('HOT CUE', 0, Y(125), 7); box(0, Y(125), 40, 9, '#212026'); text('HOT CUE', 0, Y(125), 7);
      text('IN / CUE', -268, Y(84), 6.5); text('OUT', -221, Y(84), 6.5); text('RELOOP / EXIT', -166, Y(84), 6.5); line(-150, Y(61), -124, Y(61)); text('LOOP', -109, Y(61), 7); text('BEAT LOOP', -166, Y(12), 7); line(-206, Y(12), -190, Y(12));
      box(-268, Y(-31), 27, 22, '#0F0E13', '#77767F'); text('◀', -268, Y(-31), 9); box(-221, Y(-31), 27, 22, '#0F0E13', '#77767F'); text('▶', -221, Y(-31), 9);
      text('DIRECTION', -250, Y(-66), 7); box(-250, Y(-93), 68, 40, '#0F0E13', '#5A5963'); text('SLIP REV', -232, Y(-82), 6); text('FWD', -232, Y(-93), 6); text('REV', -232, Y(-104), 6, '#FF6B6B');
      text('TRACK SEARCH', -250, Y(-138), 7); text('SEARCH', -250, Y(-187), 7); text('PLAY / PAUSE', -250, Y(-323), 7);
      text('CUE / LOOP CALL', 100, Y(80), 6.5); text('DELETE', 157, Y(82), 6.5); text('MEMORY', 189, Y(82), 6.5); text('JOG ADJUST', 166, Y(30), 6.5); ticks(166, Y(6), 25);
      text('VINYL SPEED ADJ.', 250, Y(134), 6.5); ticks(250, Y(104), 28); box(250, Y(61), 66, 26, '#0F0E13', '#77767F'); text('VINYL', 235, Y(67), 7, '#3FA4FF'); text('CDJ', 235, Y(55), 7, '#A6E83A'); text('JOG MODE', 268, Y(61), 5.4);
      box(250, Y(-6), 68, 58, '#2A2930', '#5A5963'); box(232, Y(7), 27, 22, '#0F0E13', '#77767F'); text('SYNC', 232, Y(7), 7); box(268, Y(7), 27, 22, '#0F0E13', '#77767F'); text('MASTER', 268, Y(7), 5.8, '#FFA62B'); box(250, Y(-23), 38, 14, '#12304F', '#2F9BFF'); text('KEY SYNC', 250, Y(-23), 6, '#8CCBFF');
      text('TEMPO', 250, Y(-64), 7); text('MASTER TEMPO', 250, Y(-108), 6.5); box(250, Y(-265), 42, 230, '#121116', '#4A4953'); for (let i = 0; i <= 20; i++) line(i % 5 ? 236 : 231, Y(-172 - i * 9), i % 5 ? 264 : 269, Y(-172 - i * 9), '#A9A8B0', 1); text('TEMPO RESET', 194, Y(-288), 5.6); text('REV', -148, Y(-319), 6.5); text('FWD', 148, Y(-319), 6.5);
      logo(0, Y(-373), 21); text('MULTI PLAYER', 202, Y(-392), 6); text('CDJ-3000', 258, Y(-392), 11, '#FFFFFF', 700);
    })), 0, -26, top + .6, g);

    // Skjermdelen er hevet og vippet mot DJ-en
    const head = put(new T.Group(), 0, 272, top + 30, g); head.rotation.x = .13; head.add(new T.Mesh(slab(420, 284, 12, 62, 6), body));
    const song = side < 0 ? 'Boiler Arena' : 'Skarsnuten';
    put(plate(410, 274, 8, print(410, 274, 2.4, ({ c, text, box }) => {
      c.fillStyle = '#17161B'; c.fillRect(-210, -140, 420, 280); text('rekordbox', -160, 122, 9, '#B9B8C0');
      ['SOURCE', 'BROWSE', 'TAG LIST', 'PLAYLIST', 'SEARCH', 'MENU'].forEach((t, i) => { box(-164 + i * 65.6, 101, 54, 14, '#0B0A0E', '#6B6A74'); text(t, -164 + i * 65.6, 101, 6.6, i % 5 ? '#46A8FF' : '#E9E8EC') });
      box(0, -22, 376, 214, '#050507', '#2F2E36', 5);
    }), .32), 0, 0, 31.6, head);
    put(lightUp(shine(362, 200, print(362, 200, 2.8, ({ c, text, box, line }) => {
      c.fillStyle = '#07070B'; c.fillRect(-181, -100, 362, 200); c.fillStyle = '#26262E'; c.fillRect(-181, -100, 362, 27);
      box(-142, 87, 20, 20, side < 0 ? '#FF3D7F' : '#FFCB00', null, 2); c.textAlign = 'left'; text('DJ Jeppe – ' + song, -124, 92, 11, '#fff'); text('06:12   122.0   Cm', -124, 80, 9, '#fff'); c.textAlign = 'center';
      [['BEAT', 'LOOP'], ['KEY', 'SHIFT'], ['BEAT', 'JUMP']].forEach(([a, b], i) => { box(90 + i * 35, 87, 32, 23, '#3A3A44', null, 2); text(a, 90 + i * 35, 91, 7, '#fff'); text(b, 90 + i * 35, 82, 7, '#fff') });
      line(-104, 57, 104, 57, '#FFA62B', 1.6); line(-104, 49, 104, 49, '#2F7BFF', 1.6);
      box(-163, -47, 24, 22, null, '#8A8A94', 1); text(side < 0 ? '1' : '2', -163, -48, 16, '#fff'); text('02:35', -20, -47, 23, '#fff', 400); text('.350', 27, -51, 13, '#fff', 400); text('+0.55%', 84, -50, 13, '#fff', 400); box(148, -47, 54, 26, null, '#FFA62B', 1); text('122.0', 148, -48, 18, '#FFA62B', 400); box(-163, -83, 24, 16, null, '#FF4B4B', 1); text('SYNC', -163, -83, 7, '#FF6B6B');
      for (let x = -140; x < 132; x += 2) { const v = .3 + .7 * Math.abs(Math.sin(x * .031 + side) * Math.sin(x * .013 + 1)), n = .75 + hashN(x + 400) * .25; for (const [k, col] of [[1, '#2458E8'], [.6, '#D98A2B'], [.34, '#FFF6E8']]) { c.fillStyle = col; c.fillRect(x, 94 - 22 * v * n * k, 1.6, 22 * v * n * k) } }
      CUES.forEach((q, i) => box(-134 + i * 34, -69, 6, 6, q, null, 1)); c.fillStyle = '#FF3D3D'; c.fillRect(-52, 68, 1.6, 28);
    })), .1), 0, -22, 32.2, head);
    const map = paint(2048, 256, (c, w, h) => { // 8 taktslag bølgeform i tre farger: bass blå, mellomtone oransje, topp hvit
      c.fillStyle = '#07070B'; c.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 3) { const b = x % 256 / 256, r = hashN(x), kick = (1 - b) ** 2.4, hat = Math.max(0, 1 - Math.abs(b - .5) * 9), clap = Math.floor(x / 256) % 2 ? (1 - b) ** 7 : 0;
        for (const [a, col] of [[.2 + .78 * kick, '#2458E8'], [.12 + .42 * kick * r + .5 * clap, '#E0902C'], [.05 + .26 * hat * r + .4 * clap * r + .3 * kick ** 4, '#FFF6E8']]) { const v = Math.min(1, a * (.86 + r * .14)) * h * .94; c.fillStyle = col; c.fillRect(x, (h - v) / 2, 3, v) } }
      c.fillStyle = '#fff'; for (let i = 0; i < 8; i++) { c.fillRect(i * 256, 0, 3, i % 4 ? 14 : 26); c.fillRect(i * 256, h - (i % 4 ? 14 : 26), 3, 26) }
    });
    map.wrapS = T.RepeatWrapping; waves.push(map); put(lightUp(shine(362, 72, map), .15), 0, -12, 32.8, head);
    put(new T.Mesh(new T.PlaneGeometry(2.4, 80), lamp('#FFFFFF')), -81, -12, 33.4, head);
    put(backside(400, 50, print(400, 50, 2, ({ logo }) => logo(0, 0, 34))), 0, 142.6, -2, head);

    // Jogghjulet: blank kant, fordypninger rundt, sort plate og skjerm i midten
    put(puck(206, 18, body, 72), 0, -151, top + 6, g); put(puck(201, 26, rim, 96, 197), 0, -151, top + 14, g);
    const jog = put(new T.Group(), 0, -151, top + 28, g); jogs.push(jog); jog.add(puck(191, 8, ink, 96, 186));
    const dip = new T.SphereGeometry(13.5, 16, 8); dip.scale(1, 1, .28); many(dip, new T.MeshPhysicalMaterial({ color: '#3A3942', roughness: .3, clearcoat: .8 }), Array.from({ length: 24 }, (_, i) => { const a = i / 24 * Math.PI * 2; return [Math.cos(a) * 171, Math.sin(a) * 171, 4] }), jog);
    put(new T.Mesh(new T.TorusGeometry(153, 2.6, 8, 96), rim), 0, 0, 5, jog);
    put(new T.Mesh(new T.CircleGeometry(152, 72), new T.MeshPhysicalMaterial({ roughness: .28, clearcoat: 1, clearcoatRoughness: .12, map: paint(512, 512, (c, w) => { c.fillStyle = '#0D0C11'; c.fillRect(0, 0, w, w); for (let r = 110; r < 254; r += 5) { c.strokeStyle = r % 2 ? '#1B1A21' : '#141319'; c.lineWidth = 1.5; c.beginPath(); c.arc(w / 2, w / 2, r, 0, 7); c.stroke() } }) })), 0, 0, 5, jog);
    const tint = side < 0 ? '#FF3D7F' : '#FFCB00';
    put(lightUp(new T.Mesh(new T.CircleGeometry(62, 56), new T.MeshBasicMaterial({ toneMapped: false, map: paint(512, 512, (c, w) => {
      const o = w / 2, ring = (r, col) => { c.fillStyle = col; c.beginPath(); c.arc(o, o, r, 0, 7); c.fill() };
      c.fillStyle = '#0D0C11'; c.fillRect(0, 0, w, w); c.fillStyle = '#2F8FE8'; c.fillRect(0, o - 100, w, 200); ring(212, '#0D0C11'); ring(196, '#F4F3F6'); c.fillStyle = '#0D0C11'; c.fillRect(o - 16, o - 198, 32, 50); ring(150, tint);
      c.fillStyle = '#17151C'; c.font = '900 extra-expanded 66px Anybody, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('JEPPE', o, o + 4, 262);
    }) })), .3), 0, 0, 6, jog);
    put(lightUp(new T.Mesh(new T.TorusGeometry(203, 2.4, 8, 96), lamp(tint)), .35), 0, -151, top + 17, g);

    // Knappene
    const Z = top + 5;
    [['#FFA62B', -279, .5], ['#4BE36A', -363, .6]].forEach(([c, y, at]) => { put(puck(33, 10, ink), -250, y, Z, g); put(puck(26, 12, steel, 40, 25), -250, y, Z + 3, g); put(lightUp(new T.Mesh(new T.TorusGeometry(29.5, 3.2, 8, 48), lamp(c)), at), -250, y, Z + 6, g) });
    many(slab(40, 25, 4, 10, 2), ink, CUES.map((_, i) => [-190 + i * 54.3, 106, Z]), g); lightUp(many(slab(33, 18, 3, 4, 1), lamp('#FFFFFF'), CUES.map((c, i) => [-190 + i * 54.3, 106, Z + 5, 0, c]), g), .25);
    many(new T.CylinderGeometry(19, 20, 10, 32).rotateX(Math.PI / 2), ink, [[-268, 61, Z], [-221, 61, Z], [-166, 61, Z], [-268, 12, Z], [-221, 12, Z]], g);
    lightUp(many(new T.CylinderGeometry(14, 15, 4, 32).rotateX(Math.PI / 2), lamp('#FFFFFF'), [[-268, 61, Z + 5, 0, '#FFA62B'], [-221, 61, Z + 5, 0, '#FFA62B']], g), .4);
    many(new T.CylinderGeometry(12.5, 14, 11, 28).rotateX(Math.PI / 2), steel, [[-268, -160, Z], [-232, -160, Z], [-268, -209, Z], [-232, -209, Z], [-232, 305, Z], [84, 61, Z], [117, 61, Z], [157, 61, Z], [189, 61, Z], [250, -83, Z], [250, -126, Z], [194, -265, Z]], g);
    many(knobGeo(16), ink, [[250, 104, top + 12], [166, 6, top + 12]], g); many(new T.BoxGeometry(2.6, 13, 2), lamp('#FFFFFF'), [[250, 109, top + 25], [166, 11, top + 25]], g);
    put(puck(44, 20, ink, 48, 41), 237, 255, top + 10, g); put(puck(23, 26, steel, 40, 20), 237, 255, top + 16, g); put(lightUp(new T.Mesh(new T.TorusGeometry(24, 2, 8, 40), lamp('#FFFFFF')), .45), 237, 255, top + 21, g);
    put(lightUp(new T.Mesh(slab(38, 34, 4, 6, 1.5), lamp('#2F8FE8')), .3), -268, 331, top + 2, g); put(new T.Mesh(slab(28, 24, 3, 8, 1.5), ink), -268, 331, top + 3, g);
    put(new T.Mesh(slab(6, 200, 2, 4, 1), ink), 250, -262, top + 2, g); put(new T.Mesh(slab(38, 30, 4, 22, 3), body), 250, -264 + side * 22, top + 14, g); put(new T.Mesh(new T.BoxGeometry(36, 2.6, 2), lamp('#FFFFFF')), 250, -264 + side * 22, top + 25.4, g);
    return out;
  }
  const left = player(-1), right = player(1), mixer = new T.Group(); rig.add(left, right, mixer); mixer.rotation.z = Math.PI;
  const SEG = 14, leds = new T.InstancedMesh(new T.BoxGeometry(9, 11, 3), new T.MeshBasicMaterial({ toneMapped: false }), 6 * SEG), LED = [new T.Color('#3DDC84'), new T.Color('#FFCB00'), new T.Color('#FF3D3D'), new T.Color('#2A2830')];
  {
    const g = new T.Group(), CH = [-146, -68, 10, 88], top = 80, M = new T.Matrix4(); g.scale.setScalar(S); mixer.add(g); g.add(new T.Mesh(slab(740, 833, 10, 160, 6), body), leds);
    const FX = ['SPACE', 'DUB ECHO', 'CRUSH', 'SWEEP', 'NOISE', 'FILTER'];
    put(plate(728, 821, 6, print(728, 821, 1.75, ({ c, text, box, line, ticks, logo }) => {
      c.fillStyle = '#1C1B20'; c.fillRect(-370, -420, 740, 840); logo(-20, 393, 21);
      for (const x of [-280, 215]) line(x, 330, x, -350); for (const x of [-192, 128]) line(x, 385, x, -350); for (const x of [-107, -29, 49]) { line(x, 385, x, 60); line(x, 40, x, -330) } line(-280, 72, -192, 72); line(-280, -165, -192, -165); line(-192, 58, 128, 58); line(-192, -30, 128, -30);
      CH.forEach((x, i) => { text(i + 1, x - 22, 322, 17, '#fff', 700); text('TRIM', x + 26, 318, 6); for (const [y, t] of [[234, 'HI'], [174, 'MID'], [106, 'LOW']]) { ticks(x, y, 22); text(t, x + 25, y + 20, 6) } ticks(x, 12, 26); text('COLOR', x, -22, 6);
        for (let k = 0; k <= 10; k++) line(x - 25, -152 - k * 10.6, x + 25, -152 - k * 10.6, '#A9A8B0', k % 5 ? 1 : 2); text('A  THRU  B', x, -288, 6.5); box(x, -307, 30, 11, '#0B0A0E', '#77767F') });
      text('CROSSFADER ASSIGN', -29, -326, 6.5); text('A', -112, -380, 12); text('B', 54, -380, 12); for (let k = 0; k < 11; k++) line(-79 + k * 10, -362, -79 + k * 10, -398, '#A9A8B0', 1);
      text('USB', -285, 395, 7); box(-318, 372, 54, 22, '#0B0A0E', '#8A8A94'); box(-245, 372, 54, 22, '#0B0A0E', '#8A8A94'); text('MIC', -324, 325, 7); text('SOUND COLOR FX', -236, 60, 7); text('MIC FX', -324, 42, 7); text('HEADPHONES A', -236, -176, 7); text('MIC REVERB', -324, -163, 7); text('PARAMETER', -236, -92, 6);
      text('MASTER', 170, 380, 7.5); text('BOOTH', 170, 30, 7); text('HEADPHONES B', 170, -118, 7); text('EQ CURVE', 170, -272, 6.5); text('CH FADER', 170, -312, 6.5); text('CROSSFADER', 170, -352, 6.5); for (const y of [-290, -330, -370]) box(170, y, 28, 12, '#0B0A0E', '#77767F');
      text('MULTI I/O', 290, 385, 7.5); text('BEAT FX', 290, 244, 8); box(290, 194, 134, 90, '#050507', '#3A3942'); text('X-PAD', 290, 126, 7); box(290, 105, 134, 20, '#0B0A0E', '#77767F'); text('◀   BEAT   ▶', 290, 62, 9); ticks(290, -62, 27, 14); text('CH SELECT', 290, -151, 7); text('TIME', 290, -190, 6.5); text('LEVEL / DEPTH', 290, -258, 6.5); ticks(290, -288, 24); text('ON / OFF', 290, -338, 7); text('PROFESSIONAL MIXER', 252, -400, 6); text('DJM-A9', 326, -400, 12, '#fff', 700);
      for (const y of [-368, -398]) { box(-236, y, 15, 15, '#050507', '#C99A3A', 8) }
    })), 0, 0, top + .6, g);
    put(lightUp(shine(124, 80, print(124, 80, 3, ({ c, text, box }) => { c.fillStyle = '#050507'; c.fillRect(-62, -40, 124, 80); text('122.0', 30, 28, 14, '#fff'); text('AUTO', -30, 28, 8, '#FF8A3D'); text('ECHO', 0, 11, 16, '#fff', 700); ['1/2', '1', '2'].forEach((t, i) => { box(-38 + i * 38, -7, 34, 13, i === 1 ? '#fff' : '#2A2930', null, 1); text(t, -38 + i * 38, -7, 10, i === 1 ? '#111' : '#fff') }); box(0, -26, 112, 12, '#7A2BFF', null, 1); text('X-PAD', 0, -26, 8, '#fff') })), .2), 290, 194, top + 1.4, g);
    // Rattene: ett sett for små og ett for store, med hvit strek
    const small = [], big = []; let n = 0; const turn = a => a === undefined ? (hashN(n++) - .5) * 2.6 : a, add = (l, x, y, a) => l.push([x, y, top + 12, turn(a)]);
    CH.forEach((x, i) => { add(small, x, 351); add(small, x, 296, .2 * i); add(big, x, 234); add(big, x, 174); add(big, x, 106); add(big, x, 12, 0) });
    [290, 240, 190, 140, -115, -235].forEach(y => add(small, -324, y)); [-118, -215, -290].forEach(y => add(small, -236, y)); [345, 5].forEach(y => add(big, 170, y)); [84, 46, -180, -230].forEach(y => add(small, 170, y)); add(small, 262, 340); add(small, 262, 295); add(big, 290, -62); add(big, 290, -217); add(big, 290, -288);
    for (const [r, l] of [[13, small], [17, big]]) { many(knobGeo(r), ink, l, g); many(new T.BoxGeometry(2.8, r * .72, 2.4).translate(0, r * .34, 12.5), lamp('#FFFFFF'), l, g) }
    // Lysende knapper
    const O = '#FF9A2B', B = '#2F6BFF', Wt = '#E9E8F5', z = top + 4, pads = [...CH.flatMap(x => [[x - 10, -68, z, 0, O], [x + 23, -68, z, 0, O]]), [156, -68, z, 0, O], [190, -68, z, 0, O], ...FX.map((_, i) => [-255 + i % 2 * 38, 30 - Math.floor(i / 2) * 41, z, 0, Wt]), [-324, 20, z, 0, B], [-324, -20, z, 0, B], [-324, -62, z, 0, B], [-324, -185, z, 0, B], [-236, 262, z, 0, '#FF3D3D'], [-236, 215, z, 0, B], [-236, 170, z, 0, B], [-236, 125, z, 0, B], ...[-40, 0, 40].map(x => [290 + x, -21, z, 0, B]), ...[0, 1, 2, 3, 4, 5, 6, 7].map(i => [238 + i % 4 * 35, i < 4 ? -128 : -170, z, 0, B])];
    many(slab(29, 18, 3, 8, 1.5), ink, pads.map(p => p.slice(0, 3)), g); lightUp(many(slab(24, 13, 2, 4, 1), lamp('#FFFFFF'), pads.map(([x, y, h, a, c]) => [x, y, h + 4, a, c]), g), .4);
    put(puck(15, 10, ink), 290, 25, top + 5, g); put(lightUp(new T.Mesh(new T.TorusGeometry(12, 3, 8, 32), lamp('#4BE36A')), .5), 290, 25, top + 10, g);
    put(puck(29, 10, steel, 40), 290, -371, top + 4, g); put(lightUp(puck(23, 14, lamp('#4E8BFF'), 40, 21), .55), 290, -371, top + 6, g); put(lightUp(puck(12, 10, lamp('#2F6BFF'), 32), .5), -324, -365, top + 4, g);
    // Fadere
    const caps = [...CH.map((x, i) => [x, -205 + [38, -6, 30, -42][i], top + 14])];
    many(slab(5, 118, 2, 4, 1), ink, CH.map(x => [x, -205, top + 2]), g); many(slab(42, 24, 4, 24, 3), body, caps, g); many(new T.BoxGeometry(40, 3, 2), lamp('#FFFFFF'), caps.map(([x, y, h]) => [x, y, h + 12.4]), g);
    put(new T.Mesh(slab(112, 5, 2, 4, 1), ink), -29, -380, top + 2, g); put(new T.Mesh(slab(20, 42, 4, 24, 3), body), -38, -380, top + 14, g); put(new T.Mesh(new T.BoxGeometry(3, 40, 2), lamp('#FFFFFF')), -38, -380, top + 26.4, g);
    [...CH.map(x => x - 36), 152, 188].forEach((x, i) => { for (let k = 0; k < SEG; k++) leds.setMatrixAt(i * SEG + k, M.makeTranslation(x, 104 + k * 15, top + 2)) });
    put(backside(700, 120, print(700, 120, 1.5, ({ c, text }) => { for (let i = 0; i < 9; i++) for (const y of [18, -18]) { const x = -230 + i * 50; c.fillStyle = i < 8 ? '#C9C9D2' : '#C99A3A'; c.beginPath(); c.arc(x, -y, 9, 0, 7); c.fill(); c.fillStyle = i % 2 ? '#8E1B26' : '#0B0A0E'; c.beginPath(); c.arc(x, -y, 5.5, 0, 7); c.fill() } text('DJM-A9', 268, 0, 24, '#E9E8EC', 700) })), 0, 417, 0, g);
  }
  function hashN(n) { const v = Math.sin(n * 91.7 + 3.1) * 43758.5; return v - Math.floor(v) }
  shade(rig); rig.traverse(o => { if (o.isInstancedMesh) o.castShadow = false }); // skyggen av små knapper synes ikke, men koster

  /* DJ Jeppe: lyse krøller, hvit singlet, hodetelefoner, klokke, én finger i været */
  const me = new T.Group(), head = new T.Group(), Yup = new T.Vector3(0, 1, 0); world.add(me);
  const hud = new T.MeshPhysicalMaterial({ color: '#BD8060', roughness: .5, clearcoat: .3, clearcoatRoughness: .35 });
  const blob = (rx, ry, rz, m, seg = 24) => { const b = new T.Mesh(new T.SphereGeometry(1, seg, seg * .75), m); b.scale.set(rx, ry, rz); return b };
  const lathe = (pts, seg = 28) => new T.LatheGeometry(new T.SplineCurve(pts.map(([a, b]) => new T.Vector2(a, b))).getPoints(pts.length * 6).map(v => (v.x = Math.max(0, v.x), v)), seg);
  { // Kroppen: singleten er en egen farge på samme form, med ribber og kant
    const g = lathe([[.01, -1.02], [.5, -1], [.55, -.9], [.6, -.72], [.69, -.42], [.66, -.18], [.47, -.03], [.27, .05], [.2, .15], [.185, .3], [.18, .45]], 72);
    g.scale(1, 1, .62); g.computeVertexNormals();
    const m = hud.clone();
    m.onBeforeCompile = o => {
      o.vertexShader = 'varying vec3 vBody;\n' + o.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvBody = position;');
      o.fragmentShader = 'varying vec3 vBody;\n' + o.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        float ax = abs(vBody.x), hals = -.2 + pow(ax / .27, 3.) * .34 - vBody.y, arm = .43 + .3 * smoothstep(-.2, -.66, vBody.y) - ax, kant = min(hals, arm);
        float stoff = smoothstep(-.004, .004, kant), ang = atan(vBody.x, vBody.z * 1.6);
        float ribbe = mix(sin(ang * 110.), 0., smoothstep(.05, .042, kant));
        diffuseColor.rgb = mix(diffuseColor.rgb * mix(1., .8, smoothstep(-.03, 0., kant)), vec3(.93, .91, .87) * (.93 + .07 * ribbe) * mix(1., .86, smoothstep(.052, .046, kant) * smoothstep(.038, .044, kant)), stoff);
        normal = normalize(normal + stoff * ribbe * .12 * vec3(cos(ang), 0., -sin(ang)));`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = .6;');
    };
    me.add(new T.Mesh(g, m));
  }
  { // Hodet
    const g = new T.SphereGeometry(1, 56, 44), P = g.attributes.position;
    for (let i = 0; i < P.count; i++) {
      let x = P.getX(i), y = P.getY(i), z = P.getZ(i); const low = seg(-y, .1, 1), front = clamp(z);
      x *= .365 * (1 - .22 * low ** 1.5 + .11 * seg(-y, .3, .72) * (1 - seg(-y, .82, 1))) * (1 - .04 * front); z *= (z > 0 ? .37 : .4) * (1 - .1 * low); y = y < 0 ? -.52 * Math.abs(y) ** .92 : y * .46;
      if (front > 0) { z += .05 * low * front; x *= 1 + .05 * seg(y, -.3, -.12) * seg(-y, -.02, .12) }
      P.setXYZ(i, x, y, z);
    }
    g.computeVertexNormals(); head.add(new T.Mesh(g, hud)); head.position.set(0, .7, .05); me.add(head);
    const lip = new T.MeshPhysicalMaterial({ color: '#A9564A', roughness: .4, clearcoat: .4 }), brow = new T.MeshStandardMaterial({ color: '#8C6538', roughness: .8 }), white = new T.MeshPhysicalMaterial({ color: '#F6F1EC', roughness: .2, clearcoat: 1 });
    const tube = (pts, rad, m, n = 24) => new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(v => new T.Vector3(...v))), n, rad, 10), m);
    put(blob(.05, .1, .055, hud), 0, -.04, .358, head).rotation.x = -.22; put(blob(.068, .044, .055, hud), 0, -.115, .385, head);
    head.add(tube([[-.11, -.246, .325], [-.05, -.258, .362], [.03, -.257, .364], [.125, -.222, .322]], .013, lip), tube([[-.075, -.262, .345], [0, -.279, .362], [.075, -.26, .345]], .018, lip));
    for (const k of [-1, 1]) {
      put(blob(.062, .036, .03, white), k * .142, .035, .318, head); put(blob(.027, .03, .012, new T.MeshPhysicalMaterial({ color: '#4C8FC4', roughness: .1, clearcoat: 1 })), k * .138, .034, .343, head); put(blob(.013, .015, .008, brow.clone()), k * .138, .034, .353, head).material.color.set('#15131A');
      put(blob(.068, .03, .034, hud), k * .142, .062, .32, head).rotation.z = k * -.1; put(blob(.06, .016, .028, hud), k * .142, .004, .32, head);
      head.add(tube([[k * .075, .062, .345], [k * .142, .082, .345], [k * .21, .05, .3]], .013, hud), tube([[k * .065, .112, .36], [k * .145, .134, .343], [k * .228, .104, .28]], .0145, brow));
      put(blob(.045, .09, .06, hud), k * .37, -.02, .0, head);
    }
    // Håret: tynne, krøllete lokker som starter i hodebunnen, lengst på toppen og i luggen
    const lock = new T.TubeGeometry(new T.CatmullRomCurve3(Array.from({ length: 13 }, (_, i) => { const t = i / 12, a = t * 8.5; return new T.Vector3(Math.sin(a) * .046 * t ** .5, t * .17, (1 - Math.cos(a)) * .04 * t ** .5) })), 15, .02, 5);
    { const P = lock.attributes.position, c = new T.Vector3(), path = lock.parameters.path; for (let i = 0; i < P.count; i++) { const t = Math.floor(i / 6) / 15, k = 1 - .5 * t ** 3; path.getPointAt(t, c); P.setXYZ(i, c.x + (P.getX(i) - c.x) * k, c.y + (P.getY(i) - c.y) * k, c.z + (P.getZ(i) - c.z) * k) } }
    const N = 560, curls = new T.InstancedMesh(lock, new T.MeshPhysicalMaterial({ color: '#fff', roughness: .5, clearcoat: .2, clearcoatRoughness: .4 }), N);
    const o = new T.Object3D(), c = new T.Color(), light = new T.Color('#F2D79C'), dark = new T.Color('#96692F'), dir = new T.Vector3(), roll = new T.Quaternion(); let n = 0;
    for (let i = 0; i < 1000 && n < N; i++) {
      const y = 1 - (i + .5) / 1000 * 1.45, a = i * 2.39996, q = Math.sqrt(1 - y * y), x = Math.cos(a) * q, z = Math.sin(a) * q, side = Math.abs(x);
      if (y < mix(-.4, .5, seg(z, -.2, .62)) - (side > .75 && z > 0 && z < .45 ? .22 : 0)) continue;
      const topp = seg(y, .15, .8), jit = k => (hashN(i * 3 + k) - .5);
      o.position.set(x * .355, y * .445 + .015, z * .375);
      dir.set(x * .75 + jit(1) * 1.2, y * mix(-.2, .75, topp) + mix(-.5, .1, topp) + jit(2) * .7, z * .8 + .35 * topp + jit(3) * 1.1).normalize();
      o.quaternion.setFromUnitVectors(Yup, dir).multiply(roll.setFromAxisAngle(Yup, hashN(i + 9) * 6.3));
      const lang = mix(.5, 1.15, topp) * (.75 + hashN(i + 4) * .5); o.scale.set(mix(.85, 1.25, topp), lang, mix(.85, 1.25, topp)); o.updateMatrix();
      curls.setMatrixAt(n, o.matrix); curls.setColorAt(n++, c.copy(dark).lerp(light, clamp(topp * .55 + hashN(i + 5) * .65 - .05)));
    }
    curls.count = n; head.add(curls);
    const cap = blob(.383, .47, .4, new T.MeshStandardMaterial({ color: '#9A6E33', roughness: .9 }), 36); cap.geometry = new T.SphereGeometry(1, 36, 16, 0, Math.PI * 2, 0, 1.16); put(cap, 0, .025, -.028, head).rotation.x = -.3;
    // Hodetelefoner
    const band = new T.Mesh(new T.TorusGeometry(.485, .026, 12, 48, Math.PI), ink); band.scale.set(.93, 1.3, 1.7); put(band, 0, 0, -.02, head);
    for (const k of [-1, 1]) { const cup = put(new T.Mesh(new T.CylinderGeometry(.135, .15, .1, 36).rotateZ(Math.PI / 2), ink), k * .435, -.03, 0, head); put(new T.Mesh(new T.TorusGeometry(.085, .01, 8, 32).rotateY(Math.PI / 2), steel), k * .053, 0, 0, cup) }
    me.add(tube([[.44, .6, .08], [.42, .25, .34], [.3, -.1, .47], [.34, -.45, .47], [.42, -.9, .4]], .013, ink, 40));
  }
  // Armene: skulder og hånd bestemmer hvor albuen må være
  const L1 = .64, L2 = .6, upperGeo = lathe([[.01, -.17], [.15, -.12], [.195, .03], [.172, .22], [.15, .4], [.122, .58], [.1, .7], [.01, .74]]), foreGeo = lathe([[.01, -.12], [.1, -.08], [.132, .08], [.128, .22], [.09, .45], [.072, .6], [.01, .66]]);
  const finger = (len, rad, x, y, z, rx, rz, to) => { const f = new T.Mesh(new T.CapsuleGeometry(rad, len, 5, 12).translate(0, len / 2, 0), hud); put(f, x, y, z, to).rotation.set(rx, 0, rz); return f };
  const arm = k => {
    const upper = new T.Mesh(upperGeo, hud), fore = new T.Mesh(foreGeo, hud), hand = new T.Group(); me.add(upper, fore); put(hand, 0, L2 + .02, 0, fore);
    put(blob(.088, .11, .05, hud), 0, .07, 0, hand); return { upper, fore, hand, S: new T.Vector3(k * .64, -.17, 0), H: new T.Vector3(), E: new T.Vector3() };
  };
  const reach = (a, pole) => {
    const u = a.H.clone().sub(a.S), d = Math.min(u.length(), L1 + L2 - .002); u.normalize();
    const x = (L1 * L1 - L2 * L2 + d * d) / (2 * d), v = pole.clone().addScaledVector(u, -pole.dot(u)).normalize();
    a.E.copy(a.S).addScaledVector(u, x).addScaledVector(v, Math.sqrt(Math.max(0, L1 * L1 - x * x)));
    a.upper.position.copy(a.S); a.upper.quaternion.setFromUnitVectors(Yup, a.E.clone().sub(a.S).normalize());
    a.fore.position.copy(a.E); a.fore.quaternion.setFromUnitVectors(Yup, a.S.clone().addScaledVector(u, d).sub(a.E).normalize());
  };
  const mixArm = arm(-1), popArm = arm(1);
  for (let i = 0; i < 4; i++) finger([.13, .15, .14, .1][i], .026, -.06 + i * .04, .15, .01, .55, (1.5 - i) * .09, mixArm.hand); finger(.11, .029, .085, .06, .03, .5, -.6, mixArm.hand);
  finger(.24, .029, -.055, .15, 0, 0, .04, popArm.hand); for (let i = 1; i < 4; i++) { finger(.07, .03, -.055 + i * .042, .15, .015, 1.25, 0, popArm.hand); finger(.06, .028, -.055 + i * .042, .145, .1, 2.9, 0, popArm.hand) } finger(.1, .031, -.07, .05, .05, .3, -.75, popArm.hand);
  put(new T.Mesh(new T.TorusGeometry(.034, .009, 8, 24).rotateX(1.25 + Math.PI / 2), new T.MeshStandardMaterial({ color: '#E9BE5A', metalness: 1, roughness: .2 })), .029, .157, .045, popArm.hand);
  const watch = new T.Mesh(new T.CylinderGeometry(.088, .096, .085, 32), ink); watch.position.y = .5; popArm.fore.add(watch); put(new T.Mesh(slab(.1, .1, .02, .03, .008), ink), 0, .5, .095, popArm.fore);
  popArm.hand.rotation.y = .35; shade(me);
  const poleL = new T.Vector3(), poleR = new T.Vector3(.75, -1, .1), still = new T.Matrix4(), hang = new T.Vector3(), over = new T.Vector3(), rest = new T.Vector3(), flatten = new T.Quaternion(), hold = new T.Quaternion(), palm = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(new T.Vector3(.97, .243, 0), new T.Vector3(.243, -.97, 0), new T.Vector3(0, 0, -1)));

  /* ---------- Velkomst: raggan.no i tykke, blanke bokstaver. Formen spores fra skriften, så vi slipper en egen 3D-font ---------- */
  const letters = new T.Group(), hops = []; scene.add(letters);
  const FS = 220, glyphs = {}, pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  function glyph(ch) {
    if (glyphs[ch]) return glyphs[ch];
    const font = `900 ${FS}px Anybody, sans-serif`, w = FS * 1.4 | 0, h = FS * 1.5 | 0, ox = 30, oy = FS; pen.canvas.width = w; pen.canvas.height = h; pen.font = font; pen.fillText(ch, ox, oy);
    const adv = pen.measureText(ch).width / FS, D = pen.getImageData(0, 0, w, h).data, at = (x, y) => D[(y * w + x) * 4 + 3], next = new Map(), pt = new Map();
    // Marching squares: hver kant mellom innside og utside får én etterfølger, så konturene kan følges rundt
    const SEG = { 1: 'LB', 2: 'BR', 3: 'LR', 4: 'RT', 5: 'LBRT', 6: 'BT', 7: 'LT', 8: 'TL', 9: 'TB', 10: 'TLBR', 11: 'TR', 12: 'RL', 13: 'RB', 14: 'BL' };
    for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
      const a = at(x, y), b = at(x + 1, y), c = at(x + 1, y + 1), d = at(x, y + 1), k = SEG[(a > 127) * 8 + (b > 127) * 4 + (c > 127) * 2 + (d > 127)]; if (!k) continue;
      const cut = (p, q) => (127.5 - p) / (q - p), edge = e => {
        const id = e === 'T' ? `${x},${y},h` : e === 'B' ? `${x},${y + 1},h` : e === 'L' ? `${x},${y},v` : `${x + 1},${y},v`;
        pt.set(id, e === 'T' ? [x + cut(a, b), y] : e === 'B' ? [x + cut(d, c), y + 1] : e === 'L' ? [x, y + cut(a, d)] : [x + 1, y + cut(b, c)]); return id };
      for (let i = 0; i < k.length; i += 2) next.set(edge(k[i]), edge(k[i + 1]));
    }
    const thin = (p, tol) => { // Douglas-Peucker: rette strekninger blir to punkter
      const [a, b] = [p[0], p.at(-1)], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1; let far = 0, k = 0;
      for (let i = 1; i < p.length - 1; i++) { const d = L > 1 ? Math.abs(dx * (p[i][1] - a[1]) - dy * (p[i][0] - a[0])) / L : Math.hypot(p[i][0] - a[0], p[i][1] - a[1]); if (d > far) { far = d; k = i } }
      return far > tol ? [...thin(p.slice(0, k + 1), tol).slice(0, -1), ...thin(p.slice(k), tol)] : [a, b] };
    const loops = [];
    while (next.size) { const p = []; let e = next.keys().next().value; while (next.has(e)) { p.push(pt.get(e)); const n = next.get(e); next.delete(e); e = n } if (p.length > 12) { p.push(p[0]); loops.push(thin(p, .2)) } }
    // Blås formen opp: høyden følger avstanden til kanten, som en ballong
    const st = 4, gw = Math.floor((w - 1) / st), gh = Math.floor((h - 1) / st), EDGE = .088, TALL = .115; let F = new Float32Array(gw * gh);
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      const x = i * st, y = j * st; let best = 1e9;
      for (const l of loops) for (let k = 1; k < l.length; k++) { const ax = l[k - 1][0], ay = l[k - 1][1], dx = l[k][0] - ax, dy = l[k][1] - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)), d = (ax + dx * t - x) ** 2 + (ay + dy * t - y) ** 2; if (d < best) best = d }
      F[j * gw + i] = Math.sqrt(best) / FS * (at(x, y) > 127 ? 1 : -1);
    }
    for (let n = 0; n < 2; n++) { const G = F.slice(); for (let j = 1; j < gh - 1; j++) for (let i = 1; i < gw - 1; i++) { const k = j * gw + i; G[k] = (F[k] * 4 + (F[k - 1] + F[k + 1] + F[k - gw] + F[k + gw]) * 2 + F[k - gw - 1] + F[k - gw + 1] + F[k + gw - 1] + F[k + gw + 1]) / 16 } F = G }
    const P = [], N = [], cell = st / FS, corner = (i, j) => { const k = j * gw + i; return { d: F[k], x: (i * st - ox) / FS - adv / 2, y: (oy - j * st) / FS, u: (F[k + 1] - F[k - 1]) / 2 / cell, v: (F[k - gw] - F[k + gw]) / 2 / cell } };
    const put = (c, side) => { const e = 1 - clamp(c.d / EDGE), z = Math.sqrt(1 - e * e), L = Math.hypot(c.u * e, c.v * e, z * EDGE / TALL) || 1; P.push(c.x, c.y, side * z * TALL); N.push(-c.u * e / L, -c.v * e / L, side * z * EDGE / TALL / L) };
    for (let j = 1; j < gh - 2; j++) for (let i = 1; i < gw - 2; i++) {
      const q = [corner(i, j), corner(i, j + 1), corner(i + 1, j + 1), corner(i + 1, j)], poly = [];
      q.forEach((c, k) => { const e = q[(k + 1) % 4]; if (c.d > 0) poly.push(c); if (c.d > 0 !== e.d > 0) { const t = c.d / (c.d - e.d); poly.push({ d: 0, x: mix(c.x, e.x, t), y: mix(c.y, e.y, t), u: mix(c.u, e.u, t), v: mix(c.v, e.v, t) }) } });
      for (let k = 2; k < poly.length; k++) { put(poly[0], 1); put(poly[k - 1], 1); put(poly[k], 1); put(poly[0], -1); put(poly[k], -1); put(poly[k - 1], -1) }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3));
    return glyphs[ch] = { g, adv };
  }
  const white = new T.MeshPhysicalMaterial({ color: '#F2EFEA', roughness: .35, envMapIntensity: .8, clearcoat: 1, clearcoatRoughness: .05 }); // bare prikken har farge
  [...'raggan.no'].forEach(ch => {
    if (ch === '.') return hops.push({ j: 1 });
    const m = new T.Mesh(glyph(ch).g, white);
    m.castShadow = m.receiveShadow = true; letters.add(m); hops.push({ m, j: 1, out: new T.Vector3(), spin: new T.Vector3(rnd(-3, 3), rnd(-2.4, 2.4), rnd(-2.2, 2.2)) });
  });
  // Billig glass til velkomstsiden, som tegnes hele tiden: bare kanter og lysstriper
  const thinGlass = new T.ShaderMaterial({ transparent: true, depthWrite: false,
    vertexShader: 'varying vec3 vN, vV;void main(){vec4 m=modelViewMatrix*vec4(position,1.);vN=normalMatrix*normal;vV=-m.xyz;gl_Position=projectionMatrix*m;}',
    fragmentShader: `varying vec3 vN, vV;
      float lamp(vec3 r, vec3 d, float w) { return smoothstep(1. - w, 1. - w * .5, dot(r, normalize(d))); }
      void main() {
        vec3 n = normalize(vN), v = normalize(vV), r = reflect(-v, n); float rim = pow(1. - abs(dot(n, v)), 2.6);
        float light = lamp(r, vec3(-5., 4., 5.), .05) + .7 * lamp(r, vec3(9., 1., 3.), .06);
        gl_FragColor = vec4(mix(vec3(.62, .74, 1.), vec3(1.), light), clamp(.045 + rim * .75 + light * .6, 0., .95));
      }` }), realGlass = glass.children[0].material;
  let em = 1;
  function setType() { // én linje på brede skjermer, tre på høye
    const U = 24 * Math.tan(Math.PI / 12), k = U / H, pad = parseFloat(getComputedStyle(pages[HI]).paddingLeft), foot = feet[HI].offsetTop, rows = narrow ? [[0, 1, 2], [3, 4, 5], [6, 7, 8]] : [[0, 1, 2, 3, 4, 5, 6, 7, 8]], text = 'raggan.no';
    const adv = i => i === 6 ? .34 : glyph(text[i]).adv + .015, wide = rows.map(r => r.reduce((a, i) => a + adv(i), 0)), pitch = .8;
    const topY = narrow ? 34 : 0, room = foot - topY - (narrow ? 30 : 0);
    em = Math.min((W - 2 * pad - (narrow ? 0 : 44)) / Math.max(...wide), room / (narrow ? .62 + pitch * 2 + .75 : 1.5)) * k;
    const tall = (.56 + pitch * (rows.length - 1)) * em, mid = (H / 2 - topY - room / 2) * k + (narrow ? -.02 : .04) * em;
    rows.forEach((r, q) => { let x = -wide[q] * em / 2; const y = mid + tall / 2 - .56 * em - q * pitch * em;
      r.forEach(i => { const a = adv(i) * em, o = hops[i]; o.x = x + a / 2; o.y = y; x += a; if (i === 6) { dot = { x: o.x / U, y: (y + .15 * em) / U, r: .15 * em / U }; o.y += .15 * em } }) });
    hops.forEach((o, i) => o.out?.set(o.x - hops[6].x || .4, (i % 2 ? 1 : -.55) * 1.6 + o.y * .6, 0).normalize());
  }

  /* ---------- Sideflatene og titlene ligger i scenen, så gjenstandene kaster skygge på dem og glasset bryter dem ----------
     Tittelen er tett (ikke gjennomsiktig): bare tette flater er synlige gjennom glasset. */
  const flat = new T.PlaneGeometry(1, 1);
  const sheets = pages.map((s, i) => { const m = new T.Mesh(flat, new T.MeshBasicMaterial({ color: bgs[i], toneMapped: false })); m.position.z = -2.25; scene.add(m); return m });
  { // Et svakt blått lys bak bokstavene; kornet hindrer striper i overgangen
    const m = sheets[HI].material; m.color.set('#fff'); m.map = paint(512, 512, (c, w, h) => {
      const g = c.createRadialGradient(w / 2, h * .42, 0, w / 2, h * .42, w * .62); g.addColorStop(0, '#26356F'); g.addColorStop(.45, '#171D3A'); g.addColorStop(1, bgs[HI]); c.fillStyle = g; c.fillRect(0, 0, w, h);
      const d = c.getImageData(0, 0, w, h); for (let i = 0; i < d.data.length; i += 4) { const k = rnd(-1.5, 1.5); d.data[i] += k; d.data[i + 1] += k; d.data[i + 2] += k } c.putImageData(d, 0, 0) });
  }
  const titles = pages.map((s, i) => {
    const m = new T.Mesh(flat, new T.ShaderMaterial({ toneMapped: false, uniforms: { map: { value: null }, a: { value: new T.Color(bgs[i]) }, b: { value: new T.Color(inks[i]) } },
      vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: 'uniform sampler2D map;uniform vec3 a,b;varying vec2 u;void main(){gl_FragColor=' + (i === DJ ? 'vec4(b,texture2D(map,u).r)' : 'vec4(mix(a,b,texture2D(map,u).r),1.)') + ';\n#include <colorspace_fragment>\n}', transparent: i === DJ }));
    m.position.z = -2.2; m.userData.h2 = s.querySelector('h1,h2'); scene.add(m); return m });
  titles[DJ].renderOrder = 1;
  let W, H, px, narrow, spots, dot, lift0 = 0;
  let coarse = false;
  function resize() {
    W = innerWidth; H = document.getElementById('scene').clientHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio, coarse ? 1.4 : 2)); renderer.setSize(W, H, false);
    cam.aspect = W / H; cam.updateProjectionMatrix();
    const tan = Math.tan(Math.PI / 12), viewW = 24 * tan * cam.aspect; px = 2 * 14.2 * tan / H;
    narrow = cam.aspect < .9;
    // På høye skjermer får gjenstanden plassen mellom tittelen og teksten, ellers midten av skjermen.
    spots = pages.map((s, i) => {
      if (i === DJ && narrow) { // mellom de tre datoene og knappene
        const at = q => s.querySelector(q).getBoundingClientRect().top - s.getBoundingClientRect().top, a = at('.foot') + 3 * 44 + 6, b = at('.go'), u = 24 * tan / H, k = Math.min(viewW / 4.1, (b - a) * u / 3.85, 1.08);
        return { x: 0, side: .24 * viewW, y: (H / 2 - (a + b) / 2) * u + .21 * k - .1, k };
      }
      if (i === DJ) return { x: (H < 560 ? .16 : .1) * viewW, y: -.02, k: clamp(viewW / 9.3, .5, 1.08) }; // til høyre for datoene
      const h = s.querySelector('h1,h2'), u = 24 * tan / H;
      if (!narrow) return { y: -.02, k: clamp(viewW / 4.35, .5, 1.08) };
      const a = h.offsetTop + h.offsetHeight, b = s.querySelector('.foot').offsetTop;
      const k = Math.min(viewW / 4.35, (b - a) * u / [4.7, 3.4, 3.4, 3.7, 3.2, 3.7, 4.2][i], 1.08);
      return { y: (H / 2 - (a + b) / 2) * u, k };
    });
    spots[HI] = spots[HI + 1];
    titles.forEach((m, i) => {
      const el = m.userData.h2, size = parseFloat(getComputedStyle(el).fontSize), w = el.offsetWidth, h = Math.ceil(size * 1.3), k = Math.min(2, devicePixelRatio);
      m.material.uniforms.map.value?.dispose();
      const map = paint(w * k, h * k, c => { c.scale(k, k); c.fillStyle = '#000'; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.font = `900 ${pages[i].style.getPropertyValue('--s').trim() || 'extra-expanded'} ${size}px Anybody, sans-serif`; if ('letterSpacing' in c) c.letterSpacing = -.03 * size + 'px'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(el.textContent, w / 2, h / 2, w) });
      map.colorSpace = T.NoColorSpace; m.material.uniforms.map.value = map; m.scale.set(w * px, h * px, 1); m.userData.y = pages[0].offsetHeight / 2 - (el.offsetTop + el.offsetHeight / 2);
    });
    setType();
    mount.scale.x = narrow ? .55 : 1; // På høye skjermer skal fjellet være mørkt fra teksten og ned
    const text = .42; lift0 = narrow ? Math.max(0, text - .35) * 17 : 0;
    mount.material.uniforms.dim.value.set(narrow ? .2 : .1, narrow ? .5 : .46, renderer.domElement.height); sky.scale.set(24.8 * cam.aspect * 1.05, 24.8, 1);
    sheets.forEach(m => m.scale.set(W * px * 1.1, (pages[0].offsetHeight + 3) * px, 1));
    dirty = true;
  }

  /* ---------- Scenen som funksjon av p ---------- */
  const yellow = new T.Color('#FFCB00'), red = new T.Color('#8E0F33'), felt = new T.Color('#17805F'), dusk = new T.Color('#FFD0B4'), BPS = 122 / 60, HANG = 2.15;
  let mx = 0, my = 0, tmx = 0, tmy = 0, clock = 0, hype = 0, shift = 0, dirty = true, intro = calm.matches || scrollY > 10 ? 1 : 0;
  function pose(p) {
    const pageH = pages[0].offsetHeight;
    titles.forEach((m, i) => { const d = p + 2 - i; m.position.y = (m.userData.y + d * pageH) * px; const on = Math.abs(d) < 1; m.visible = on && i !== HI;
      sheets[i].position.y = d * pageH * px; sheets[i].visible = on && i !== DJ });
    if (narrow) spots[DJ].x = spots[DJ].side * shift;
    const n = clamp(Math.floor(p + 2), 0, LAST - 1), f = seg(p + 2 - n, .2, .8), K = mix(spots[n].k, spots[n + 1].k, f), Y = mix(spots[n].y, spots[n + 1].y, f) + (narrow ? .1 : 0), X = mix(spots[n].x || 0, spots[n + 1].x || 0, f);
    const TAN = Math.tan(Math.PI / 12), U = 24 * TAN;
    // away: 1 på DJ-siden, 0 på velkomsten. dj er hvor langt DJ-scenen er kommet, enter hvor langt bokstavene er kommet.
    const away = clamp(-1 - p), dj = Math.min(away < .3 ? away * 1.4 : .42 + .58 * (away - .3) / .7, intro < 1 ? mix(.45, 1, intro) : 1), enter = 1 - clamp(away / .74);
    world.scale.setScalar(K); world.position.set(X, Y, 0);
    // Legg ballen på et punkt på skjermen (x, y og radius i skjermhøyder), uansett dybde
    const place = (x, y, rad, z = 0) => { const u = (24 - 2 * z) * TAN; ball.position.set((x * u - X) / K, (y * u - Y) / K, z / K); ball.scale.setScalar(rad * u / R / K) };

    // Gul bolle: åpen i ro, lukker seg til en ball, blir rød og faller i glasset
    const openA = seg(p, -.46, -.05) * (1 - seg(p, .06, .4)), sunIn = seg(p, 3.45, 3.75), uv = seg(p, 3.6, 3.97);
    ball.visible = p < .9 || (p > 1.3 && p < 1.64) || p > 3.45;
    const toRed = seg(p, .34, .5), drained = seg(p, .66, .9);
    lid.morphTargetInfluences[0] = p < 1 ? seg(p, .5, .61) : 0;
    disco.value = 0; lack.emissive.set(0); lack.envMapIntensity = 1; lack.clearcoat = 1; lack.specularIntensity = 1;
    if (p < 0) { // Punktumet i raggan.no løsner, vokser og blir til bollen
      const t = seg(p, -.95, -.38), n = clamp((enter - .47) / .53), b = 1 - n, hop = Math.abs(Math.cos(n ** 1.6 * Math.PI * 2.5)) * b ** 1.4, jump = Math.sin(hops[6].j * Math.PI) ** 2 * .15 * em / U * (1 - t);
      place(mix(dot.x, 0, t), mix(dot.y, Y / U, t) + hop * (.36 - dot.y) + jump + Math.sin(t * Math.PI) * .06, mix(dot.r, R * K / U, t), .1 * (1 - t) + .9 * b); // foran bokstavene mens den faller
      ball.position.y -= .5 * openA; const roll = (1 - t) * 5 + b * 4; ball.rotation.set(openA * .42, 0, roll);
      lack.color.copy(yellow); wet.value = 0; lack.roughness = .32;
    } else if (p < 1) {
      ball.position.set(0, mix(mix(0, -.5, openA), HANG, seg(p, .36, .54)), 0);
      ball.scale.setScalar(mix(1, .36, seg(p, .34, .52)) * Math.cbrt(1 - drained) + .0001);
      ball.rotation.set(openA * .42, seg(p, .1, .6) * Math.PI * 2, seg(p, .4, .5) * Math.PI); // spissen peker ned, og derfra renner vinen
      lack.color.copy(yellow).lerp(red, toRed); wet.value = toRed; lack.roughness = mix(.32, .06, toRed); lack.specularIntensity = 1 - .8 * toRed; lack.envMapIntensity = 1 - .3 * toRed;
    } else if (p < 2) {
      const up = seg(p, 1.3, 1.5), out = seg(p, 1.5, 1.64);
      ball.position.set(0, mix(-.4, 0, up), 0); ball.scale.set(mix(.1, .6, up) * (1 - out) + .0001, mix(.1, .6, up) * (1 + out * .6), mix(.1, .6, up) * (1 - out) + .0001);
      ball.rotation.set(0, up * 4, 0); lack.color.copy(red).lerp(felt, seg(p, 1.4, 1.55)); wet.value = 1 - seg(p, 1.4, 1.55); lack.roughness = mix(.32, .06, wet.value); lack.specularIntensity = 1 - .8 * wet.value; lack.envMapIntensity = 1 - .3 * wet.value;
    } else {
      lack.color.copy(yellow); wet.value = 0; lack.roughness = .32; ball.position.set(0, mix(-1.6, -.12, sunIn), 0); ball.scale.setScalar(sunIn * .98 + .0001); ball.rotation.set(.12, mix(-3, 0, sunIn), 0);
    }
    lid.position.set(openA * 1.1, openA * 4.6, -openA * 1.2); lid.rotation.set(Math.PI + openA * 1.1, 0, openA * -.9); lid.visible = openA < .97;
    slips.visible = openA > .01;
    if (slips.visible) slips.children.forEach(m => {
      const u = m.userData, t = seg(openA, u.late * .6, .7 + u.late), arc = Math.sin(t * Math.PI) * .9, w = narrow ? .72 : 1;
      m.position.set(mix(u.from.x, u.to.x * w, t), mix(u.from.y, u.to.y, t) + arc, mix(u.from.z, u.to.z, t));
      m.rotation.set(mix(u.r0[0], u.r1[0], t) + (1 - t) * u.spin, mix(u.r0[1], u.r1[1], t), mix(u.r0[2], u.r1[2], t));
    });

    // Vinprofil: glasset stiger opp, ballen blir til vin, glasset tømmes igjen
    jet.visible = false; const gIn = seg(p, .36, .6), gOut = seg(p, 1.22, 1.5); glass.visible = gIn > 0 && gOut < 1;
    if (glass.visible) {
      glass.scale.setScalar(1); glass.position.set(0, mix(-6, -.5, gIn) - gOut * 6, 0); glass.rotation.set(.2, 0, Math.sin(clamp((p - .7) / .5) * Math.PI * 2) * .1 + gOut * .5);
      const calmer = 1 - seg(p, .8, 1), wave = Math.sin(clamp((p - .72) / .28) * Math.PI * 5) * calmer * .24, level = 1.02 * seg(p, .69, .93) * (1 - seg(p, 1.08, 1.36));
      const on = seg(p, .88, 1) * (1 - seg(p, 1.06, 1.2)), sx = swirl.x - swirl.gx, sz = swirl.z - swirl.gz, m = Math.hypot(sx, sz), tilt = m && (.5 - .27 * swirl.suck) * Math.tanh(m * 1.4) / m * on, lx = swirl.gx * .16 * on, lz = swirl.gz * .12 * on;
      glass.position.x += swirl.gx * .34 * on; glass.position.z = swirl.gz * .4 * on; glass.rotation.z -= lx; glass.rotation.x += lz;
      pour(level, wave + sx * tilt + Math.tan(lx), wave * .5 + sz * tilt + Math.tan(lz), .075 * seg(p, .7, .74) * calmer * Math.min(1, level * 2), p, swirl.suck * on); wine.material.uniforms.turn.value = swirl.phase % (Math.PI * 10);
      splash(p, level, HANG - R * 1.12 * ball.scale.x);
    }

    // Uten kortstokk: bunken med mobiler brer seg ut som en hånd, og snur seg
    phones.visible = p > 1.52 && p < 2.5;
    if (phones.visible) {
      phones.children.forEach(g => g.visible = true);
      const o = seg(p, 1.64, 1.95) * (1 - seg(p, 2.05, 2.32)), s = seg(p, 1.52, 1.68);
      phones.scale.setScalar(s + .0001); phones.position.set(0, -.1 - o * .12, 0); phones.rotation.set(0, mix(-2.6, 0, s) + seg(p, 2.3, 2.5) * Math.PI / 2, 0);
      phones.children.forEach((g, i) => { const a = -(i - 2) * .33 * o * (narrow ? .8 : 1), L = 2.1; g.position.set(-Math.sin(a) * L, Math.cos(a) * L - L, (i - 2) * .125); g.rotation.z = a });
    }

    // Poengark: kortstokken åpner seg til en hel rosett
    deck.visible = p > 2.5 && p < 3.56;
    if (deck.visible) {
      deck.children.forEach(g => g.visible = true);
      const o = seg(p, 2.62, 2.96) * (1 - seg(p, 3.05, 3.34)), out = seg(p, 3.34, 3.56);
      deck.scale.setScalar(mix(1.55, 1, o) * (1 - out) + .0001); deck.position.set(0, -.12, 0);
      deck.rotation.set(-.32 * o, mix(-Math.PI / 2, 0, seg(p, 2.5, 2.68)) + out * Math.PI, (p - 3) * -1.4 * o);
      deck.children.forEach((g, i) => { const a = -i / N * Math.PI * 2 * o, r = 1.02 * o; g.position.set(-Math.sin(a) * r, Math.cos(a) * r, (i - N / 2) * .02); g.rotation.z = a });
    }

    // UV-indeks: ballen er sola, strålene spretter ut og brillene felles ut og lander
    rays.visible = p > 3.5; specs.visible = p > 3.5 || dj > .68;
    if (specs.parent !== (dj > .5 ? head : world)) (dj > .5 ? head : world).add(specs);
    specs.scale.setScalar(1);
    if (p > 3.5) {
      rays.position.set(0, -.12, -.25); rays.rotation.z = (1 - uv) * 1.6;
      rays.children.forEach((g, i) => { const t = seg(uv, i / 14 * .4, .6 + i / 14 * .4), m = g.children[0]; m.position.y = mix(.9, 1.74, t); m.scale.setScalar(t + .0001) });
      const land = seg(p, 3.62, 3.96); specs.position.set(0, mix(4.6, .14, land), 1.24); specs.rotation.set((1 - land) * -.7, (1 - land) * .6, 0);
      arms.forEach(h => h.rotation.y = -h.userData.d * (1 - seg(p, 3.62, 3.86)) * 1.45);
    }
    if (dj > .5) { arms.forEach(h => h.rotation.y = 0); const on = seg(dj, .7, .87), opp = seg(dj, .89, .99); specs.scale.setScalar(.3); specs.position.set(0, mix(mix(3, .03, on), .375, opp), mix(.395, .475, opp) + Math.sin(opp * Math.PI) * .08); specs.rotation.set((1 - on) * -.9 - opp * .1, (1 - on) * 1.2, 0) } // solbrillene lander på Jeppe og skyves opp i håret

    // Velkomst: bokstavene detter på plass, tingene fra appene svever rundt, og alt skytes ut når du ruller
    letters.visible = p < -.36 && away < .74; wine.material.uniforms.back.value.set(bgs[VIN]).multiplyScalar(letters.visible ? .5 : 1); glass.children[0].material = letters.visible ? thinGlass : realGlass;
    if (letters.visible) {
      const t = clamp((p + .985) / .64), fly = t * t * (2.2 - 1.2 * t), c = calm.matches ? 0 : clock, vw = U * cam.aspect / 2, vh = U / 2;
      hops.forEach((o, i) => {
        if (!o.m) return;
        const q = clamp((enter * 1.75 - i * .085) / .8), land = q < .55 ? 1 - (q / .55) ** 2 : .13 * Math.sin((q - .55) / .45 * Math.PI) * (1 - q) * 2, up = Math.sin(o.j * Math.PI) ** 2 * .15 * em;
        o.m.scale.setScalar(em); o.m.position.set(o.x + o.out.x * fly * (vw * 1.3 + 2), o.y + land * (vh + em) + up + Math.sin(c * 1.5 + i * .9) * .022 * em + o.out.y * fly * 7.5, fly * 4.5);
        o.m.rotation.set(o.spin.x * fly + my * .1 + land * .5, o.spin.y * fly + mx * .15 + Math.sin(c * .9 + i) * .05, o.spin.z * fly + land * o.spin.z * .3);
      });
      // x og y er andeler av halve skjermen, z og størrelse i scenens mål
      const hover = (g, i, x, y, z, size) => {
        const pop = calm.matches ? 1 : seg(enter, .45 + i * .08, .8 + i * .06), d = Math.hypot(x, y) || 1;
        g.visible = true; g.scale.setScalar((size * pop + .0001) / K);
        g.position.set((x * vw + x / d * fly * (vw * 1.3 + 2) + mx * z * .12) / K, (y * vh + y / d * fly * 7 + Math.sin(c * .8 + i * 2) * .09 - my * z * .1 - Y) / K, (z + fly * 3) / K);
      };
      const N3 = narrow, under = (dot.y - dot.r) * U, foot = (H / 2 - feet[HI].offsetTop) * U / H, low = (under + foot) / 2 / vh + .012, fit = clamp((under - foot) / 1.3, .45, 1.1), s = N3 ? clamp(cam.aspect / .46, .8, 1.3) : clamp(cam.aspect / 1.6, .7, 1.1);
      const roll = .3 + Math.sin(c * .7) * .07 + fly * 2;
      hover(glass, 0, N3 ? .52 : .76, N3 ? low : .42, N3 ? .3 : -.9, N3 ? .36 * fit : .8 * s); glass.rotation.set(.22, 0, -roll); crown.visible = spray.visible = false; pour(1.05, Math.tan(clamp(roll, -1, 1)) + Math.sin(c * 1.4) * .06, Math.cos(c * 1.1) * .04, .012, c * .02);
      hover(phones, 1, N3 ? -.5 : -.74, N3 ? low + .01 : .56, N3 ? .3 : -.9, N3 ? .5 * fit : 1.02 * s); phones.rotation.set(-.15 + my * .2, .5 + Math.sin(c * .6) * .2 + fly * 3, .28);
      phones.children.forEach((g, i) => { g.visible = i === 2; if (g.visible) { g.position.set(0, 0, 0); g.rotation.z = 0 } });
      hover(deck, 2, N3 ? .42 : .1, N3 ? .8 : -.52, N3 ? -.9 : .5, (N3 ? .72 : 1.02) * s); deck.rotation.set(-.25 + my * .2, .3 + Math.sin(c * .5 + 1) * .22 - fly * 2, -.12);
      deck.children.forEach((g, i) => { g.visible = i < 4; if (g.visible) { const a = (1.5 - i) * .3; g.position.set(-Math.sin(a) * 1.5, Math.cos(a) * 1.5 - 1.5, i * .03); g.rotation.z = a } });
      if (dj <= .5) { const g1 = hops[N3 ? 0 : 2], g2 = hops[N3 ? 1 : 3], wear = seg(enter, .8, 1), gx = (g1.x + g2.x) / 2;
      hover(specs, 3, 0, 0, 0, em * (N3 ? .42 : .46)); specs.position.set((gx + g1.out.x * fly * 5) / K, (g1.y + (N3 ? .66 : .34) * em + mix(1.6, 0, calm.matches ? 1 : wear) + fly * 6 - Y) / K, (.2 * em + fly * 5) / K); specs.rotation.set(my * .2 + fly * 2 - (N3 ? .1 : 0), mx * .3, fly * 1.5 + (N3 ? .1 : -.04)); arms.forEach(h => h.rotation.y = 0) }
    }

    // DJ: sola går opp, og fjellet, utstyret og Jeppe kommer opp foran. Baklengs når du ruller videre: sola går ned og det blir natt
    sky.visible = mount.visible = dj > 0; rig.visible = dj > .42;
    wall.material.opacity = .2 * seg(p, -.96, -.6) ; sun.color.set('#FFFFFF').lerp(dusk, seg(dj, .3, .8));
    if (dj > 0) {
      const size = narrow ? .125 : .16, rise = seg(dj, .46, .95), live = calm.matches ? 0 : 1, beat = live * Math.max(0, 1 - clock * BPS % 1 * 2.2);
      // Dansen er bare myke bølger i takt. bob gynger én gang per taktslag, side svaier over to. lag gjør at hode og hånd kommer litt etter kroppen
      const bob = lag => { const a = (clock * BPS - lag) * Math.PI * 2; return live * (Math.cos(a) + .24 * Math.cos(2 * a - .7)) }, side = lag => live * Math.sin((clock * BPS - lag) * Math.PI);
      // Discokula henger bak Jeppe. Ruller du videre, flyr den bort over plassen til prikken i raggan.no, blir glatt og gul, og slippes ned
      const u = seg(away, .392, 1), x = mix(dot.x, X / U, u), y = mix(.36, mix(.8, (Y + .5 * K) / U, intro < 1 ? rise : 1), u), snurr = clock * .22;
      if (away > .392) { place(x, y, mix(dot.r, size, u), mix(1, -29, clamp((u - .4) / .6))); ball.rotation.set(0, ((snurr + Math.PI) % (2 * Math.PI) - Math.PI) * u, mix(9, 2 * Math.PI + .16, u)) }
      disco.value = seg(away, .45, .8); lack.clearcoat = 1 - disco.value; lack.envMapIntensity = 1 + .25 * disco.value; sky.material.uniforms.spin.value = mount.material.uniforms.spin.value = snurr;
      sky.material.uniforms.day.value = seg(away, .3, .95) * .14; sky.material.uniforms.sun.value.set(y, seg(dj, .3, .9) * seg(away, .25, .45) * (1 + (bob(0) + 1) * .05), cam.aspect * 1.05, x);
      mount.position.y = mix(-9, lift0, seg(dj, .3, .92));
      const up = seg(dj, .45, .78), open = seg(dj, .66, .97), on = seg(dj, .78, 1) * 1.2;
      rig.position.set(0, mix(-5, -1.3, up), .3); rig.scale.setScalar(narrow ? .765 : .855); rig.rotation.set(mix(-1.5, -.62, up) + my * .1, mx * .16, 0);
      [left, right].forEach((g, i) => { const s = i ? 1 : -1; g.position.set(s * 1.735 * open, 0, -.36 * (1 - open)); g.rotation.set(0, s * -.1 * open, Math.PI) }); // utstyret vender mot DJ-en, så skjermene er nærmest publikum
      jogs.forEach((g, i) => g.rotation.z = -(tid[i] * .8 + dj * 2) * (i ? .94 : 1)); waves.forEach((m, i) => m.offset.x = tid[i] * BPS / 8 + dj + i * .5);
      glow.forEach(g => g.m.color.copy(g.c).multiplyScalar(mix(.12, 1, seg(on, g.at, g.at + .2))));
      for (let c = 0; c < 6; c++) { const v = on > .5 ? 3 + (c < 2 || c > 3 ? 7 : 4.6) * beat + 3.2 * Math.abs(Math.sin(clock * (5 + Math.min(c, 4) * 1.7) + c)) + hype * 4 : 0; for (let k = 0; k < SEG; k++) leds.setColorAt(c * SEG + k, LED[k >= v ? 3 : k > 11 ? 2 : k > 8 ? 1 : 0]) }
      leds.instanceColor.needsUpdate = true;
      const come = seg(dj, .6, .9), lift = seg(dj, .76, .99), k = mix(.6, 1.04, come), y0 = mix(-1.55, .3, come), wild = 1 + hype * .6;
      me.visible = come > 0; me.position.set(side(0) * .055 * wild, y0 - .025 - bob(0) * .034 * wild, mix(-1.3, -.78, come)); me.scale.set(k * (1 + bob(0) * .008), k * (1 - bob(0) * .014), k); me.rotation.set(.04 + bob(.05) * .012, side(.1) * .09, side(.08) * -.035 * wild);
      head.rotation.set(.1 + bob(.12) * .07 * wild + my * .15, -.16 + side(.25) * .09 + mx * .4, .05 + side(.3) * .06);
      // Venstre hånd følger mikseren, ikke kroppen: den løftes over kanten og blir liggende oppå faderne, med albuen over plata
      me.updateMatrix(); rig.updateMatrix(); still.copy(me.matrix).invert().multiply(rig.matrix); const lay = seg(dj, .8, .98);
      hang.set(-.74, -.76, -.05); over.set(-.8, 1.5, .8).applyMatrix4(still); rest.set(-.36 + side(.4) * .014, .87, .505).applyMatrix4(still);
      mixArm.H.lerpVectors(hang, over, lay).lerp(over.lerp(rest, lay), lay); poleL.set(-1, .25, .75).transformDirection(still).lerp(hang.set(-1, 0, -.3), 1 - lay); reach(mixArm, poleL);
      mixArm.hand.quaternion.identity().slerp(flatten.copy(mixArm.fore.quaternion).invert().multiply(hold.copy(me.quaternion).invert().multiply(rig.quaternion)).multiply(palm), lay); // flat hånd, med fingrene ned mot faderne
      popArm.H.set(mix(.74, 1.06, lift) + side(.2) * .05 * lift, mix(-.76, .12, lift) - bob(.18) * (.055 + hype * .06) * lift, mix(-.05, .3, lift)); reach(popArm, poleR); popArm.hand.rotation.set(bob(.3) * .13, .35, side(.35) * -.1);
    } else me.visible = false;
    const sway = seg(p, -.6, 0) ; world.rotation.set(my * .12 * sway, mx * .22 * sway, 0);
  }

  // Scratching: ta tak i en plate med musa. Hver plate har sin egen tid, så bølgeformen på skjermen følger med. fart er 1 i vanlig avspilling
  const fart = [1, 1], ray = new T.Raycaster(), peker = new T.Vector2(), inn = new T.Matrix4(); let tak = null;
  const vinkel = (i, x, y) => { // hvor på platen musa er, eller null når den er utenfor og du ikke alt holder
    ray.setFromCamera(peker.set(x / W * 2 - 1, 1 - y / H * 2), cam); const g = jogs[i], { origin: o, direction: d } = ray.ray.applyMatrix4(inn.copy(g.parent.matrixWorld).invert()), t = (g.position.z - o.z) / d.z;
    const a = o.x + d.x * t - g.position.x, b = o.y + d.y * t - g.position.y; return tak || Math.hypot(a, b) < 200 ? Math.atan2(b, a) : null;
  };
  const finn = e => { if (e.pointerType !== 'mouse' || Math.abs(cur - DJ) > .1 || e.target.closest?.('a,button,dialog')) return null; for (const i of [0, 1]) { const a = vinkel(i, e.clientX, e.clientY); if (a !== null) return { i, a, x: e.clientX, y: e.clientY } } return null };
  const slipp = () => { if (tak) { fart[tak.i] = tak.v; tak = null; root.style.cursor = '' } };
  const scratch = dt => {
    if (tak && Math.abs(cur - DJ) > .1) slipp();
    if (tak) {
      const a = vinkel(tak.i, tak.x, tak.y), da = Math.atan2(Math.sin(a - tak.a), Math.cos(a - tak.a)), d = -da / (.8 * (tak.i ? .94 : 1)); tak.a = a; if (da) dirty = true;
      tid[tak.i] += d; tak.v = mix(tak.v, clamp(d / Math.max(dt, .004), -14, 14), 1 - Math.exp(-dt * 25)); fart[tak.i] = 0;
    }
    for (const i of [0, 1]) if (tak?.i !== i) fart[i] = mix(fart[i], 1, 1 - Math.exp(-dt * 4)); // slippes den i fart, spinner den litt videre før den er tilbake i takt
  };
  addEventListener('pointerdown', e => { if (e.button === 0 && (tak = finn(e))) { tak.v = 0; root.style.cursor = 'grabbing' } });
  addEventListener('pointermove', e => { if (tak) { if (e.buttons & 1) { tak.x = e.clientX; tak.y = e.clientY } else slipp() } else if (e.pointerType === 'mouse') root.style.cursor = finn(e) ? 'grab' : '' }, { passive: true });
  for (const t of ['pointerup', 'pointercancel', 'blur']) addEventListener(t, slipp);
  addEventListener('selectstart', e => { if (tak) e.preventDefault() });

  let cur = where(), prev = performance.now(), px0 = cur, slow = .014;
  function frame(now) {
    requestAnimationFrame(frame);
    if (document.hidden) { prev = now; return }
    const dt = Math.min(.05, (now - prev) / 1000); prev = now;
    const moving = cur !== (cur = calm.matches ? Math.round(where()) : pos);
    if (intro < 1) intro = Math.min(1, intro + dt / 2);
    mx = mix(mx, tmx, 1 - Math.exp(-dt * 5)); my = mix(my, tmy, 1 - Math.exp(-dt * 5));
    if (Math.abs(cur - VIN) < .25 && stir(dt, clamp(tmx * cam.aspect, -.9, .9), tmy)) dirty = true;
    // Klarer ikke telefonen 50 bilder i sekundet, tegner vi litt grovere i stedet for å hakke
    if (moving && !coarse && (slow = mix(slow, dt, .06)) > .02) { coarse = true; resize() }
    hype = mix(hype, party, 1 - Math.exp(-dt * 4));
    if (shift !== alle) { shift = calm.matches || Math.abs(alle - shift) < .001 ? alle : mix(shift, alle, 1 - Math.exp(-dt * 6)); dirty = true } // på mobil viker Jeppe til høyre for den åpne listen
    if (cur < 1.65 && !calm.matches) { const d = dt * (1 + hype * .5); clock += d; tid[0] += d * fart[0]; tid[1] += d * fart[1]; dirty = true } // velkomsten og DJ-en lever bare mens du ser dem
    scratch(dt);
    for (const o of hops) if (o.j < 1) o.j = Math.min(1, o.j + dt / 1.1);
    // Tegn bare når noe har endret seg
    if (!dirty && cur === px0 && intro === 1 && Math.abs(tmx - mx) + Math.abs(tmy - my) < .0006) return;
    dirty = intro < 1; px0 = cur;
    chrome(cur); pose(cur - 2); renderer.render(scene, cam);
  }
  resize(); addEventListener('resize', resize);
  addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && !calm.matches) { tmx = e.clientX / W * 2 - 1; tmy = e.clientY / H * 2 - 1 } }, { passive: true });
  calm.addEventListener('change', () => { intro = 1; tmx = tmy = 0; dirty = true });
  document.getElementById('scene').addEventListener('webglcontextrestored', () => dirty = true);
  // Bokstavene letter litt når musa kommer inn over dem, eller du trykker
  const poke = e => {
    if (Math.abs(cur - HI) > .15 || calm.matches) return;
    const k = 24 * Math.tan(Math.PI / 12) / H, x = (e.clientX - W / 2) * k, y = (H / 2 - e.clientY) * k;
    hops.forEach((o, i) => { const mid = i === 6 ? 0 : .27 * em; const on = Math.abs(x - o.x) < .3 * em && Math.abs(y - o.y - mid) < .4 * em; if (on && o.j === 1 && (!o.on || e.type === 'pointerdown')) o.j = 0; o.on = on });
  };
  addEventListener('pointerdown', poke, { passive: true }); addEventListener('pointermove', e => { if (e.pointerType === 'mouse') poke(e) }, { passive: true });
  // Tegn hver scene én gang først, så ingenting må lages mens du drar
  const wait = intro; intro = 1;
  for (const p of [-2, -1.45, -1, .6, .75, 1, 1.7, 3, 4]) { pose(p); renderer.render(scene, cam) }
  intro = wait;
  root.classList.add('gl'); prev = performance.now();
  requestAnimationFrame(frame);
}
