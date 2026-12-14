// ============================================================
// router.js — hash-based client-side router
// ============================================================

const routes = {};
let currentCleanup = null;

// Screens render asynchronously and paint straight into #app, so without a
// token a slow screen can finish after you have already navigated away and
// draw itself over the one you asked for. Every navigation takes a token;
// a handler that finishes holding a stale one is discarded.
let navToken = 0;
let renderedPath = null;

export function registerRoute(pattern, handler) {
  routes[pattern] = handler;
}

export function navigate(path) {
  window.location.hash = path;
}

export function getCurrentPath() {
  return window.location.hash.slice(1) || '/';
}

function matchRoute(path) {
  for (const [pattern, handler] of Object.entries(routes)) {
    const regexStr = pattern
      .replace(/:[^/]+/g, '([^/]+)')
      .replace(/\//g, '\\/');
    const match = path.match(new RegExp(`^${regexStr}$`));
    if (match) {
      return { handler, params: match.slice(1) };
    }
  }
  return null;
}

async function handleRoute() {
  const token = ++navToken;
  const path = getCurrentPath();
  const app = document.getElementById('app');

  if (typeof currentCleanup === 'function') {
    currentCleanup();
    currentCleanup = null;
  }

  const matched = matchRoute(path);
  if (!matched) {
    app.innerHTML = '<div class="error-state"><p>Page not found.</p></div>';
    renderedPath = path;
    return;
  }

  app.innerHTML = '<div class="loading-spinner"></div>';
  const cleanup = (await matched.handler(...matched.params)) ?? null;

  if (token !== navToken) {
    // Somebody navigated while this was loading. This screen has already
    // painted by now, so repaint the route that is actually current, unless
    // a newer render has beaten us to it.
    if (typeof cleanup === 'function') cleanup();
    if (renderedPath !== getCurrentPath()) return handleRoute();
    return;
  }

  renderedPath = path;
  currentCleanup = cleanup;
}

export function initRouter() {
  window.addEventListener('hashchange', handleRoute);
  handleRoute();
}