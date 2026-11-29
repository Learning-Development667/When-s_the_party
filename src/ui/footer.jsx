// The bottom of the home page and Settings: who made the app, and which version this is.
import { VERSION, COPYRIGHT } from '../version.js';

export function AppFooter() {
  return (
    <footer class="app-footer">
      <span class="m1-logo" role="img" aria-label="Made by Mark 1 Apps">
        <img class="on-light" src="/brand/logo/mark1apps-on-light.svg" alt="" width="74" height="63" loading="lazy" />
        <img class="on-dark" src="/brand/logo/mark1apps-on-dark.svg" alt="" width="74" height="63" loading="lazy" />
      </span>
      <p class="version-line">The Get Together v{VERSION}<br />{COPYRIGHT}. All rights reserved.</p>
    </footer>
  );
}
