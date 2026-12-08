import {getSession, preview, previewReceiptKey, readPreviewReceipt, requestJson} from '../account.js';

const byId = id => document.getElementById(id);
const decisions = {
  pending: ['На рассмотрении', 'Офицер проверит вашу анкету. Решение появится здесь автоматически.'],
  approved: ['Заявка одобрена', 'Вам открыт клановый портал. Там уже доступны новости, календарь и доблесть клана.'],
  rejected: ['Доступ отклонён', 'Доступ к клановому порталу закрыт. Если хотите уточнить решение, свяжитесь с офицером.']
};
const exampleValue = new URLSearchParams(location.search).get('example');
const example = preview && Object.hasOwn(decisions, exampleValue) ? exampleValue : null;
const dateFormat = new Intl.DateTimeFormat('ru-RU', {dateStyle: 'long', timeZone: 'Europe/Moscow'});
const timeFormat = new Intl.DateTimeFormat('ru-RU', {hour: '2-digit', minute: '2-digit'});
const decision = document.querySelector('.decision');
const refreshButton = byId('refresh');
const exitButton = byId('sign-out');
const application = byId('application');
const message = byId('message');
let request, timer, signingOut = false;

function feedback(text, error = false) {
  const node = byId('feedback');
  node.toggleAttribute('data-error', error);
  node.textContent = text;
}

function detail(id, value) {
  const node = byId(id);
  node.textContent = value ?? '';
  node.parentElement.hidden = !node.textContent;
}

function showPreviewTools(hasReceipt) {
  if (!preview) return;
  byId('banner-context').textContent = example ? 'Пример кабинета' : hasReceipt ? 'Тестовая заявка' : '30-й сервер';
  byId('preview-tools').hidden = false;
  byId('preview-note').textContent = example ? 'Примеры решений по вымышленной заявке.' :
    hasReceipt ? 'Тестовая заявка сохранена в этом браузере.' : 'Локальный предпросмотр кабинета.';
  byId('examples-link').hidden = Boolean(example);
  byId('examples').hidden = !example;
  byId('reset-preview').hidden = !hasReceipt || Boolean(example);
  if (example) byId('examples').querySelector('[href="?example=' + example + '"]').setAttribute('aria-current', 'page');
}

function showApplication(user) {
  const known = Object.hasOwn(decisions, user.status);
  const state = known ? user.status : 'unknown';
  const [title, copy] = known ? decisions[state] : ['Статус пока недоступен', 'Портал пока не вернул решение по заявке. Проверьте статус ещё раз.'];
  decision.dataset.state = state;
  if (byId('decision-title').textContent !== title) byId('decision-title').textContent = title;
  byId('decision-copy').textContent = preview && !example ? 'На основном сайте здесь появится решение офицера по вашей заявке.' : copy;
  byId('portal-link').hidden = preview || state !== 'approved';
  byId('contact-link').hidden = state !== 'rejected';
  refreshButton.hidden = Boolean(example);
  refreshButton.classList.toggle('primary', byId('portal-link').hidden && byId('contact-link').hidden);
  byId('checked-at').hidden = preview;
  if (!preview) byId('checked-at').textContent = 'Проверено в ' + timeFormat.format(Date.now());

  detail('nickname', user.nickname);
  detail('profession', user.profession);
  const submitted = new Date(Number(user.created_at) * 1000);
  detail('submitted', user.provider !== 'telegram' && submitted.getTime() > 0 ? dateFormat.format(submitted) : '');
  detail('clan-request', user.clan_request_id ? '№ ' + user.clan_request_id : '');
  byId('profile-link').hidden = preview;
  byId('header-home').hidden = !preview;
  exitButton.hidden = preview;
  message.hidden = byId('cabinet-loading').hidden = true;
  application.hidden = false;
  showPreviewTools(!example);
}

function clearApplication() {
  application.hidden = exitButton.hidden = byId('portal-link').hidden = byId('profile-link').hidden = true;
  byId('header-home').hidden = false;
  for (const id of ['nickname','profession','submitted','clan-request']) detail(id, '');
  byId('decision-title').textContent = byId('decision-copy').textContent = byId('checked-at').textContent = '';
  delete decision.dataset.state;
}

function showMessage(kind) {
  const restoreFocus = application.contains(document.activeElement) || document.activeElement === exitButton;
  clearApplication();
  const error = kind === 'error';
  byId('message-title').textContent = error ? 'Не удалось загрузить кабинет' : preview ? 'Заявки пока нет' : 'Войдите в кабинет';
  byId('message-copy').textContent = error ? 'Проверьте соединение и попробуйте ещё раз.' :
    preview ? 'Заполните тестовую анкету, чтобы увидеть своего персонажа и статус заявки.' : 'Используйте аккаунт, с которого подали заявку. В кабинете будет видно решение офицера.';
  byId('sign-in').hidden = error || preview;
  byId('apply').hidden = error;
  byId('apply').classList.toggle('primary', preview);
  byId('retry').hidden = !error;
  byId('cabinet-loading').hidden = true;
  message.hidden = false;
  showPreviewTools(false);
  if (restoreFocus) byId(error ? 'retry' : preview ? 'apply' : 'sign-in').focus({preventScroll: true});
}

function stopRefresh() {
  clearTimeout(timer);
  request?.abort();
  request = null;
}

function scheduleRefresh() {
  clearTimeout(timer);
  if (!preview && !application.hidden && !document.hidden && !signingOut)
    timer = setTimeout(() => refresh(), 30000);
}

async function refresh(manual = false) {
  if (request || signingOut) return;
  clearTimeout(timer);
  const active = new AbortController();
  request = active;
  refreshButton.disabled = byId('retry').disabled = true;
  if (manual) feedback('Проверяем статус…');
  try {
    let user;
    if (example) user = {nickname: 'Лунная Ива', profession: 'Жрец', created_at: Date.UTC(2026, 11, 7) / 1000, status: example};
    else if (preview) user = readPreviewReceipt();
    else {
      const session = await getSession(active.signal);
      if (!Object.hasOwn(session, 'user')) throw new Error('Портал не вернул данные аккаунта.');
      user = session.user;
    }
    if (active.signal.aborted) return;
    if (user) showApplication(user);
    else showMessage('guest');
    feedback(manual && user ? 'Статус проверен.' : '');
  } catch (error) {
    if (active.signal.aborted) return;
    if ([401, 403].includes(error.status)) {
      showMessage('guest');
      feedback('Сеанс завершён. Войдите снова.');
    } else if (application.hidden) {
      showMessage('error');
      feedback('');
    } else feedback('Не удалось обновить статус. На экране последнее полученное решение.', true);
  } finally {
    if (request === active) {
      request = null;
      refreshButton.disabled = byId('retry').disabled = false;
      scheduleRefresh();
    }
  }
}

refreshButton.addEventListener('click', () => refresh(true));
byId('retry').addEventListener('click', () => refresh(true));
byId('reset-preview').addEventListener('click', () => {
  if (!preview || example) return;
  try { localStorage.removeItem(previewReceiptKey); }
  catch { feedback('Не удалось удалить тестовую заявку из этого браузера.', true); return; }
  void refresh();
  byId('apply').focus();
});
exitButton.addEventListener('click', async () => {
  if (preview || signingOut) return;
  signingOut = exitButton.disabled = true;
  stopRefresh();
  try {
    await requestJson('/api/logout', {body: {}});
  } catch (error) {
    if (error.status !== 401) {
      signingOut = exitButton.disabled = refreshButton.disabled = false;
      feedback(error.message, true);
      scheduleRefresh();
      return;
    }
  }
  clearApplication();
  location.replace('/');
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopRefresh();
  else void refresh();
});
window.addEventListener('pagehide', () => {
  stopRefresh();
  if (!preview) {
    clearApplication();
    message.hidden = true;
    byId('cabinet-loading').hidden = false;
    feedback('');
  }
});
window.addEventListener('pageshow', event => { if (event.persisted) void refresh(); });
if (preview) window.addEventListener('storage', event => {
  if (!event.key || event.key === previewReceiptKey) void refresh();
});
byId('cabinet-loading').hidden = false;
void refresh();
