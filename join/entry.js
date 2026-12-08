import './join.js';
import {cabinetPath, getSession, preview, readPreviewReceipt, requestJson, savePreviewReceipt, setAccountLink} from '../account.js';

const schemaPath = preview ? '/reference/evidence/registration-form.json' : '/api/registration-form';

async function readSchema(signal) {
  const schema = await requestJson(schemaPath, {signal});
  if (!Array.isArray(schema.fields) || !Array.isArray(schema.professions) ||
      schema.fields.some(field => !field || typeof field.key !== 'string')) {
    throw new Error('Портал не вернул вопросы анкеты. Попробуйте ещё раз.');
  }
  if (preview) {
    for (const profession of schema.professions) {
      if (profession.name) profession.image = '/reference/assets/professions/' + encodeURIComponent(profession.name) + '.png';
    }
  }
  return schema;
}

function trackNickname(container) {
  const input = container.querySelector('input[name=nickname]');
  if (!input) return () => {};
  const hint = document.createElement('p');
  hint.hidden = true;
  hint.setAttribute('role', 'status');
  hint.className = 'join-flow__telegram-hint';
  const link = document.createElement('a');
  link.href = '/auth/telegram';
  link.className = 'join-link';
  link.textContent = 'Войти через Telegram';
  hint.append('Этот ник уже есть в кланнере. ', link);
  input.after(hint);
  let timer, pending;
  function cancel() {
    clearTimeout(timer);
    pending?.abort();
  }
  function check() {
    cancel();
    hint.hidden = true;
    const nickname = input.value.trim();
    if (!nickname) return;
    const request = new AbortController();
    pending = request;
    timer = setTimeout(async () => {
      const match = await requestJson('/api/registration-nickname', {body: {nickname}, signal: request.signal}).catch(() => null);
      if (!request.signal.aborted) hint.hidden = !match?.telegram_login;
    }, 550);
  }
  input.addEventListener('input', check);
  check();
  return () => { cancel(); input.removeEventListener('input', check); };
}

function mountWizard(container, schema, telegram, draft = {}) {
  let wizard, stopHint;
  const accountLink = document.querySelector('.masthead .login');
  async function submit(payload, {signal}) {
    try {
      await requestJson('/api/register', {body: payload, signal});
      if (!signal.aborted) setAccountLink(accountLink, true);
      return {accepted: true};
    } catch (error) {
      // If an officer edits the questions while a candidate is filling them
      // out, keep the matching answers and let them review the current form.
      if (error.status === 422 && !signal.aborted) {
        const updated = await readSchema(signal).catch(() => null);
        if (updated && !signal.aborted && JSON.stringify(updated) !== JSON.stringify(schema)) {
          stopHint?.();
          wizard.destroy();
          mountWizard(container, updated, telegram, {
            initialAnswers: payload.answers, initialLogin: payload.login,
            notice: 'Офицер обновил вопросы. Проверьте сохранённые ответы и введите пароль ещё раз.'
          });
          container.querySelector('.join-flow__title')?.focus();
        }
      }
      throw error;
    }
  }
  wizard = window.NewtagJoin.mount(container, {
    schema, mode: preview ? 'demo' : 'integration', headingLevel: 2,
    onPreviewComplete(receipt) {
      const saved = savePreviewReceipt(receipt);
      if (saved) setAccountLink(accountLink, true);
      return saved;
    },
    onSubmit: preview ? undefined : submit, ...draft
  });
  if (telegram && !preview) stopHint = trackNickname(container);
}

async function start(container) {
  container.setAttribute('aria-busy', 'true');
  const loading = document.createElement('p');
  loading.className = 'join-flow__step';
  loading.setAttribute('role', 'status');
  loading.textContent = 'Загружаем вопросы…';
  container.replaceChildren(loading);
  try {
    const session = preview ? {user: readPreviewReceipt()} : await getSession().catch(() => null);
    if (session?.user) {
      location.replace(cabinetPath);
      return;
    }
    mountWizard(container, await readSchema(), session?.telegram_enabled);
  } catch (error) {
    const section = document.createElement('section');
    section.dataset.joinFallback = '';
    section.className = 'join-flow';
    const title = document.createElement('h2');
    title.className = 'join-flow__title';
    title.textContent = 'Не удалось открыть анкету';
    const message = document.createElement('p');
    message.setAttribute('role', 'alert');
    message.textContent = error.message;
    const actions = document.createElement('div');
    actions.className = 'join-flow__actions';
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'action primary';
    retry.textContent = 'Попробовать снова';
    retry.addEventListener('click', () => { retry.disabled = true; void start(container); }, {once: true});
    const bot = document.createElement('a');
    bot.className = 'join-link';
    bot.href = 'https://t.me/Newtagclanbot?start=registration';
    bot.textContent = 'Заявка через Telegram';
    actions.append(retry, bot);
    section.append(title, message, actions);
    container.replaceChildren(section);
  } finally {
    container.removeAttribute('aria-busy');
  }
}

for (const container of document.querySelectorAll('[data-newtag-join]')) void start(container);
