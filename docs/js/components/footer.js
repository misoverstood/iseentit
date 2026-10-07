// ============================================================
// footer.js: shared site footer, same across all my sites
// ============================================================
// The site list, its order and format live in one place:
//   https://github.com/misoverstood/links-ring (ring.js)
// ring.js is loaded once in index.html and fills this element
// whenever a screen renders it. Don't hardcode the list here.

export function siteFooter() {
  return `<nav class="site-footer" data-links-ring aria-label="My other sites"></nav>`;
}