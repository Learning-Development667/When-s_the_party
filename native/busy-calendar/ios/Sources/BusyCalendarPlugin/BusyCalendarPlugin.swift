import Foundation
import UIKit
import Capacitor
import EventKit
import EventKitUI

/// Reads busy times from the phone's calendar.
///
/// Fields read from an event: start, end, all-day, "show as free", cancelled, the
/// person's own reply to an invitation (so declined ones are left out, as on
/// Android), its title and which calendar it is in. The title and calendar are
/// only ever shown to the person on their own phone (so they can check what a
/// busy day is) and are never saved or uploaded by the app. Locations, notes,
/// links and anything about other people on an invitation are never kept or sent anywhere.
@objc(BusyCalendarPlugin)
public class BusyCalendarPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "BusyCalendarPlugin"
    public let jsName = "BusyCalendar"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "checkAccess", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestAccess", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "busyTimes", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "calendars", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "addEvent", returnType: CAPPluginReturnPromise)
    ]

    private let store = EKEventStore()
    /// The "Add to my calendar" call waiting for the person to tap Add or Cancel.
    private var addCall: CAPPluginCall?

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
            // Public holidays: only a calendar the person can't change. Their own calendar
            // called "Holidays" (their trips) stays "own", so it counts (beta round 4).
            let name = cal.title.lowercased()
            if name.contains("holiday") && !cal.allowsContentModifications { kind = "holidays" }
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
                    // A timed event shown as free doesn't make anyone busy. An all-day one is
                    // brought in flagged ("f"), as calendar apps often make all-day events free,
                    // trips and holidays included (beta round 4); the person checks them.
                    let shownFree = event.availability == .free
                    if shownFree && !event.isAllDay { continue }
                    if event.status == .canceled { continue }
                    // An invitation the person said No to doesn't make them busy.
                    // Only their own reply is used; nothing about other guests is kept.
                    if BusyCalendarPlugin.declinedByMe(event) { continue }
                    guard let start = event.startDate, let end = event.endDate else { continue }
                    let title = event.title ?? ""
                    let calId = event.calendar?.calendarIdentifier ?? ""
                    if event.isAllDay {
                        let lastDay = calendar.startOfDay(for: end)
                        let dayAfter = calendar.date(byAdding: .day, value: 1, to: lastDay) ?? end
                        spans.append(["s": dayFormat.string(from: start), "e": dayFormat.string(from: dayAfter), "a": true, "f": shownFree, "t": title, "k": calId])
                    } else {
                        spans.append(["s": timeFormat.string(from: start), "e": timeFormat.string(from: end), "a": false, "t": title, "k": calId])
                    }
                }
                cursor = next
            }
            call.resolve(["spans": spans])
        }
    }

    /// True when the event is an invitation the phone's owner has declined.
    private static func declinedByMe(_ event: EKEvent) -> Bool {
        guard let attendees = event.attendees,
              let me = attendees.first(where: { $0.isCurrentUser }) else {
            return false
        }
        return me.participantStatus == .declined
    }

    /// Opens the phone's own "New Event" screen, filled in with a confirmed party.
    /// Nothing is saved unless the person taps Add. From iOS 17 this needs no
    /// calendar permission at all; before that, iOS asks once.
    /// Takes: title, location, notes, url, and either allDay + day ("YYYY-MM-DD")
    /// or start and end (milliseconds since 1970, as text) with timeZone ("Europe/London").
    /// Answers { added: true } if it was added, { added: false } if cancelled.
    @objc func addEvent(_ call: CAPPluginCall) {
        if #available(iOS 17.0, *) {
            presentEditor(call)
            return
        }
        if hasAccess() {
            presentEditor(call)
            return
        }
        store.requestAccess(to: .event) { granted, _ in
            if granted {
                self.presentEditor(call)
            } else {
                call.reject("Calendar access has not been allowed.", "DENIED")
            }
        }
    }

    private func presentEditor(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let presenter = self.bridge?.viewController else {
                call.reject("The calendar couldn't be opened.")
                return
            }
            let event = EKEvent(eventStore: self.store)
            event.title = call.getString("title") ?? "Party"
            if let place = call.getString("location"), !place.isEmpty { event.location = place }
            if let notes = call.getString("notes"), !notes.isEmpty { event.notes = notes }
            if let link = call.getString("url"), let url = URL(string: link) { event.url = url }
            if call.getBool("allDay") ?? false {
                let dayFormat = DateFormatter()
                dayFormat.calendar = Calendar(identifier: .gregorian)
                dayFormat.locale = Locale(identifier: "en_US_POSIX")
                dayFormat.timeZone = TimeZone.current
                dayFormat.dateFormat = "yyyy-MM-dd"
                guard let dayText = call.getString("day"), let day = dayFormat.date(from: dayText) else {
                    call.reject("Dates must be given as YYYY-MM-DD.")
                    return
                }
                event.isAllDay = true
                event.startDate = day
                event.endDate = day
            } else {
                // Sent as text, so large numbers arrive exactly on every platform.
                guard let start = Double(call.getString("start") ?? ""), let end = Double(call.getString("end") ?? "") else {
                    call.reject("A start and end time are needed.")
                    return
                }
                if let zone = call.getString("timeZone"), let timeZone = TimeZone(identifier: zone) {
                    event.timeZone = timeZone
                }
                event.startDate = Date(timeIntervalSince1970: start / 1000)
                event.endDate = Date(timeIntervalSince1970: end / 1000)
            }
            if self.hasAccess() {
                event.calendar = self.store.defaultCalendarForNewEvents
            }
            let editor = EKEventEditViewController()
            editor.eventStore = self.store
            editor.event = event
            editor.editViewDelegate = self
            if let waiting = self.addCall {
                waiting.resolve(["added": false])
            }
            self.addCall = call
            presenter.present(editor, animated: true, completion: nil)
        }
    }
}

extension BusyCalendarPlugin: EKEventEditViewDelegate {
    public func eventEditViewController(_ controller: EKEventEditViewController, didCompleteWith action: EKEventEditViewAction) {
        let added = action == .saved
        controller.dismiss(animated: true) {
            if let call = self.addCall {
                call.resolve(["added": added])
            }
            self.addCall = nil
        }
    }
}
