const preferenceKey = 'newtag:reduce-motion';
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function mountAtlasMotion(stage, preference) {
  const listeners = new AbortController();
  const {signal} = listeners;
  const passive = {passive: true, signal};
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const desktop = window.matchMedia('(hover: hover) and (pointer: fine) and (min-width: 821px)');
  const connection = navigator.connection;
  const pass = stage.dataset.scene === 'pass';
  const viewport = pass ? stage.querySelector('.pass-stage') : stage;
  const standard = pass ? stage.querySelector('.night-standard') : null;
  const print = standard?.querySelector('img.standard-print');
  const landscape = pass ? viewport.querySelector('.pass-print') : null;
  const host = pass ? viewport.querySelector('.pass-field') : stage.querySelector('.aura-host');
  const handheld = pass && (navigator.userAgentData?.mobile ||
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent));

  let storage;
  let siteReduced = Boolean(preference?.checked);
  try {
    storage = window.localStorage;
    const saved = storage.getItem(preferenceKey);
    if (saved !== null) siteReduced = saved === '1';
  } catch {
    // The checkbox still works for the current page if storage is blocked.
  }
  if (preference) preference.checked = siteReduced;

  const hasIntersectionObserver = typeof window.IntersectionObserver === 'function';
  let intersects = !hasIntersectionObserver;
  let hostIntersects = !hasIntersectionObserver;
  let pageHidden = false;
  let pageLoaded = document.readyState === 'complete';
  let active = false;
  let layoutPending = false;
  let bounds;
  let pointer;
  let frame = null;
  let lastStep = null;
  let windX = 0;
  let windY = 0;
  let travel = 0;
  let targetTravel = 0;
  let cancelIdle;
  let effect;
  let effectPending = false;
  let effectUnavailable = false;
  let passRequest;

  stage.dataset.motion = 'off';
  for (const property of ['--wind-x', '--wind-y', '--travel']) {
    stage.style.setProperty(property, '0');
  }

  function canMove() {
    return !signal.aborted && !pageHidden && !document.hidden && !reduced.matches && !siteReduced;
  }

  function canRunEffect() {
    return active && canMove() && host && hostIntersects && desktop.matches && !connection?.saveData &&
      (!pass || (!handheld && print?.complete && print.naturalWidth > 0 && landscape?.complete && landscape.naturalWidth > 0));
  }

  async function loadEffect() {
    effectPending = true;
    const request = pass ? new AbortController() : null;
    passRequest = request;
    let context;
    try {
      const canvas = document.createElement('canvas');
      if (request) {
        canvas.addEventListener('webglcontextlost', event => event.preventDefault(), {signal: request.signal});
      }
      context = canvas.getContext('webgl2', {
        alpha: !pass, antialias: false, depth: false, powerPreference: 'low-power'
      });
      if (!context) {
        effectUnavailable = true;
        return;
      }

      if (pass) {
        const {createPassScene, loadPassMaps} = await import('./pass-wind.min.js');
        if (request.signal.aborted || !canRunEffect()) return;
        const maps = await loadPassMaps();
        if (request.signal.aborted || !canRunEffect()) return;
        effect = createPassScene(host, canvas, context, maps);
        effect.setCamera(windX, windY, travel);
      } else {
        const {createAtlasAura} = await import('./atlas-aura.min.js');
        if (!canRunEffect()) return;
        effect = createAtlasAura(host, canvas, context);
      }
      effect.start();
    } catch {
      if (!request?.signal.aborted) {
        effectUnavailable = true;
        effect?.dispose();
        effect = undefined;
      }
    } finally {
      const cancelled = request?.signal.aborted;
      request?.abort();
      passRequest = undefined;
      effectPending = false;
      if (!effect && context && !context.isContextLost()) {
        context.getExtension('WEBGL_lose_context')?.loseContext();
      }
      if (cancelled) syncEffect();
    }
  }

  function syncEffect() {
    if (!canRunEffect()) {
      cancelIdle?.();
      cancelIdle = undefined;
      passRequest?.abort();
      effect?.stop();
      return;
    }
    if (effect) {
      effect.start();
      return;
    }
    if (!pageLoaded || cancelIdle || effectPending || effectUnavailable) return;

    function startWhenIdle() {
      cancelIdle = undefined;
      if (canRunEffect()) void loadEffect();
    }
    if (typeof window.requestIdleCallback === 'function') {
      const idle = window.requestIdleCallback(startWhenIdle, {timeout: 1500});
      cancelIdle = () => window.cancelIdleCallback(idle);
    } else {
      const timer = window.setTimeout(startWhenIdle, 200);
      cancelIdle = () => window.clearTimeout(timer);
    }
  }

  function setMotion(on) {
    if (active === on) return;
    active = on;
    stage.dataset.motion = on ? 'on' : 'off';
    syncEffect();
  }

  function setWind(x, y) {
    if (x !== windX) stage.style.setProperty('--wind-x', x.toFixed(4));
    if (y !== windY) stage.style.setProperty('--wind-y', y.toFixed(4));
    windX = x;
    windY = y;
  }

  function setTravel(value) {
    if (value !== travel) stage.style.setProperty('--travel', value.toFixed(5));
    travel = value;
  }

  function pauseMotion() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    lastStep = null;
    pointer = undefined;
    if (!active) return;
    setWind(0, 0);
    targetTravel = 0;
    setTravel(0);
    effect?.setCamera?.(0, 0, 0);
    setMotion(false);
  }

  function requestStep() {
    if (frame === null) frame = requestAnimationFrame(step);
  }

  function requestLayout() {
    if (!intersects || !canMove()) return;
    layoutPending = true;
    requestStep();
  }

  function inViewport(rect) {
    return rect.width > 0 && rect.height > 0 && rect.right > 0 && rect.bottom > 0 &&
      rect.left < window.innerWidth && rect.top < window.innerHeight;
  }

  function step(now) {
    frame = null;
    if (layoutPending) {
      layoutPending = false;
      bounds = viewport.getBoundingClientRect();
      if (!inViewport(bounds) || !intersects || !canMove()) {
        pauseMotion();
        return;
      }
      if (!hasIntersectionObserver && host) {
        const visible = inViewport(host.getBoundingClientRect());
        if (visible !== hostIntersects) {
          hostIntersects = visible;
          syncEffect();
        }
      }
      targetTravel = clamp(-bounds.top / bounds.height, 0, 1);
      setMotion(true);
    }

    const inside = pointer && pointer.x >= bounds.left && pointer.x <= bounds.right &&
      pointer.y >= bounds.top && pointer.y <= bounds.bottom;
    const targetX = inside ? clamp(2 * (pointer.x - bounds.left) / bounds.width - 1, -1, 1) : 0;
    const targetY = inside ? clamp(2 * (pointer.y - bounds.top) / bounds.height - 1, -1, 1) : 0;
    const elapsed = lastStep === null ? 16.7 : Math.min(now - lastStep, 50);
    const pointerBlend = 1 - Math.exp(-elapsed / (pass ? 155 : 85));
    const approach = (value, target, blend) =>
      Math.abs(target - value) < .001 ? target : value + (target - value) * blend;
    setWind(approach(windX, targetX, pointerBlend), approach(windY, targetY, pointerBlend));
    setTravel(pass ? approach(travel, targetTravel, 1 - Math.exp(-elapsed / 95)) : targetTravel);
    effect?.setCamera?.(windX, windY, travel);
    lastStep = null;
    if (windX !== targetX || windY !== targetY || travel !== targetTravel) {
      lastStep = now;
      requestStep();
    }
  }

  function refreshMotion() {
    if (intersects && canMove()) requestLayout();
    else pauseMotion();
  }

  const intersection = hasIntersectionObserver ? new IntersectionObserver(entries => {
    for (const {target, isIntersecting} of entries) {
      if (target === viewport) intersects = isIntersecting;
      else hostIntersects = isIntersecting;
    }
    refreshMotion();
    syncEffect();
  }) : null;
  intersection?.observe(viewport);
  if (host) intersection?.observe(host);
  const resize = typeof window.ResizeObserver === 'function' ? new ResizeObserver(requestLayout) : null;
  resize?.observe(viewport);

  stage.addEventListener('pointermove', event => {
    if (!active || event.pointerType !== 'mouse') return;
    pointer = {x: event.clientX, y: event.clientY};
    requestStep();
  }, passive);
  function leavePointer(event) {
    if (!pointer || event.pointerType !== 'mouse') return;
    pointer = undefined;
    requestStep();
  }
  stage.addEventListener('pointerleave', leavePointer, passive);
  stage.addEventListener('pointercancel', leavePointer, passive);
  window.addEventListener('scroll', requestLayout, passive);
  window.addEventListener('resize', requestLayout, passive);
  window.addEventListener('load', () => {
    pageLoaded = true;
    syncEffect();
  }, {once: true, signal});
  function syncPrint() {
    if (print?.complete && print.naturalWidth) {
      standard.style.setProperty('--cloth-texture', 'url(' + JSON.stringify(print.currentSrc) + ')');
      standard.setAttribute('data-print', '');
    }
    syncEffect();
  }
  print?.addEventListener('load', syncPrint, {signal});
  print?.addEventListener('error', syncEffect, {signal});
  landscape?.addEventListener('load', syncEffect, {signal});
  landscape?.addEventListener('error', syncEffect, {signal});
  if (print) syncPrint();
  document.addEventListener('visibilitychange', refreshMotion, {signal});
  window.addEventListener('pagehide', () => {
    pageHidden = true;
    refreshMotion();
  }, {signal});
  window.addEventListener('pageshow', () => {
    pageHidden = false;
    refreshMotion();
  }, {signal});
  reduced.addEventListener('change', refreshMotion, {signal});
  desktop.addEventListener('change', syncEffect, {signal});
  function syncConnection() {
    if (pass) stage.toggleAttribute('data-save-data', Boolean(connection?.saveData));
    syncEffect();
  }
  connection?.addEventListener?.('change', syncConnection, {signal});
  syncConnection();
  preference?.addEventListener('change', () => {
    siteReduced = preference.checked;
    try { storage?.setItem(preferenceKey, siteReduced ? '1' : '0'); } catch {}
    refreshMotion();
  }, {signal});
  window.addEventListener('storage', event => {
    if (!storage || event.storageArea !== storage ||
      (event.key !== preferenceKey && event.key !== null)) return;
    siteReduced = event.newValue === '1';
    if (preference) preference.checked = siteReduced;
    refreshMotion();
  }, {signal});

  refreshMotion();
  return () => {
    if (signal.aborted) return;
    listeners.abort();
    intersection?.disconnect();
    resize?.disconnect();
    pauseMotion();
    effect?.dispose();
  };
}
