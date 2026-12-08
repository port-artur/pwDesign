import {cabinetPath, getSession, memberUrl, portalView, preview, publicRoom, readPreviewReceipt} from '../account.js';

const root = document.getElementById('root');
const url = new URL(location.href);
const view = url.hash.slice(1);
const result = url.searchParams.get('auth');

function loginUrl(notice) {
  const target = new URL('/?login', location.origin);
  const currentView = location.hash.slice(1);
  if (url.searchParams.has('profile')) target.searchParams.set('next', 'profile');
  else if (portalView(currentView)) target.searchParams.set('next', currentView);
  if (notice) target.searchParams.set('notice', notice);
  return target.href;
}

async function startPortal() {
  if (url.searchParams.has('register') && !result) {
    location.replace('/join/');
    return;
  }
  if (preview && !publicRoom(view) && !result && readPreviewReceipt()) {
    location.replace(cabinetPath);
    return;
  }
  const session = preview ? null : await getSession().catch(() => null);
  const user = session?.user;
  if (!user && (!publicRoom(view) || result || url.searchParams.has('login'))) {
    const home = !url.search && ['', 'home', 'activities'].includes(view);
    location.replace(home ? (view === 'activities' ? '/#clan' : '/') : loginUrl(result));
    return;
  }
  if (preview && publicRoom(view)) {
    location.replace('https://newtag.pw/#' + view);
    return;
  }

  const profileRequested = url.searchParams.has('profile');
  if (user && !result && !profileRequested && (url.searchParams.has('login') || user.status !== 'approved')) {
    location.replace(memberUrl(user, view));
    return;
  }
  let openProfile = Boolean(user && profileRequested);
  if (user?.status === 'approved' && !portalView(view)) {
    url.hash = 'valor';
    history.replaceState(history.state, '', url);
  }

  // The original client still owns the authenticated session, permissions,
  // profile actions and public watch rooms. Its public navigation is canonical.
  root.addEventListener('click', event => {
    const link = event.target.closest('a,button');
    if (!link) return;
    let href;
    if (link.matches('[data-track="register"]')) href = '/join/';
    else if (link.matches('[data-track="login"]')) href = loginUrl();
    else if (link.matches('a.brand,[data-track="nav_home"],[data-track="nav_activities"]')) href = link.getAttribute('href');
    if (!href) return;
    event.stopPropagation();
    if (link.tagName === 'A') return; // Normal link behaviour, including opening a new tab.
    event.preventDefault();
    location.assign(href);
  }, true);

  let sawMember = false;
  const welcome = document.getElementById('member-welcome');
  function adapt() {
    const header = root.querySelector('.site-header');
    if (!header) return;
    document.getElementById('portal-loading').hidden = true;
    const crest = header.querySelector('.brand-icon');
    if (crest && crest.getAttribute('src') !== '/art/sword-mark.webp') crest.src = '/art/sword-mark.webp';
    for (const link of header.querySelectorAll('a.brand,[data-track="nav_home"],[data-track="nav_activities"]')) {
      link.setAttribute('href', link.dataset.track === 'nav_activities' ? '/#clan' : '/');
    }
    const profile = header.querySelector('[data-track="profile"]');
    const cabinet = header.querySelector('[data-cabinet-link]');
    if (profile) {
      sawMember = true;
      if (!cabinet) {
        const link = document.createElement('a');
        link.className = profile.className;
        link.href = cabinetPath;
        link.textContent = 'Мой кабинет';
        link.dataset.cabinetLink = '';
        profile.before(link);
      }
      profile.hidden = true;
      if (openProfile) {
        openProfile = false;
        profile.click();
      }
    } else {
      cabinet?.remove();
      if (sawMember) {
        sawMember = false;
        if (!publicRoom(location.hash.slice(1))) { location.replace('/'); return; }
      }
    }
    // Keep the original client's notices, including Telegram callbacks.
    const main = root.querySelector('main.wrap');
    const hasHome = main?.querySelector('.hero');
    const memberHome = main?.querySelector('.member-welcome');
    if (profile && hasHome && !memberHome) main.append(welcome.content.cloneNode(true));
    else if (!hasHome) memberHome?.remove();
  }
  new MutationObserver(adapt).observe(root, {subtree: true, childList: true});
  root.addEventListener('click', event => {
    if (event.target.closest('[data-open-member-profile]')) root.querySelector('[data-track="profile"]')?.click();
  });
  await new Promise((resolve, reject) => {
    const style = document.createElement('link');
    style.rel = 'stylesheet';
    style.href = '/assets/index-C_SpgQgV.css';
    style.onload = resolve;
    style.onerror = reject;
    document.head.insertBefore(style, document.querySelector('link[href="/theme.css"]'));
  });
  await import('/assets/index-BBT3oKZt.js');
}

startPortal().catch(() => {
  const note = document.getElementById('portal-loading');
  note.hidden = false;
  note.textContent = 'Не удалось открыть кабинет. ';
  const link = document.createElement('a');
  link.href = '/?login';
  link.textContent = 'Вернуться ко входу';
  note.append(link);
});
