// The version comes from package.json (injected by Vite). Never type it in anywhere else.
/* global __APP_VERSION__ */
export const VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0';
