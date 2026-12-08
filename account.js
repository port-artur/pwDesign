// Public pages and the member client use the same session and route contract.
export const preview = location.origin !== 'https://newtag.pw' ||
  Boolean(document.querySelector('meta[name="atlas-preview"]'));
export const cabinetPath = '/cabinet/';
export const previewReceiptKey = 'newtag.preview.application.v1';

const sections = ['news', 'valor', 'calendar', 'screen', 'roster', 'applications', 'roles', 'analytics'];
export const publicRoom = view => /^watch\/[\w-]{32}$/.test(view);
export const portalView = view => sections.includes(view) || publicRoom(view);

export function memberUrl(user, view = '') {
  if (view === 'profile') return '/portal/?profile';
  return user.status === 'approved' && portalView(view) ? '/portal/#' + view : cabinetPath;
}

export function setAccountLink(link, signedIn) {
  if (!link.dataset.guestHref) link.dataset.guestHref = link.getAttribute('href');
  link.href = signedIn ? cabinetPath : link.dataset.guestHref;
  link.querySelector('span').textContent = signedIn ? 'Мой кабинет' : 'Войти';
  const opensDialog = !signedIn && document.body.classList.contains('night');
  link.toggleAttribute('data-login', opensDialog);
  if (opensDialog) link.setAttribute('aria-haspopup', 'dialog');
  else link.removeAttribute('aria-haspopup');
}

// Only the local preview keeps a receipt. Live decisions always come from the session.
export function savePreviewReceipt({nickname, profession}) {
  if (!preview) return false;
  const receipt = {nickname, profession, created_at: Math.floor(Date.now() / 1000)};
  try {
    localStorage.setItem(previewReceiptKey, JSON.stringify(receipt));
    return true;
  } catch { return false; }
}

export function readPreviewReceipt() {
  if (!preview) return null;
  try {
    const receipt = JSON.parse(localStorage.getItem(previewReceiptKey));
    if (!receipt || !Number.isFinite(receipt.created_at) || typeof receipt.nickname !== 'string' ||
        typeof receipt.profession !== 'string') return null;
    return {nickname: receipt.nickname, profession: receipt.profession, created_at: receipt.created_at, status: 'pending'};
  } catch { return null; }
}

export async function requestJson(path, {body, signal} = {}) {
  const options = {credentials: 'same-origin', cache: 'no-store', signal};
  if (body !== undefined) {
    options.method = 'POST';
    options.headers = {'Content-Type': 'application/json'};
    options.body = JSON.stringify(body);
  }
  let response;
  try {
    response = await fetch(path, options);
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('Не удалось связаться с порталом. Попробуйте ещё раз.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data || typeof data !== 'object' || Array.isArray(data) ||
      data.ok === false || data.success === false || data.accepted === false || data.error) {
    const error = new Error(typeof data?.detail === 'string' ? data.detail : 'Портал временно недоступен. Попробуйте ещё раз.');
    error.status = response.status;
    throw error;
  }
  return data;
}

export const getSession = signal => requestJson('/api/session', {signal});
