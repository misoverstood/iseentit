// Escape text before it is interpolated into an innerHTML template.
//
// Everything this app renders comes from TMDB, or from rows that originated
// there, and TMDB's catalogue is community editable. A poisoned title or
// overview would otherwise execute in the same origin that holds the Supabase
// session, so nothing untrusted goes into markup unescaped.
//
// Use esc() for text nodes and for attribute values (quotes are escaped too).
export function esc(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
