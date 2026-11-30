// Where people get the store apps. Android goes in when Google's review is through.
export const IPHONE_APP = 'https://testflight.apple.com/join/s6yyDFcr';
export const ANDROID_APP = '';

/** The friendly WhatsApp / text message for inviting someone to a group. */
export function inviteMessage({ group, url, from }) {
  const lines = [
    `Hey! ${from ? 'I\'m' : 'We\'re'} using The Get Together to find dates we can all actually make, between everyone's busy schedules.`,
    `Join "${group}" here and mark the days you can't do (it takes a minute): ${url}`,
  ];
  const apps = [IPHONE_APP && `iPhone: ${IPHONE_APP}`, ANDROID_APP && `Android: ${ANDROID_APP}`].filter(Boolean);
  if (apps.length) lines.push(`Or get the app: ${apps.join('  ')}`);
  return lines.join('\n\n');
}

/** True on an iPhone or iPad web browser (not inside the store app). */
export const onAppleWeb = () => typeof navigator !== 'undefined' && /iPhone|iPad|iPod/.test(navigator.userAgent) && !(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
