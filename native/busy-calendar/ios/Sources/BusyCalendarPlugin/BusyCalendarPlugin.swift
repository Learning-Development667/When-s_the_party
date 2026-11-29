import Foundation
import Capacitor
import EventKit

/// Reads busy times from the phone's calendar.
///
/// Fields read from an event: start, end, all-day, "free", cancelled, its title
/// and which calendar it is in. The title and calendar are only ever shown to
/// the person on their own phone (so they can check what a busy day is) and
/// are never saved or uploaded by the app. Locations, notes, attendees and links
/// are never touched.
@objc(BusyCalendarPlugin)
public class BusyCalendarPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "BusyCalendarPlugin"
    public let jsName = "BusyCalendar"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "checkAccess", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestAccess", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "busyTimes", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "calendars", returnType: CAPPluginReturnPromise)
    ]

    private let store = EKEventStore()

    private func hasAccess() -> Bool {
        let status = EKEventStore.authorizationStatus(for: .event)
        if #available(iOS 17.0, *) {
            return status == .fullAccess
        }
        return status == .authorized
    }

    @objc func checkAccess(_ call: CAPPluginCall) {
        call.resolve(["granted": hasAccess()])
    }

    @objc func requestAccess(_ call: CAPPluginCall) {
        if hasAccess() {
            call.resolve(["granted": true])
            return
        }
        if #available(iOS 17.0, *) {
            store.requestFullAccessToEvents { granted, _ in
                call.resolve(["granted": granted])
            }
        } else {
            store.requestAccess(to: .event) { granted, _ in
                call.resolve(["granted": granted])
            }
        }
    }

    /// The phone's calendars, so the person can choose which ones count.
    @objc func calendars(_ call: CAPPluginCall) {
        guard hasAccess() else {
            call.reject("Calendar access has not been allowed.")
            return
        }
        var list: [[String: Any]] = []
        for cal in store.calendars(for: .event) {
            var kind = "own"
            if cal.type == .birthday { kind = "birthdays" }
            else if cal.type == .subscription { kind = "subscribed" }
            let name = cal.title.lowercased()
            if name.contains("holiday") { kind = "holidays" }
            list.append(["id": cal.calendarIdentifier, "name": cal.title, "kind": kind, "source": cal.source?.title ?? ""])
        }
        call.resolve(["calendars": list])
    }

    @objc func busyTimes(_ call: CAPPluginCall) {
        guard hasAccess() else {
            call.reject("Calendar access has not been allowed.")
            return
        }
        let dayFormat = DateFormatter()
        dayFormat.calendar = Calendar(identifier: .gregorian)
        dayFormat.locale = Locale(identifier: "en_US_POSIX")
        dayFormat.timeZone = TimeZone.current
        dayFormat.dateFormat = "yyyy-MM-dd"
        let timeFormat = DateFormatter()
        timeFormat.calendar = Calendar(identifier: .gregorian)
        timeFormat.locale = Locale(identifier: "en_US_POSIX")
        timeFormat.timeZone = TimeZone.current
        timeFormat.dateFormat = "yyyy-MM-dd'T'HH:mm"

        guard let fromText = call.getString("from"), let toText = call.getString("to"),
              let from = dayFormat.date(from: fromText), let toDay = dayFormat.date(from: toText) else {
            call.reject("Dates must be given as YYYY-MM-DD.")
            return
        }
        let calendar = Calendar.current
        let to = calendar.date(byAdding: .day, value: 1, to: toDay) ?? toDay

        DispatchQueue.global(qos: .userInitiated).async {
            var spans: [[String: Any]] = []
            // The phone only searches four years at a time, so ask in yearly steps.
            var cursor = from
            while cursor < to {
                let next = min(calendar.date(byAdding: .year, value: 1, to: cursor) ?? to, to)
                let predicate = self.store.predicateForEvents(withStart: cursor, end: next, calendars: nil)
                for event in self.store.events(matching: predicate) {
                    if event.availability == .free { continue }
                    if event.status == .canceled { continue }
                    guard let start = event.startDate, let end = event.endDate else { continue }
                    let title = event.title ?? ""
                    let calId = event.calendar?.calendarIdentifier ?? ""
                    if event.isAllDay {
                        let lastDay = calendar.startOfDay(for: end)
                        let dayAfter = calendar.date(byAdding: .day, value: 1, to: lastDay) ?? end
                        spans.append(["s": dayFormat.string(from: start), "e": dayFormat.string(from: dayAfter), "a": true, "t": title, "k": calId])
                    } else {
                        spans.append(["s": timeFormat.string(from: start), "e": timeFormat.string(from: end), "a": false, "t": title, "k": calId])
                    }
                }
                cursor = next
            }
            call.resolve(["spans": spans])
        }
    }
}
