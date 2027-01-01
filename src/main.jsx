import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import barba from '@barba/core';
import gsap from 'gsap';
import './style.css';
import logo from './logo.svg?raw';
import {
  store,
  TEAM_TOKEN,
  BASE_PATH,
  app,
  start,
  onScripts,
  stepIndexOf,
  scripts,
  toast,
  bellStart,
} from './lib.js';
import { Home, Script, Shoot, Team } from './views.jsx';
import { Gate } from './gate.jsx';

gsap.config({ nullTargetWarn: false });
const byId = (id) => document.getElementById(id);
const prefersCalm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const VIEWS = { home: Home, script: Script, shoot: Shoot, team: Team };
const roots = new Map();
const scriptIdIn = (url) => new URL(url, location.href).searchParams.get('id');

// Starts the React page inside a Barba container and moves the 3D route to it.
function mount(container, pageName, url, jump) {
  document.body.dataset.page = pageName;
  const View = VIEWS[pageName];
  const root = createRoot(container);
  const id = scriptIdIn(url);
  roots.set(container, root);
  flushSync(() => root.render(<View id={id} />));
  const routeAnchor = container.querySelector('[data-route]');
  app.scene?.place(routeAnchor, { crowd: pageName === 'home', id, jump });
  byId('route').classList.toggle('off', !routeAnchor);
}
const unmount = (container) => {
  roots.get(container)?.unmount();
  roots.delete(container);
};

const splash = byId('splash');
splash.innerHTML = logo;

// The opening: the logo is drawn, then settles into the header.
function intro() {
  const svg = splash.firstElementChild;
  const waveParts = [...svg.querySelectorAll('.route path')];
  const dots = svg.querySelectorAll('circle');
  const headerLogo = document.querySelector('[data-logo]');
  if (prefersCalm) {
    splash.remove();
    return;
  }
  const timeline = gsap.timeline({ onComplete: () => splash.remove() });
  waveParts.forEach((part) => {
    const length = part.getTotalLength();
    gsap.set(part, { strokeDasharray: length, strokeDashoffset: length });
  });
  gsap.set(dots, { scale: 0, transformOrigin: '50% 50%' });
  timeline
    .set(splash, { className: 'go' })
    .from(svg.querySelectorAll(':scope > path'), {
      opacity: 0,
      x: (index) => (index ? 40 : -40),
      duration: 0.5,
      ease: 'power3.out',
    })
    .to(waveParts, { strokeDashoffset: 0, duration: 0.45, stagger: 0.38, ease: 'power1.inOut' }, '-=.2')
    .to(dots, { scale: 1, duration: 0.35, ease: 'back.out(3)' }, '-=.1');
  // The word settles into the header while the wave carries on as the 3D route.
  if (headerLogo) {
    const splashBox = svg.getBoundingClientRect();
    const headerBox = headerLogo.getBoundingClientRect();
    timeline.to(
      svg,
      {
        x: headerBox.x - splashBox.x,
        y: headerBox.y - splashBox.y,
        scale: headerBox.width / splashBox.width,
        transformOrigin: '0 0',
        duration: 0.7,
        ease: 'power3.inOut',
      },
      '+=.1',
    );
  }
  timeline
    .to(splash, { backgroundColor: 'rgba(0,7,29,0)', duration: 0.6 }, '<')
    .call(() => app.scene?.reveal(1.5), [], '<');
  timeline.from(
    '.rise',
    { opacity: 0, y: 26, duration: 0.55, stagger: 0.06, ease: 'power3.out', clearProps: 'all' },
    '<.25',
  );
  if (!headerLogo) timeline.to(svg, { opacity: 0, duration: 0.3 }, '<');
}

const pageParts = {
  leaving: (container) => container.querySelectorAll('.rise'),
  sheet: (container) => container.querySelector('.sheet'),
};
const MOTION = prefersCalm ? 0 : 1;
barba.hooks.beforeEnter(({ next }) => {
  if (roots.has(next.container)) return;
  scrollTo(0, 0);
  /* Barba also reports the first page, already mounted */ mount(
    next.container,
    next.namespace,
    next.url.href,
    false,
  );
});
barba.hooks.afterLeave(({ current }) => unmount(current.container));
barba.hooks.after(({ next }) => {
  if (next.namespace !== 'script' && next.namespace !== 'shoot')
    document.title = next.namespace === 'team' ? 'شارك مع فريقك' : 'سكريبتات TechRoute';
});
const leave = ({ current }) => {
  const sheet = pageParts.sheet(current.container);
  return sheet
    ? gsap.to(sheet, { y: innerHeight * 0.5, opacity: 0, duration: 0.32 * MOTION, ease: 'power2.in' })
    : gsap.to(pageParts.leaving(current.container), {
        y: -18,
        opacity: 0,
        duration: 0.26 * MOTION,
        stagger: { amount: 0.1 },
        ease: 'power2.in',
      });
};
const enter = ({ next }) => {
  const sheet = pageParts.sheet(next.container);
  const timeline = gsap.timeline();
  if (sheet)
    timeline.from(sheet, {
      y: innerHeight * 0.8,
      rotateX: -14,
      transformOrigin: '50% 0',
      transformPerspective: 1200,
      duration: 0.75 * MOTION,
      ease: 'power4.out',
      clearProps: 'all',
    });
  timeline.from(
    pageParts.leaving(next.container),
    {
      y: 22,
      opacity: 0,
      duration: 0.45 * MOTION,
      stagger: { amount: 0.22 },
      ease: 'power3.out',
      clearProps: 'all',
    },
    sheet ? 0.15 : 0,
  );
  return timeline;
};

// Everything after sign-in: the first page, page changes, and syncing every 15 seconds.
function run() {
  const first = document.querySelector('[data-barba=container]');
  const pageName = first.dataset.barbaNamespace;
  mount(first, pageName, location.href, true);
  barba.init({
    timeout: 12000,
    preventRunning: true,
    prefetchIgnore: true,
    cacheIgnore: false,
    prevent: ({ el: element }) => element.hasAttribute('data-reload'),
    requestError: () => {
      toast('ما قدرت افتح الصفحة، تأكد من النت');
      return false;
    },
    transitions: [
      {
        name: 'shoot',
        from: { namespace: ['script'] },
        to: { namespace: ['shoot'] },
        leave: ({ current }) =>
          gsap.to(pageParts.sheet(current.container), {
            clipPath: 'inset(48% 0% 48% 0% round 40px)',
            opacity: 0,
            duration: 0.42 * MOTION,
            ease: 'power3.in',
          }),
        enter,
      },
      { name: 'page', leave, enter },
    ],
  });
  app.go = (url) => barba.go(url);
  onScripts((scriptList) =>
    app.scene?.beads(scriptList.map((script) => ({ id: script.id, step: stepIndexOf(script) })).reverse()),
  );
  document.body.classList.add('in');
  intro();
  store.sync().then(bellStart);
  setInterval(() => document.hidden || store.sync(), 15000);
  addEventListener('online', () => store.sync());
  addEventListener('focus', () => store.sync());
}

(async () => {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  const scene = import('./scene.js')
    .then((module) => {
      app.scene = module.createScene(byId('route'));
    })
    .catch(() => document.body.classList.add('flat'));
  await store.load();
  start();
  const gate = createRoot(byId('gate'));
  const code = /^#setup=(.+)/.exec(location.hash)?.[1];
  addEventListener('hashchange', () => {
    if (location.hash.startsWith('#setup=')) location.reload();
  });
  const showGate = (why) => {
    splash.remove();
    document.querySelectorAll('dialog[open]').forEach((dialog) => dialog.close());
    document.body.classList.remove('in');
    gate.render(
      <Gate
        why={why}
        code={code}
        onDone={async () => {
          history.replaceState(null, '', location.pathname + location.search);
          location.reload();
        }}
      />,
    );
  };
  // The member link last opened here, so a script address shared in the group opens with this member's own access.
  const savedTeamLink = {
    get: () => {
      try {
        return localStorage.getItem('mine') || '';
      } catch {
        return '';
      }
    },
    set: (token) => {
      try {
        if (token) {
          localStorage.setItem('mine', token);
        } else {
          localStorage.removeItem('mine');
        }
      } catch {}
    },
  };
  store.onsignin = (why) => {
    if (why === 'revoked' && savedTeamLink.get() === TEAM_TOKEN) savedTeamLink.set('');
    showGate(why);
  };
  if (TEAM_TOKEN) {
    try {
      store.team = (await store.api('me')).team;
      savedTeamLink.set(TEAM_TOKEN);
      await store.sync();
    } catch (error) {
      if (error.code === 'revoked') return;
      if (!scripts().length && !store.waiting()) return showGate('offline');
    }
  } else if (code || !store.signed) {
    let account = null;
    try {
      account = await store.api('me');
    } catch {}
    if (code && account && !account.ready) return showGate('setup');
    if (account?.signed) await store.signIn();
    else if (
      !store.signed &&
      !code &&
      scriptIdIn(location.href) &&
      /^[a-z0-9]{20,40}$/.test(savedTeamLink.get())
    )
      return location.replace('/t/' + savedTeamLink.get() + location.pathname + location.search);
    else if (!store.signed) return showGate(account ? (account.ready ? 'signin' : 'new') : 'offline');
  }
  await Promise.race([scene, new Promise((resolve) => setTimeout(resolve, 6000))]);
  if (document.body.dataset.page === 'team' && TEAM_TOKEN) location.replace(BASE_PATH);
  if (document.fonts)
    await Promise.race([document.fonts.ready, new Promise((resolve) => setTimeout(resolve, 800))]);
  run();
})();
