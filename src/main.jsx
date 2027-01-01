import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import barba from '@barba/core';
import gsap from 'gsap';
import './style.css';
import logo from './logo.svg?raw';
import { store, TEAM, BASE, app, start, onScripts, stepOf, scripts, toast, bellStart } from './lib.js';
import { Home, Script, Shoot, Team } from './views.jsx';
import { Gate } from './gate.jsx';

gsap.config({ nullTargetWarn: false });
const $ = id => document.getElementById(id), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const VIEWS = { home: Home, script: Script, shoot: Shoot, team: Team }, roots = new Map();
const idIn = url => new URL(url, location.href).searchParams.get('id');

function mount(el, ns, url, jump) {
  document.body.dataset.page = ns;
  const View = VIEWS[ns], root = createRoot(el), id = idIn(url); roots.set(el, root);
  flushSync(() => root.render(<View id={id} />));
  const a = el.querySelector('[data-route]');
  app.scene?.place(a, { crowd: ns === 'home', id, jump });
  $('route').classList.toggle('off', !a);
}
const unmount = el => { roots.get(el)?.unmount(); roots.delete(el); };

const splash = $('splash'); splash.innerHTML = logo;
function intro() {
  const svg = splash.firstElementChild, wave = [...svg.querySelectorAll('.route path')], dots = svg.querySelectorAll('circle'), to = document.querySelector('[data-logo]');
  if (calm) { splash.remove(); return; }
  const tl = gsap.timeline({ onComplete: () => splash.remove() });
  wave.forEach(p => { const l = p.getTotalLength(); gsap.set(p, { strokeDasharray: l, strokeDashoffset: l }); });
  gsap.set(dots, { scale: 0, transformOrigin: '50% 50%' });
  tl.set(splash, { className: 'go' }).from(svg.querySelectorAll(':scope > path'), { opacity: 0, x: i => i ? 40 : -40, duration: .5, ease: 'power3.out' })
    .to(wave, { strokeDashoffset: 0, duration: .45, stagger: .38, ease: 'power1.inOut' }, '-=.2').to(dots, { scale: 1, duration: .35, ease: 'back.out(3)' }, '-=.1');
  // The word settles into the header while the wave carries on as the 3D route.
  if (to) { const a = svg.getBoundingClientRect(), b = to.getBoundingClientRect(); tl.to(svg, { x: b.x - a.x, y: b.y - a.y, scale: b.width / a.width, transformOrigin: '0 0', duration: .7, ease: 'power3.inOut' }, '+=.1'); }
  tl.to(splash, { backgroundColor: 'rgba(0,7,29,0)', duration: .6 }, '<').call(() => app.scene?.reveal(1.5), [], '<');
  tl.from('.rise', { opacity: 0, y: 26, duration: .55, stagger: .06, ease: 'power3.out', clearProps: 'all' }, '<.25');
  if (!to) tl.to(svg, { opacity: 0, duration: .3 }, '<');
}

const page = { leaving: el => el.querySelectorAll('.rise'), sheet: el => el.querySelector('.sheet') };
const D = calm ? 0 : 1;
barba.hooks.beforeEnter(({ next }) => { if (roots.has(next.container)) return; scrollTo(0, 0);  /* Barba also reports the first page, already mounted */ mount(next.container, next.namespace, next.url.href, false); });
barba.hooks.afterLeave(({ current }) => unmount(current.container));
barba.hooks.after(({ next }) => { if (next.namespace !== 'script' && next.namespace !== 'shoot') document.title = next.namespace === 'team' ? 'شارك مع فريقك' : 'سكريبتات TechRoute'; });
const leave = ({ current }) => {
  const sheet = page.sheet(current.container);
  return sheet ? gsap.to(sheet, { y: innerHeight * .5, opacity: 0, duration: .32 * D, ease: 'power2.in' }) : gsap.to(page.leaving(current.container), { y: -18, opacity: 0, duration: .26 * D, stagger: { amount: .1 }, ease: 'power2.in' });
};
const enter = ({ next }) => {
  const sheet = page.sheet(next.container), tl = gsap.timeline();
  if (sheet) tl.from(sheet, { y: innerHeight * .8, rotateX: -14, transformOrigin: '50% 0', transformPerspective: 1200, duration: .75 * D, ease: 'power4.out', clearProps: 'all' });
  tl.from(page.leaving(next.container), { y: 22, opacity: 0, duration: .45 * D, stagger: { amount: .22 }, ease: 'power3.out', clearProps: 'all' }, sheet ? .15 : 0);
  return tl;
};

function run() {
  const first = document.querySelector('[data-barba=container]'), ns = first.dataset.barbaNamespace;
  mount(first, ns, location.href, true);
  barba.init({
    timeout: 12000, preventRunning: true, prefetchIgnore: true, cacheIgnore: false,
    prevent: ({ el }) => el.hasAttribute('data-reload'),
    requestError: () => { toast('ما قدرت افتح الصفحة، تأكد من النت'); return false; },
    transitions: [
      { name: 'shoot', from: { namespace: ['script'] }, to: { namespace: ['shoot'] }, leave: ({ current }) => gsap.to(page.sheet(current.container), { clipPath: 'inset(48% 0% 48% 0% round 40px)', opacity: 0, duration: .42 * D, ease: 'power3.in' }), enter },
      { name: 'page', leave, enter },
    ],
  });
  app.go = url => barba.go(url);
  onScripts(l => app.scene?.beads(l.map(s => ({ id: s.id, st: stepOf(s) })).reverse()));
  document.body.classList.add('in'); intro();
  store.sync().then(bellStart); setInterval(() => document.hidden || store.sync(), 15000);
  addEventListener('online', () => store.sync()); addEventListener('focus', () => store.sync());
}

(async () => {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  const scene = import('./scene.js').then(m => { app.scene = m.createScene($('route')); }).catch(() => document.body.classList.add('flat'));
  await store.load(); start();
  const gate = createRoot($('gate')), code = /^#setup=(.+)/.exec(location.hash)?.[1];
  addEventListener('hashchange', () => { if (location.hash.startsWith('#setup=')) location.reload(); });
  const ask = why => { splash.remove(); document.querySelectorAll('dialog[open]').forEach(d => d.close()); document.body.classList.remove('in'); gate.render(<Gate why={why} code={code} onDone={async () => { history.replaceState(null, '', location.pathname + location.search); location.reload(); }} />); };
  // The member link last opened here, so a script address shared in the group opens with this member's own access.
  const mine = { get: () => { try { return localStorage.getItem('mine') || ''; } catch { return ''; } }, set: t => { try { t ? localStorage.setItem('mine', t) : localStorage.removeItem('mine'); } catch {} } };
  store.onsignin = why => { if (why === 'revoked' && mine.get() === TEAM) mine.set(''); ask(why); };
  if (TEAM) { try { store.team = (await store.api('me')).team; mine.set(TEAM); await store.sync(); } catch (e) { if (e.code === 'revoked') return; if (!scripts().length && !store.waiting()) return ask('offline'); } }
  else if (code || !store.signed) { let me = null; try { me = await store.api('me'); } catch {} if (code && me && !me.ready) return ask('setup'); if (me?.signed) await store.signIn(); else if (!store.signed && !code && idIn(location.href) && /^[a-z0-9]{20,40}$/.test(mine.get())) return location.replace('/t/' + mine.get() + location.pathname + location.search); else if (!store.signed) return ask(me ? (me.ready ? 'signin' : 'new') : 'offline'); }
  await Promise.race([scene, new Promise(r => setTimeout(r, 6000))]);
  if (document.body.dataset.page === 'team' && TEAM) location.replace(BASE);
  if (document.fonts) await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 800))]);
  run();
})();
