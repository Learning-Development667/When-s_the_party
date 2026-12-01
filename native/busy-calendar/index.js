// The JavaScript side of the phone calendar reader.
//
//   BusyCalendar.checkAccess()    -> { granted: boolean }
//   BusyCalendar.requestAccess()  -> { granted: boolean }   (shows the phone's own permission prompt)
//   BusyCalendar.busyTimes({ from: 'YYYY-MM-DD', to: 'YYYY-MM-DD' })
//        -> { spans: [{ s, e, a, f, t, k }] }
//           a = true  : an all-day event, s and e are dates ('YYYY-MM-DD', e is the day after it ends)
//           a = false : a timed event, s and e are local times ('YYYY-MM-DDTHH:mm')
//           f = true  : an all-day event the calendar shows as free (calendar apps often make
//                       all-day events free, trips included). Timed events shown as free are left out.
//           t = the event's title, k = the id of its calendar
//   BusyCalendar.calendars() -> { calendars: [{ id, name, kind, source }] }
//           kind: 'own' | 'birthdays' | 'holidays' | 'subscribed'
//           ('holidays' is a public holidays calendar: one with "holiday" in its name that the
//           person can't change, or Google's own holiday calendars. Their own "Holidays" calendar is 'own'.)
//   BusyCalendar.addEvent({ title, location, notes, url, allDay, day: 'YYYY-MM-DD',
//                           start: '<ms as text>', end: '<ms as text>', timeZone: 'Europe/London' })
//        -> iPhone: { added: boolean } once the person taps Add or Cancel on the phone's own
//           New Event screen. Android: { opened: true } once the calendar app is open.
//           Nothing is written unless the person saves it themselves.
//
// Titles are only ever shown to the person on their own phone, so they can see
// what a busy day is. The app never saves or uploads them. It never asks the
// phone for places, people or notes.
import { registerPlugin } from '@capacitor/core';

export const BusyCalendar = registerPlugin('BusyCalendar', {
  // In a browser there is no phone calendar to read.
  web: () => ({
    checkAccess: async () => ({ granted: false }),
    requestAccess: async () => ({ granted: false }),
    busyTimes: async () => ({ spans: [] }),
    calendars: async () => ({ calendars: [] }),
    addEvent: async () => { throw Object.assign(new Error('Not available in a browser.'), { code: 'UNIMPLEMENTED' }); },
  }),
});
