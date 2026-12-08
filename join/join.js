(() => {
  'use strict';

  const accountFields = [
    {key: 'login', label: 'Логин', type: 'text', required: true, min_length: 3, max_length: 32, hint: 'От 3 до 32 символов. Латинские буквы, цифры, точка, дефис или подчёркивание.'},
    {key: 'password', label: 'Пароль', type: 'password', required: true, min_length: 10, max_length: 128, hint: 'От 10 до 128 символов.'},
    {key: 'password_confirmation', label: 'Повторите пароль', type: 'password', required: true, max_length: 128}
  ];
  const mounted = new WeakSet();
  let instance = 0;
  const wording = new Map([
    ['Ваш прошлый опыт:', 'Предыдущие кланы и серверы'], ['Ник - клан - сервер', 'Игровой ник, клан и сервер'],
    ['Ваш опыт GvG', 'Опыт в GvG'], ['В какой пати были? Что делали?', 'В какой группе играли и какую роль выполняли?'],
    ['Планы на 30 сервер', 'Планы на 30-й сервер'], ['Что планируете получить от игры', 'Чем хотите заниматься в клане?'],
    ['Есть ли опыт быть ПЛом на гвг?', 'Были ли вы лидером группы в GvG?']
  ]);

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function icon(name) {
    const node = element('i', 'icon i-' + name);
    node.setAttribute('aria-hidden', 'true');
    return node;
  }

  // Match the portal's skip rules in schema order, including numeric answers.
  function visibleQuestions(questions, answers) {
    let remaining = 0;
    return questions.filter(field => {
      if (remaining > 0) { remaining--; return false; }
      const value = (answers[field.key] || '').trim().toLowerCase();
      if (value) {
        const matches = option => {
          const key = String(option ?? '').trim().toLowerCase();
          return key === value || (Number.isFinite(Number(value)) && key === String(Number(value)));
        };
        const rule = Object.entries(field.skip_if || {}).find(([key]) => matches(key));
        const count = rule ? rule[1] : matches(field.skip_if_value) ? field.skip_count : 0;
        remaining = Math.max(0, Math.trunc(Number(count)) || 0);
      }
      return true;
    });
  }

  function professionPicker(wrapper, control, label, options, name) {
    wrapper.classList.add('profession-native');
    const mark = icon('compass');
    const portrait = element('img');
    portrait.alt = '';
    portrait.hidden = true;
    wrapper.prepend(mark, portrait);
    const grid = element('div', 'profession-grid');
    grid.setAttribute('role', 'radiogroup');
    grid.setAttribute('aria-labelledby', label.id);
    grid.setAttribute('aria-required', String(control.required));
    const choices = options.map(option => {
      const tile = element('label', 'profession-choice');
      const radio = element('input');
      radio.type = 'radio';
      radio.name = name;
      radio.value = option.name;
      tile.append(radio);
      if (option.image) {
        const image = element('img');
        image.alt = '';
        image.loading = 'lazy';
        image.src = option.image;
        image.addEventListener('error', () => { image.hidden = true; });
        tile.append(image);
      }
      tile.append(document.createTextNode(option.name));
      grid.append(tile);
      radio.addEventListener('change', () => {
        control.value = radio.value;
        control.dispatchEvent(new Event('input', {bubbles: true}));
      });
      return radio;
    });
    function sync() {
      const selected = options.find(option => option.name === control.value);
      choices.forEach(radio => { radio.checked = radio.value === control.value; });
      if (selected?.image) portrait.src = selected.image;
      portrait.hidden = !selected?.image;
      mark.hidden = !!selected?.image;
    }
    portrait.addEventListener('error', () => { portrait.hidden = true; mark.hidden = false; });
    control.addEventListener('input', sync);
    wrapper.after(grid);
    return {grid, sync, focus: () => (choices.find(choice => choice.checked) || choices[0])?.focus()};
  }

  function buildField(field, id, professions, account, demo) {
    const box = element('div', 'join-flow__field');
    const originalLabel = (field.label || field.key).trim();
    const label = element('label', '', (wording.get(originalLabel) || originalLabel.replace(/:$/, '')) + (field.required ? '' : ' (необязательно)'));
    label.id = id + '-label';
    label.htmlFor = id;
    const hint = field.description || field.desc || field.descr || field.description_text || field.hint || field.help || field.help_text;
    const options = field.type === 'profession' ? professions : (field.options || []).map(value => ({name: String(value)}));
    const isSelect = field.type === 'profession' || (field.type === 'select' && options.length);
    const multiline = !account && field.key !== 'nickname' && ['text', 'textarea'].includes(field.type);
    const control = element(isSelect ? 'select' : multiline ? 'textarea' : 'input');
    control.id = id;
    control.name = field.key;
    control.required = !!field.required;
    box.append(label);
    let picker;
    if (isSelect) {
      const wrapper = element('div', 'join-flow__native');
      control.add(new Option(field.placeholder?.trim() || (field.type === 'profession' ? 'Выберите профессию' : 'Выберите из списка'), ''));
      for (const option of options) control.add(new Option(option.name, option.name));
      wrapper.append(control, icon('chevron'));
      box.append(wrapper);
      if (field.type === 'profession' && options.length) picker = professionPicker(wrapper, control, label, options, id + '-choice');
    } else {
      if (multiline) control.rows = 2;
      else control.type = ['number', 'password'].includes(field.type) ? field.type : 'text';
      const max = field.max_length || (field.key === 'nickname' ? 100 : null);
      if (max && control.type !== 'number') control.maxLength = max;
      if (field.min_length) control.minLength = field.min_length;
      if (field.type === 'number') {
        control.step = 'any';
        if (field.min != null) control.min = field.min;
        if (field.max != null) control.max = field.max;
      }
      const placeholder = field.placeholder?.trim();
      control.placeholder = placeholder === 'Есть ли опыт быть ПЛом на гвг?' ? 'Если да, расскажите коротко о своём опыте.' :
        wording.get(placeholder) || placeholder || (field.key === 'nickname' ? 'Имя персонажа в игре' : field.type === 'date_range' ? '01.02 или 01.02–02.02' : '');
      control.autocomplete = account && !demo ? (field.type === 'password' ? 'new-password' : 'username') : 'off';
      if (account || field.key === 'nickname') { control.spellcheck = false; control.autocapitalize = 'none'; }
      if (account && field.key === 'login') control.pattern = '[a-zA-Z0-9._\\-]+';
      if (account && field.type === 'password') {
        const wrapper = element('div', 'secret-field');
        const toggle = element('button', 'secret-toggle', 'Показать');
        toggle.type = 'button';
        toggle.setAttribute('aria-label', 'Показать пароль');
        toggle.setAttribute('aria-controls', id);
        toggle.setAttribute('aria-pressed', 'false');
        toggle.addEventListener('click', () => {
          const show = control.type === 'password';
          control.type = show ? 'text' : 'password';
          toggle.textContent = show ? 'Скрыть' : 'Показать';
          toggle.setAttribute('aria-pressed', String(show));
        });
        wrapper.append(control, toggle);
        box.append(wrapper);
      } else box.append(control);
    }
    if (hint) {
      const help = element('p', 'join-flow__hint', hint);
      help.id = id + '-hint';
      control.setAttribute('aria-describedby', help.id);
      box.append(help);
    }
    const error = element('p', 'join-flow__field-error');
    error.id = id + '-error';
    error.hidden = true;
    box.append(error);
    return {field, box, label, control, error, hintId: hint ? id + '-hint' : '', picker};
  }

  function setError(entry, message) {
    entry.error.textContent = message;
    entry.error.hidden = !message;
    for (const node of [entry.control, entry.picker?.grid].filter(Boolean)) {
      if (message) node.setAttribute('aria-invalid', 'true');
      else node.removeAttribute('aria-invalid');
      const descriptions = [entry.hintId, message && entry.error.id].filter(Boolean).join(' ');
      if (descriptions) node.setAttribute('aria-describedby', descriptions);
      else node.removeAttribute('aria-describedby');
    }
  }

  async function loadDefaultSchema() {
    const response = await fetch('/reference/evidence/registration-form.json');
    if (!response.ok) throw new Error('Не удалось загрузить вопросы анкеты.');
    return response.json();
  }

  function mount(container, options = {}) {
    const {schema, mode = 'demo', onSubmit, onPreviewComplete, headingLevel = 2, initialAnswers = {}, initialLogin = '', notice = ''} = options;
    if (!(container instanceof HTMLElement) || mounted.has(container)) throw new TypeError('Expected an unmounted form container');
    if (!schema) {
      // Standalone demos can mount without supplying a schema, as before.
      let child, cancelled = false;
      mounted.add(container);
      loadDefaultSchema().then(data => {
        if (cancelled) return;
        mounted.delete(container);
        child = mount(container, {...options, schema: data});
      }).catch(() => {
        if (!cancelled) { mounted.delete(container); container.textContent = 'Не удалось загрузить вопросы анкеты.'; }
      });
      return {reset: () => child?.reset(), destroy() {
        if (cancelled) return;
        cancelled = true;
        if (child) child.destroy();
        else mounted.delete(container);
      }};
    }
    const demo = mode === 'demo';
    if ((!demo && (mode !== 'integration' || typeof onSubmit !== 'function')) || (demo && onSubmit)) throw new TypeError('Invalid form mode');
    if (!Number.isInteger(headingLevel) || headingLevel < 1 || headingLevel > 6) throw new RangeError('Invalid heading level');
    const prefix = 'newtag-join-' + (++instance);
    const questions = schema.fields;
    const professions = (schema.professions || []).map(option => typeof option === 'string' ? {name: option} : option);
    const character = questions.filter(field => field.key === 'nickname' || field.type === 'profession');
    const groups = [
      {id: 'character', label: 'Персонаж', title: 'Ваш персонаж', fields: character},
      {id: 'experience', label: 'Опыт', title: 'Игровой опыт', fields: questions.filter(field => !character.includes(field))},
      {id: 'account', label: 'Аккаунт', title: 'Данные для входа', fields: accountFields},
      {id: 'review', label: 'Проверка', title: 'Проверьте заявку', fields: []}
    ];
    const root = element('section', 'join-flow');
    root.lang = 'ru';
    root.setAttribute('aria-labelledby', prefix + '-title');
    root.innerHTML = `
      <div class="join-flow__meta"><p class="join-flow__step"></p></div>
      <ol class="join-flow__progress" aria-label="Шаги анкеты"></ol>
      <h${headingLevel} id="${prefix}-title" class="join-flow__title" tabindex="-1"></h${headingLevel}>
      <form method="dialog" novalidate>
        <div class="join-panels"></div>
        <span class="join-validation" role="alert"></span>
        <p class="join-flow__alert" role="alert"></p>
        <div class="join-flow__actions">
          <button type="button" class="join-back"><i class="icon i-arrow" aria-hidden="true"></i>Назад</button>
          <button type="submit" class="action primary"><span></span><i class="icon i-arrow" aria-hidden="true"></i></button>
        </div>
      </form>
      <div class="join-result" hidden role="status"></div>
      <div class="join-flow__foot">
        <a class="join-link" href="https://t.me/Newtagclanbot?start=registration" target="_blank" rel="noopener noreferrer"><i class="icon i-telegram" aria-hidden="true"></i>Заявка через Telegram <i class="icon i-external" aria-hidden="true"></i></a>
        ${demo ? '<p>Предпросмотр · используйте тестовые данные</p>' : ''}
      </div>`;
    const form = root.querySelector('form');
    form.autocomplete = demo ? 'off' : 'on';
    const panels = root.querySelector('.join-panels');
    const title = root.querySelector('.join-flow__title');
    const progress = root.querySelector('ol');
    const stepText = root.querySelector('.join-flow__step');
    const back = root.querySelector('.join-back');
    const submit = form.querySelector('[type=submit]');
    const alert = root.querySelector('.join-flow__alert');
    const validation = root.querySelector('.join-validation');
    const result = root.querySelector('.join-result');
    const entries = new Map();
    const account = new Map();
    let current, pending = null, editing = false, done = false, destroyed = false;
    for (const group of groups) {
      group.panel = element('div', 'join-flow__fields');
      group.panel.dataset.joinPanel = group.id;
      panels.append(group.panel);
      group.item = element('li');
      const button = element('button', '', group.label);
      button.type = 'button';
      group.item.append(button);
      group.button = button;
      progress.append(group.item);
      button.addEventListener('click', () => { if (!pending) { editing = false; show(group); } });
      group.entries = group.fields.map((field, i) => {
        const isAccount = group.id === 'account';
        const entry = buildField(field, prefix + '-' + group.id + '-' + i, professions, isAccount, demo);
        entry.control.value = isAccount ? (field.key === 'login' ? initialLogin : '') : (initialAnswers[field.key] ?? '');
        entry.picker?.sync();
        (isAccount ? account : entries).set(field.key, entry);
        group.panel.append(entry.box);
        return entry;
      });
    }
    const review = groups.at(-1);
    const answers = () => Object.fromEntries([...entries].map(([key, entry]) => [key, entry.control.value]));

    function refreshQuestions() {
      const visible = new Set(visibleQuestions(questions, answers()).map(field => field.key));
      for (const [key, entry] of entries) entry.box.hidden = !visible.has(key);
      return groups.filter(group => group === review || group.entries.some(entry => !entry.box.hidden));
    }

    function errorFor(entry) {
      const {field, control} = entry;
      const value = control.value;
      if (control.validity.badInput) return 'Введите число.';
      if (field.required && !(field.type === 'password' ? value : value.trim())) return 'Заполните это поле.';
      if (!value) return '';
      if (field.min_length && value.length < field.min_length) return field.hint || 'Минимальное число символов — ' + field.min_length + '.';
      if (control.maxLength > 0 && value.length > control.maxLength) return 'Максимум ' + control.maxLength + ' символов.';
      if (control.validity.patternMismatch) return field.hint;
      if (control.validity.rangeUnderflow) return 'Минимальное значение — ' + field.min + '.';
      if (control.validity.rangeOverflow) return 'Максимальное значение — ' + field.max + '.';
      if (field === accountFields[2] && value !== account.get('password').control.value) return 'Пароли не совпадают.';
      return '';
    }

    function validate(group) {
      let first;
      for (const entry of group.entries.filter(item => !item.box.hidden)) {
        const message = errorFor(entry);
        setError(entry, message);
        if (!first && message) first = entry;
      }
      if (!first) return true;
      if (current !== group) show(group, false);
      if (first.picker && !first.control.getClientRects().length) first.picker.focus();
      else first.control.focus();
      validation.textContent = first.label.textContent + '. ' + first.error.textContent;
      return false;
    }

    function renderReview(steps) {
      review.panel.replaceChildren();
      for (const group of steps.filter(step => step !== review)) {
        const section = element('section', 'join-summary-group');
        const head = element('div', 'join-summary-head');
        const edit = element('button', 'join-edit', 'Изменить');
        edit.type = 'button';
        edit.setAttribute('aria-label', 'Изменить раздел «' + group.label + '»');
        edit.addEventListener('click', () => { if (!pending) { editing = true; show(group); } });
        head.append(element('h3', '', group.label), edit);
        const list = element('dl');
        for (const entry of group.entries) {
          if (entry.box.hidden || entry.field.type === 'password') continue;
          const row = element('div');
          row.append(element('dt', '', entry.label.textContent), element('dd', '', entry.control.value || 'Не указано'));
          list.append(row);
        }
        section.append(head, list);
        review.panel.append(section);
      }
    }

    function updateProgress(steps) {
      const index = steps.indexOf(current);
      stepText.textContent = 'Шаг ' + (index + 1) + ' из ' + steps.length;
      for (const step of groups) {
        const position = steps.indexOf(step);
        step.item.hidden = position < 0;
        step.item.toggleAttribute('data-complete', position >= 0 && position < index);
        if (step === current) step.item.setAttribute('aria-current', 'step');
        else step.item.removeAttribute('aria-current');
        step.button.disabled = position < 0 || position >= index;
      }
      back.hidden = index === 0;
      submit.querySelector('span').textContent = current === review ? (demo ? 'Завершить просмотр' : 'Отправить заявку') :
        (editing || steps[index + 1] === review ? 'Проверить заявку' : 'Далее');
    }

    function show(group, focus = true) {
      const steps = refreshQuestions();
      current = steps.includes(group) ? group : steps[0];
      updateProgress(steps);
      title.textContent = current.title;
      for (const step of groups) step.panel.hidden = step !== current;
      alert.textContent = '';
      validation.textContent = '';
      if (current === review) renderReview(steps);
      if (focus) title.focus();
    }

    function finish() {
      const profession = character.find(field => field.type === 'profession');
      const saved = demo && onPreviewComplete?.({
        nickname: entries.get('nickname')?.control.value.trim() || '',
        profession: entries.get(profession?.key)?.control.value || ''
      });
      done = true;
      form.reset();
      for (const entry of [...entries.values(), ...account.values()]) entry.control.value = '';
      review.panel.replaceChildren();
      form.hidden = progress.hidden = true;
      root.querySelector('.join-flow__foot').hidden = true;
      stepText.textContent = demo ? 'Предпросмотр завершён' : 'Вступление в клан';
      title.textContent = demo ? 'Анкета заполнена' : 'Заявка отправлена';
      const mark = element('span', 'join-done-mark');
      mark.append(icon('compass'));
      const copy = element('p', '', demo
        ? (saved ? 'Тестовая заявка сохранена в этом браузере. В кабинете можно посмотреть её статус.' : 'Вы прошли все шаги. Можно посмотреть, как в кабинете выглядит решение по заявке.')
        : 'Решение офицера появится в вашем кабинете. Чтобы вернуться к заявке позже, войдите с логином и паролем из анкеты.');
      const actions = element('div', 'join-flow__actions');
      const link = element('a', 'action primary', demo && !saved ? 'Посмотреть пример кабинета' : 'Открыть мой кабинет');
      link.href = demo && !saved ? '/cabinet/?example=pending' : '/cabinet/';
      link.prepend(icon('user'));
      const home = element('a', 'join-link', 'На главную');
      home.href = '/';
      actions.append(link, home);
      result.replaceChildren(mark, copy, actions);
      result.hidden = false;
      title.focus();
    }

    back.addEventListener('click', () => {
      if (pending) return;
      const steps = refreshQuestions();
      editing = false;
      show(steps[steps.indexOf(current) - 1]);
    });
    form.addEventListener('input', event => {
      alert.textContent = '';
      validation.textContent = '';
      const entry = [...entries.values(), ...account.values()].find(item => item.control === event.target);
      if (entry?.control.hasAttribute('aria-invalid')) setError(entry, errorFor(entry));
      const confirmation = account.get('password_confirmation');
      if (entry === account.get('password') && confirmation.control.hasAttribute('aria-invalid')) setError(confirmation, errorFor(confirmation));
      if (entry?.field.skip_if || entry?.field.skip_count) updateProgress(refreshQuestions());
    });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (pending || done || !validate(current)) return;
      const steps = refreshQuestions();
      if (current !== review && !editing) { show(steps[steps.indexOf(current) + 1]); return; }
      if (!steps.filter(step => step !== review).every(validate)) return;
      if (editing) { editing = false; show(review); return; }
      if (demo) { finish(); return; }
      const request = new AbortController();
      pending = request;
      form.setAttribute('aria-busy', 'true');
      submit.disabled = back.disabled = true;
      submit.querySelector('span').textContent = 'Отправляем…';
      try {
        const values = answers();
        const payload = Object.fromEntries([...account].map(([key, entry]) => [key, entry.control.value]));
        payload.answers = Object.fromEntries(visibleQuestions(questions, values).map(field => [field.key, values[field.key]]));
        const response = await onSubmit(payload, {signal: request.signal});
        if (request.signal.aborted) return;
        if (response?.accepted !== true) throw new Error('Портал не подтвердил отправку. Попробуйте ещё раз.');
        finish();
      } catch (error) {
        if (!request.signal.aborted) alert.textContent = error.message || 'Не удалось отправить заявку. Попробуйте ещё раз.';
      } finally {
        if (pending === request) {
          pending = null;
          form.removeAttribute('aria-busy');
          submit.disabled = back.disabled = false;
          submit.querySelector('span').textContent = 'Отправить заявку';
        }
      }
    });

    container.replaceChildren(root);
    mounted.add(container);
    show(groups[0], false);
    alert.textContent = notice;
    return {
      reset() {
        if (destroyed) return;
        pending?.abort();
        pending = null;
        editing = done = false;
        form.reset();
        form.removeAttribute('aria-busy');
        for (const entry of [...entries.values(), ...account.values()]) {
          entry.control.value = '';
          entry.picker?.sync();
          setError(entry, '');
        }
        for (const toggle of form.querySelectorAll('.secret-toggle')) {
          toggle.previousElementSibling.type = 'password';
          toggle.textContent = 'Показать';
          toggle.setAttribute('aria-pressed', 'false');
        }
        submit.disabled = back.disabled = false;
        result.replaceChildren();
        result.hidden = true;
        root.querySelector('.join-flow__foot').hidden = false;
        form.hidden = progress.hidden = false;
        show(groups[0]);
      },
      destroy() {
        if (destroyed) return;
        destroyed = true;
        pending?.abort();
        pending = null;
        form.reset();
        root.remove();
        mounted.delete(container);
      }
    };
  }

  window.NewtagJoin = Object.freeze({mount});
  const demo = document.querySelector('[data-newtag-join-demo]');
  if (demo) mount(demo, {headingLevel: 1});
})();
