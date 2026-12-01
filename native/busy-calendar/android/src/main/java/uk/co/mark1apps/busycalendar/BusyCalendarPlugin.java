package uk.co.mark1apps.busycalendar;

import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.ContentUris;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.CalendarContract;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;

/**
 * Reads busy times from the phone's calendar.
 *
 * The query below names the only columns ever read: start, end, all-day,
 * availability ("show as free"), status, my own reply, the title and which calendar. The title
 * and calendar are only shown to the person on their own phone, so they can
 * check what a busy day is; the app never saves or uploads them. Locations,
 * descriptions and attendees are not in the list.
 */
@CapacitorPlugin(
    name = "BusyCalendar",
    permissions = { @Permission(alias = "calendar", strings = { Manifest.permission.READ_CALENDAR }) }
)
public class BusyCalendarPlugin extends Plugin {

    private static final String[] COLUMNS = {
        CalendarContract.Instances.BEGIN,
        CalendarContract.Instances.END,
        CalendarContract.Instances.ALL_DAY,
        CalendarContract.Instances.AVAILABILITY,
        CalendarContract.Instances.STATUS,
        CalendarContract.Instances.SELF_ATTENDEE_STATUS,
        CalendarContract.Instances.TITLE,
        CalendarContract.Instances.CALENDAR_ID
    };

    private static final String[] CALENDAR_COLUMNS = {
        CalendarContract.Calendars._ID,
        CalendarContract.Calendars.CALENDAR_DISPLAY_NAME,
        CalendarContract.Calendars.OWNER_ACCOUNT,
        CalendarContract.Calendars.ACCOUNT_NAME,
        CalendarContract.Calendars.VISIBLE,
        CalendarContract.Calendars.CALENDAR_ACCESS_LEVEL
    };

    /** The phone's calendars, so the person can choose which ones count. */
    @PluginMethod
    public void calendars(PluginCall call) {
        if (!hasAccess()) {
            call.reject("Calendar access has not been allowed.");
            return;
        }
        JSArray list = new JSArray();
        try (Cursor cursor = getContext().getContentResolver().query(CalendarContract.Calendars.CONTENT_URI, CALENDAR_COLUMNS, null, null, null)) {
            while (cursor != null && cursor.moveToNext()) {
                String name = cursor.isNull(1) ? "" : cursor.getString(1);
                String owner = cursor.isNull(2) ? "" : cursor.getString(2).toLowerCase(Locale.ROOT);
                String lower = name.toLowerCase(Locale.ROOT);
                // Public holidays calendars are read only. The person's own calendar called
                // "Holidays" (their trips) can be changed, so it stays "own" and counts (beta round 4).
                int access = cursor.isNull(5) ? CalendarContract.Calendars.CAL_ACCESS_OWNER : cursor.getInt(5);
                boolean readOnly = access < CalendarContract.Calendars.CAL_ACCESS_CONTRIBUTOR;
                String kind = "own";
                if (owner.contains("#contacts@") || lower.contains("birthday")) kind = "birthdays";
                else if (owner.contains("#holiday@") || (lower.contains("holiday") && readOnly)) kind = "holidays";
                else if (owner.contains("@group.v.calendar.google.com") || owner.contains("@import.calendar.google.com")) kind = "subscribed";
                JSObject cal = new JSObject();
                cal.put("id", String.valueOf(cursor.getLong(0)));
                cal.put("name", name);
                cal.put("kind", kind);
                cal.put("source", cursor.isNull(3) ? "" : cursor.getString(3));
                list.put(cal);
            }
        } catch (Exception e) {
            call.reject("The calendars could not be read.");
            return;
        }
        JSObject result = new JSObject();
        result.put("calendars", list);
        call.resolve(result);
    }

    private boolean hasAccess() {
        return getPermissionState("calendar") == PermissionState.GRANTED;
    }

    @PluginMethod
    public void checkAccess(PluginCall call) {
        JSObject result = new JSObject();
        result.put("granted", hasAccess());
        call.resolve(result);
    }

    @PluginMethod
    public void requestAccess(PluginCall call) {
        if (hasAccess()) {
            JSObject result = new JSObject();
            result.put("granted", true);
            call.resolve(result);
            return;
        }
        requestPermissionForAlias("calendar", call, "accessCallback");
    }

    @PermissionCallback
    private void accessCallback(PluginCall call) {
        JSObject result = new JSObject();
        result.put("granted", hasAccess());
        call.resolve(result);
    }

    @PluginMethod
    public void busyTimes(PluginCall call) {
        if (!hasAccess()) {
            call.reject("Calendar access has not been allowed.");
            return;
        }
        String fromText = call.getString("from");
        String toText = call.getString("to");
        SimpleDateFormat localDay = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        SimpleDateFormat localTime = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm", Locale.US);
        // All-day events are stored as midnight to midnight in universal time.
        SimpleDateFormat utcDay = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        utcDay.setTimeZone(TimeZone.getTimeZone("UTC"));

        long from;
        long to;
        try {
            if (fromText == null || toText == null) throw new ParseException("missing", 0);
            from = localDay.parse(fromText).getTime();
            Calendar end = Calendar.getInstance();
            end.setTime(localDay.parse(toText));
            end.add(Calendar.DAY_OF_MONTH, 1);
            to = end.getTimeInMillis();
        } catch (ParseException e) {
            call.reject("Dates must be given as YYYY-MM-DD.");
            return;
        }

        final long start = from;
        final long finish = to;
        new Thread(() -> {
            JSArray spans = new JSArray();
            Uri.Builder builder = CalendarContract.Instances.CONTENT_URI.buildUpon();
            // A day either side, so all-day events at the edges aren't missed.
            ContentUris.appendId(builder, start - 86400000L);
            ContentUris.appendId(builder, finish + 86400000L);
            try (Cursor cursor = getContext().getContentResolver().query(builder.build(), COLUMNS, null, null, null)) {
                while (cursor != null && cursor.moveToNext()) {
                    long begin = cursor.getLong(0);
                    long end = cursor.getLong(1);
                    boolean allDay = cursor.getInt(2) != 0;
                    int availability = cursor.isNull(3) ? CalendarContract.Instances.AVAILABILITY_BUSY : cursor.getInt(3);
                    int status = cursor.isNull(4) ? CalendarContract.Instances.STATUS_CONFIRMED : cursor.getInt(4);
                    int myReply = cursor.isNull(5) ? CalendarContract.Attendees.ATTENDEE_STATUS_NONE : cursor.getInt(5);
                    // A timed event shown as free doesn't make anyone busy. An all-day one is
                    // brought in flagged ("f"), as calendar apps often make all-day events free,
                    // trips and holidays included (beta round 4); the person checks them.
                    boolean shownFree = availability == CalendarContract.Instances.AVAILABILITY_FREE;
                    if (shownFree && !allDay) continue;
                    if (status == CalendarContract.Instances.STATUS_CANCELED) continue;
                    if (myReply == CalendarContract.Attendees.ATTENDEE_STATUS_DECLINED) continue;
                    JSObject span = new JSObject();
                    if (allDay) {
                        span.put("s", utcDay.format(new Date(begin)));
                        span.put("e", utcDay.format(new Date(end)));
                    } else {
                        span.put("s", localTime.format(new Date(begin)));
                        span.put("e", localTime.format(new Date(end)));
                    }
                    span.put("a", allDay);
                    span.put("f", shownFree && allDay);
                    span.put("t", cursor.isNull(6) ? "" : cursor.getString(6));
                    span.put("k", String.valueOf(cursor.getLong(7)));
                    spans.put(span);
                }
            } catch (Exception e) {
                call.reject("The calendar could not be read.");
                return;
            }
            JSObject result = new JSObject();
            result.put("spans", spans);
            call.resolve(result);
        }).start();
    }

    /**
     * Opens the phone's own calendar app on a new event, filled in with a confirmed
     * party. Nothing is saved unless the person taps Save there, and no permission
     * is needed: the calendar app does the adding, not this app.
     * Takes: title, location, notes, and either allDay + day ("YYYY-MM-DD") or start
     * and end (milliseconds since 1970, as text) with timeZone ("Europe/London").
     */
    @PluginMethod
    public void addEvent(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_INSERT).setData(CalendarContract.Events.CONTENT_URI);
        String title = call.getString("title");
        intent.putExtra(CalendarContract.Events.TITLE, title == null || title.isEmpty() ? "Party" : title);
        String place = call.getString("location");
        if (place != null && !place.isEmpty()) intent.putExtra(CalendarContract.Events.EVENT_LOCATION, place);
        String notes = call.getString("notes");
        if (notes != null && !notes.isEmpty()) intent.putExtra(CalendarContract.Events.DESCRIPTION, notes);
        Boolean allDay = call.getBoolean("allDay", false);
        try {
            if (allDay != null && allDay) {
                // All-day events are midnight to midnight in universal time.
                SimpleDateFormat utcDay = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
                utcDay.setTimeZone(TimeZone.getTimeZone("UTC"));
                String day = call.getString("day");
                if (day == null) throw new ParseException("missing", 0);
                long begin = utcDay.parse(day).getTime();
                intent.putExtra(CalendarContract.EXTRA_EVENT_ALL_DAY, true);
                intent.putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, begin);
                intent.putExtra(CalendarContract.EXTRA_EVENT_END_TIME, begin + 86400000L);
            } else {
                // Sent as text, so large numbers arrive exactly.
                long begin = Long.parseLong(call.getString("start", ""));
                long end = Long.parseLong(call.getString("end", ""));
                intent.putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, begin);
                intent.putExtra(CalendarContract.EXTRA_EVENT_END_TIME, end);
                String zone = call.getString("timeZone");
                if (zone != null && !zone.isEmpty()) intent.putExtra(CalendarContract.Events.EVENT_TIMEZONE, zone);
            }
        } catch (ParseException | NumberFormatException e) {
            call.reject("The party's date or time couldn't be read.");
            return;
        }
        try {
            getActivity().startActivity(intent);
        } catch (ActivityNotFoundException e) {
            call.reject("No calendar app was found on this phone.", "NO_CALENDAR_APP");
            return;
        }
        JSObject result = new JSObject();
        result.put("opened", true);
        call.resolve(result);
    }
}
