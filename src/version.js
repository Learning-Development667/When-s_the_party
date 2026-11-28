// The version comes from package.json (injected by Vite). Never type it in anywhere else.
/* global __APP_VERSION__ */
export const VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0';

const FIRST_YEAR = 2026;
const year = new Date().getFullYear();
/** "© 2026 Mark 1 Apps Ltd", or "© 2026-2027 ..." in later years. */
export const COPYRIGHT = `© ${year > FIRST_YEAR ? `${FIRST_YEAR}-${year}` : FIRST_YEAR} Mark 1 Apps Ltd`;
