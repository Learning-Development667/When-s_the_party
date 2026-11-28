// The JavaScript side of the phone calendar reader.
//
//   BusyCalendar.checkAccess()    -> { granted: boolean }
//   BusyCalendar.requestAccess()  -> { granted: boolean }   (shows the phone's own permission prompt)
//   BusyCalendar.busyTimes({ from: 'YYYY-MM-DD', to: 'YYYY-MM-DD' })
//        -> { spans: [{ s, e, a }] }
//           a = true  : an all-day event, s and e are dates ('YYYY-MM-DD', e is the day after it ends)
//           a = false : a timed event, s and e are local times ('YYYY-MM-DDTHH:mm')
//
// That is everything the native code ever returns. It does not ask the phone
// for titles, places, people or notes, so they never reach the app.
import { registerPlugin } from '@capacitor/core';

export const BusyCalendar = registerPlugin('BusyCalendar', {
  // In a browser there is no phone calendar to read.
  web: () => ({
    checkAccess: async () => ({ granted: false }),
    requestAccess: async () => ({ granted: false }),
    busyTimes: async () => ({ spans: [] }),
  }),
});
