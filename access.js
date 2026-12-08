import {getSession, memberUrl, preview, requestJson} from './account.js';

const telegramNotices = {
  member: 'Этот Telegram-аккаунт пока не связан с кланом. Можно подать заявку на вступление.',
  failed: 'Не удалось войти через Telegram. Попробуйте ещё раз.',
  telegram_expired: 'Срок подтверждения истёк. Войдите через Telegram ещё раз.',
  telegram_cancelled: 'Вход через Telegram отменён.',
  telegram_service: 'Сервис Telegram временно недоступен.',
  telegram_limit: 'Слишком много попыток. Попробуйте через несколько минут.',
  unavailable: 'Вход через Telegram пока недоступен.',
  link_session: 'Войдите по логину и паролю, чтобы продолжить привязку.',
  link_conflict: 'Один из аккаунтов уже привязан.',
  link_dismissed: 'Офицер отклонил привязку Telegram.'
};

let dialog, form, notice, submit, telegram, reveal;
let sessionRequest, loginRequest, opener;

function resetForm() {
  sessionRequest?.abort();
  loginRequest?.abort();
  loginRequest = null;
  form.reset();
  form.elements.password.type = 'password';
  reveal.textContent = 'Показать';
  reveal.setAttribute('aria-pressed', 'false');
  submit.disabled = false;
  submit.querySelector('span').textContent = 'Войти';
  form.removeAttribute('aria-busy');
  notice.textContent = '';
  telegram.hidden = true;
  const previewNote = dialog.querySelector('.access-preview');
  if (previewNote) previewNote.hidden = false;
}

function createDialog() {
  const onApplication = Boolean(document.querySelector('[data-newtag-join]'));
  dialog = document.createElement('dialog');
  dialog.className = 'access-dialog';
  dialog.setAttribute('aria-labelledby', 'access-title');
  dialog.innerHTML = `
    <div class="access-layout">
      <div class="access-art" aria-hidden="true"></div>
      <div class="access-content">
        <button class="access-close" type="button" aria-label="Закрыть"><i class="icon i-close" aria-hidden="true"></i></button>
        <p class="eyebrow"><span class="knot" aria-hidden="true"></span>Newtag · 30-й сервер</p>
        <h2 id="access-title">Вход в портал</h2>
        <form method="dialog">
          <label for="access-login">Логин</label>
          <input id="access-login" name="login" required minlength="3" maxlength="32" pattern="[a-zA-Z0-9._\\-]+" title="От 3 до 32 латинских букв, цифр или знаков . _ -" autocomplete="${preview ? 'off' : 'username'}" autocapitalize="none" spellcheck="false">
          <label for="access-password">Пароль</label>
          <div class="secret-field"><input id="access-password" name="password" type="password" maxlength="128" required autocomplete="${preview ? 'off' : 'current-password'}">
            <button type="button" class="secret-toggle" aria-label="Показать пароль" aria-controls="access-password" aria-pressed="false">Показать</button>
          </div>
          <p class="access-message" role="status" aria-live="polite"></p>
          <button type="submit" class="action primary"><span>Войти</span><i class="icon i-arrow" aria-hidden="true"></i></button>
        </form>
        <a class="access-telegram" href="/auth/telegram" hidden><i class="icon i-telegram" aria-hidden="true"></i>Войти через Telegram</a>
        <div class="access-join">${onApplication
          ? '<a href="/join/">Вернуться к анкете</a>'
          : '<span>Впервые в клане?</span> <a href="/join/">Подать заявку <i class="icon i-arrow" aria-hidden="true"></i></a>'}</div>
        ${preview ? '<p class="access-preview">Локальный просмотр. Вход доступен на <a href="https://newtag.pw/" target="_blank" rel="noopener noreferrer">основном сайте ↗</a>.</p>' : ''}
      </div>
    </div>`;
  document.body.append(dialog);
  form = dialog.querySelector('form');
  notice = dialog.querySelector('.access-message');
  submit = form.querySelector('[type=submit]');
  reveal = form.querySelector('.secret-toggle');
  telegram = dialog.querySelector('.access-telegram');
  dialog.querySelector('.access-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close();
  });
  if (onApplication) {
    const resume = dialog.querySelector('.access-join a');
    resume.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      dialog.close();
    });
  }
  reveal.addEventListener('click', () => {
    const show = form.elements.password.type === 'password';
    form.elements.password.type = show ? 'text' : 'password';
    reveal.textContent = show ? 'Скрыть' : 'Показать';
    reveal.setAttribute('aria-pressed', String(show));
  });
  form.addEventListener('submit', signIn);
  dialog.addEventListener('close', () => {
    resetForm();
    const url = new URL(location.href);
    if (url.searchParams.has('login')) {
      if (history.state?.newtagLogin) history.back();
      else {
        for (const key of ['login', 'next', 'notice']) url.searchParams.delete(key);
        history.replaceState(history.state, '', url);
      }
    }
    (opener?.isConnected ? opener : document.querySelector('[data-login]'))?.focus({preventScroll: true});
    opener = null;
  });
}

function enterPortal(user) {
  location.assign(memberUrl(user, new URLSearchParams(location.search).get('next')));
}

async function signIn(event) {
  event.preventDefault();
  if (loginRequest) return;
  if (preview) {
    const previewNote = dialog.querySelector('.access-preview');
    const site = previewNote.querySelector('a').cloneNode(true);
    site.textContent = 'основной сайт Newtag ↗';
    notice.replaceChildren('Это локальный просмотр. Для входа откройте ', site, '.');
    previewNote.hidden = true;
    return;
  }
  sessionRequest?.abort();
  const request = new AbortController();
  loginRequest = request;
  notice.textContent = '';
  submit.disabled = true;
  submit.querySelector('span').textContent = 'Входим…';
  form.setAttribute('aria-busy', 'true');
  try {
    await requestJson('/api/login', {
      body: {login: form.elements.login.value, password: form.elements.password.value},
      signal: request.signal
    });
    const session = await getSession(request.signal);
    if (!session.user) throw new Error('Портал не подтвердил вход. Попробуйте ещё раз.');
    if (!request.signal.aborted) enterPortal(session.user);
  } catch (error) {
    if (!request.signal.aborted) notice.textContent = error.message;
  } finally {
    if (loginRequest === request) {
      loginRequest = null;
      submit.disabled = false;
      submit.querySelector('span').textContent = 'Войти';
      form.removeAttribute('aria-busy');
    }
  }
}

function syncDialog(event) {
  const params = new URLSearchParams(location.search);
  if (!params.has('login')) {
    if (dialog?.open) dialog.close();
    return;
  }
  if (!dialog) createDialog();
  if (dialog.open && !event?.persisted) return;
  resetForm();
  if (!dialog.open) dialog.showModal();
  form.elements.login.focus({preventScroll: true});
  const result = params.get('notice');
  if (result) notice.textContent = telegramNotices[result] || 'Вход через Telegram не завершён.';
  if (preview) return;
  const request = new AbortController();
  sessionRequest = request;
  getSession(request.signal).then(session => {
    if (request.signal.aborted) return;
    if (session.user) enterPortal(session.user);
    else telegram.hidden = !session.telegram_enabled;
  }).catch(() => { /* The password form can still retry against the portal. */ });
}

document.addEventListener('click', event => {
  const trigger = event.target.closest('a[data-login]');
  if (!trigger || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  opener = trigger;
  const url = new URL(location.href);
  if (!url.searchParams.has('login')) {
    url.searchParams.set('login', '');
    history.pushState({...history.state, newtagLogin: true}, '', url);
  }
  syncDialog();
});
window.addEventListener('popstate', syncDialog);
window.addEventListener('pageshow', syncDialog);
window.addEventListener('pagehide', () => { if (dialog) resetForm(); });
syncDialog();
