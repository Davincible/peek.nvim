/**
 * Generate a hash code from a string.
 */
export function hashCode(str: string): number {
  let hash = 0;
  if (str.length === 0) return hash;
  for (let i = 0; i < str.length; i++) {
    const chr = str.charCodeAt(i);
    hash = (hash << 5) - hash + chr;
    hash |= 0; // Convert to 32bit integer
  }
  return hash;
}

/**
 * Generate unique IDs with a base prefix.
 */
export function uniqueIdGen(): (base: string) => string {
  const count: Record<string, number> = {};
  return function (base: string): string {
    base = String(base);
    if (!count[base]) count[base] = 0;
    return base + count[base]++;
  };
}

/**
 * Escape HTML special characters.
 */
export function escapeHtml(str: string): string {
  return str.replace(/[&<>"']/g, (char) => {
    switch (char) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      case "'":
        return '&#039;';
      default:
        return char;
    }
  });
}
