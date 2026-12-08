import {cabinetPath, getSession, portalView, preview, previewReceiptKey, readPreviewReceipt, setAccountLink} from './account.js';
const application = { href: '/join/', label: 'Подать заявку' };

function followOriginalRoute() {
  const hash = location.hash.slice(1);
  const query = new URLSearchParams(location.search);
  if (query.has('register') && !query.has('auth')) {
    location.replace('/join/');
    return true;
  }
  if (portalView(hash) || query.has('auth') || query.has('profile')) {
    location.replace('/portal/' + location.search + location.hash);
    return true;
  }
  if (query.has('login') && !document.body.classList.contains('night')) {
    location.replace('/' + location.search);
    return true;
  }
  if (hash === 'activities') document.getElementById('clan').scrollIntoView();
  if (hash === 'home') window.scrollTo(0, 0);
  return false;
}

function setupPlaces(updateNavigation) {
  const dialog = document.querySelector('.place-dialog');
  if (typeof dialog.showModal !== 'function') return;
  const print = dialog.querySelector('.place-print');
  const title = document.getElementById('place-title');
  const description = document.getElementById('place-description');
  const action = document.getElementById('place-action');
  const places = {
    pvp: {
      detail: 'Клан ходит на ивенты и марафоны. За участие в активностях есть награды. Если играете постоянной группой, подать заявку можно всем составом.',
      action: application
    },
    farm: {
      detail: 'Поможем закрыть любой этап Клан Холла. На совместных походах общаемся в TeamSpeak. Адрес сервера — Newtag, подключиться можно из клиентов 3 и 6.',
      action: { label: 'Подключиться к TeamSpeak', href: '#contact' }
    },
    guide: {
      detail: 'На Карте Востока отмечены сундуки, ресурсы и квесты. Если нужна помощь в игре, обратись к офицерам в клановой беседе.',
      action: { label: 'Открыть Карту Востока ↗', href: document.querySelector('.actions .secondary').href, external: true }
    }
  };
  for (const link of document.querySelectorAll('[data-place]')) {
    link.setAttribute('aria-haspopup', 'dialog');
    link.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      const id = link.dataset.place;
      const article = document.getElementById(id);
      const place = places[id];
      print.src = article.querySelector('img').src;
      title.textContent = article.querySelector('h3').textContent.trim();
      description.textContent = place.detail;
      action.textContent = place.action.label;
      action.href = place.action.href;
      action.target = place.action.external ? '_blank' : '_self';
      action.rel = place.action.external ? 'noopener noreferrer' : '';
      dialog.showModal();
    });
  }
  action.addEventListener('click', event => {
    if (action.hash !== '#contact' || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    dialog.close();
    const voice = document.querySelector('.voice');
    voice.open = true;
    if (location.hash !== '#contact') history.pushState(null, '', '#contact');
    document.getElementById('contact').scrollIntoView();
    voice.querySelector('summary').focus({ preventScroll: true });
    updateNavigation();
  });
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
  });
}

function setupClock() {
  const launch = document.querySelector('.launch');
  const target = Date.parse(launch.querySelector('time').dateTime);
  const clock = launch.querySelector('[role="timer"]');
  const units = [...clock.querySelectorAll('[data-unit]')].map(node => ({
    node, label: node.nextElementSibling,
    format: new Intl.NumberFormat('ru', {style: 'unit', unit: node.dataset.unit, unitDisplay: 'long'})
  }));
  let visible = true;
  let timer;
  function update() {
    clearTimeout(timer);
    const remaining = target - Date.now();
    if (remaining <= 0) {
      document.getElementById('launch-title').textContent = 'Сервер открыт';
      clock.hidden = true;
      return;
    }
    if (document.hidden) return;
    if (!visible) {
      timer = setTimeout(update, Math.min(remaining + 10, 2147483647));
      return;
    }
    const seconds = Math.ceil(remaining / 1000);
    const values = [Math.floor(seconds / 86400), Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60];
    const speech = units.map(({node, label, format}, i) => {
      const value = values[i];
      const digits = String(value).padStart(2, '0');
      if (node.textContent !== digits || clock.hidden) {
        node.textContent = digits;
        label.textContent = format.formatToParts(value).find(part => part.type === 'unit').value;
      }
      return format.format(value);
    });
    clock.setAttribute('aria-label', 'До старта ' + speech.join(' '));
    clock.hidden = false;
    timer = setTimeout(update, remaining % 1000 + 10);
  }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      update();
    }).observe(launch);
  }
  document.addEventListener('visibilitychange', update);
  window.addEventListener('pageshow', update);
  update();
}

function setupNavigation() {
  const links = [...document.querySelectorAll('.nav-link')];
  const sections = links.map(link => document.querySelector(link.hash));
  let frame;
  function update() {
    frame = undefined;
    const bottom = document.documentElement.scrollHeight - window.innerHeight;
    const hashIndex = links.findIndex(link => link.hash === location.hash);
    const atBottom = bottom > 0 && window.scrollY >= bottom - 2;
    let active = 0;
    for (let i = 1; i < sections.length; i++) {
      if (sections[i].getBoundingClientRect().top <= window.innerHeight * .35) active = i;
    }
    if (atBottom) active = hashIndex > 0 && sections[hashIndex].getBoundingClientRect().top >= 0 ? hashIndex : links.length - 1;
    for (let i = 0; i < links.length; i++) {
      links[i].toggleAttribute('data-current', i === active);
      if (i === active) links[i].setAttribute('aria-current', 'location');
      else links[i].removeAttribute('aria-current');
    }
  }
  function schedule() {
    if (frame === undefined) frame = requestAnimationFrame(update);
  }
  window.addEventListener('scroll', schedule, {passive: true});
  window.addEventListener('resize', schedule);
  window.addEventListener('hashchange', schedule);
  update();
  return schedule;
}

function setupAccountLinks() {
  const copy = document.querySelector('.enlist-copy');
  const guestCopy = copy.cloneNode(true);
  let latest = 0;
  async function sync() {
    const id = ++latest;
    let user;
    try { user = preview ? readPreviewReceipt() : (await getSession()).user; }
    catch { return; }
    if (id !== latest || (!user && application.href !== cabinetPath)) return;
    const approved = user?.status === 'approved';
    application.label = user ? (approved ? 'Мой кабинет' : 'Статус заявки') : 'Подать заявку';
    application.href = user ? cabinetPath : '/join/';
    setAccountLink(document.querySelector('.login'), Boolean(user));
    for (const link of document.querySelectorAll('[data-apply]')) {
      link.querySelector('span').textContent = application.label;
      link.href = application.href;
    }
    document.querySelector('.activity-link[data-place="pvp"]').href = application.href;
    if (user) {
      copy.querySelector('h2').textContent = approved ? 'Мой кабинет' : 'Твоя заявка';
      copy.querySelector('p').textContent = approved ? 'Доступ к клановому порталу открыт.' : 'Решение офицера можно проверить в своём кабинете.';
    } else copy.replaceChildren(...guestCopy.cloneNode(true).childNodes);
    document.querySelector('.enlist .text-link').hidden = Boolean(user);
  }
  void sync();
  window.addEventListener('pageshow', event => { if (event.persisted) void sync(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void sync(); });
  if (preview) window.addEventListener('storage', event => { if (!event.key || event.key === previewReceiptKey) void sync(); });
}

if (!followOriginalRoute()) {
  window.addEventListener('hashchange', followOriginalRoute);
  setupPlaces(setupNavigation());
  setupClock();
  setupAccountLinks();
  import('./motion/atlas-motion.js').then(({ mountAtlasMotion }) => {
    const preference = document.getElementById('less-motion');
    mountAtlasMotion(document.querySelector('.atlas'), preference);
    preference.closest('label').hidden = false;
  }).catch(() => { /* The full print and its links are already present in HTML. */ });
}
