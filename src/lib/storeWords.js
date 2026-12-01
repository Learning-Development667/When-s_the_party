// Store wording that depends on where the app is running. Apple asks apps not to name other
// phone platforms, so the iPhone app never mentions Google Play or Android (beta round 5), and
// the Android app doesn't name the App Store either. The website names both.

/** platform: 'ios' | 'android' | 'web' (nativePlatform). Starts a sentence. */
export const inTheApps = (platform) => (platform === 'web' ? 'In the App Store and Google Play apps' : 'In this app');

/** The privacy policy's note on Apple when deleting from the Android app (never shown on iPhone). */
export function appleDeleteNote(platform) {
  if (platform === 'ios') return '';
  if (platform === 'android') return ' This app can\'t reach Apple, so after deleting here, remove The Get Together from your Apple ID yourself at account.apple.com.';
  return ' The Android app can\'t reach Apple, so if you delete your account there, remove The Get Together from your Apple ID yourself at account.apple.com.';
}
