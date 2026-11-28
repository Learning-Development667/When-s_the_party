package uk.co.mark1apps.busycalendar;

import android.Manifest;
import android.content.ContentUris;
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
 * Reads busy times from the phone's calendar, and nothing else.
 *
 * The query below names the only columns ever read: start, end, all-day,
 * availability, status and my own reply. Titles, locations, descriptions and
 * attendees are not in the list, so the phone never hands them over.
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
        CalendarContract.Instances.SELF_ATTENDEE_STATUS
    };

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
                    if (availability == CalendarContract.Instances.AVAILABILITY_FREE) continue;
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
}
