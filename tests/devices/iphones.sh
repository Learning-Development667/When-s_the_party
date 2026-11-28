#!/usr/bin/env bash
# Takes screenshots of the app in real iPhone and iPad simulators (Safari).
# Run by .github/workflows/iphones.yml on a GitHub Mac, after the app, the
# emulators and the demo data are up. Usage: tests/devices/iphones.sh <out dir>
set -uo pipefail
OUT="$1"; mkdir -p "$OUT"
BASE="http://127.0.0.1:4173"
CAL=$(node -p "require('./seed.json').calId")
PARTY=$(node -p "require('./seed.json').partyId")
DAY=$(node -p "require('./seed.json').partyDate")
MONTH=$(node -p "require('./seed.json').month")

# The newest iOS the Mac has.
RUNTIME=$(xcrun simctl list runtimes -j | node -e '
  const r = JSON.parse(require("fs").readFileSync(0, "utf8")).runtimes.filter((x) => x.isAvailable && /iOS/.test(x.name));
  r.sort((a, b) => a.version.localeCompare(b.version, undefined, { numeric: true }));
  console.log(r.length ? r[r.length - 1].identifier : "");')
echo "iOS runtime: $RUNTIME"
xcrun simctl list devicetypes | grep -E "iPhone|iPad" | sed 's/^/  available: /'

WANT=("iPhone Duo" "iPhone SE (3rd generation)" "iPhone 16e" "iPhone 17" "iPhone Air" "iPhone 17 Pro Max" "iPad mini (A17 Pro)" "iPad Pro 13-inch (M5)")
for NAME in "${WANT[@]}"; do
  TYPE=$(xcrun simctl list devicetypes -j | node -e '
    const want = process.argv[1];
    const t = JSON.parse(require("fs").readFileSync(0, "utf8")).devicetypes;
    const hit = t.find((x) => x.name === want) || t.find((x) => x.name.startsWith(want));
    console.log(hit ? hit.identifier : "");' "$NAME")
  if [ -z "$TYPE" ]; then echo "SKIPPED: $NAME is not available on this Mac"; continue; fi
  SAFE=$(echo "$NAME" | sed 's/[^A-Za-z0-9]\{1,\}/_/g; s/_$//')
  UDID=$(xcrun simctl create "GT $NAME" "$TYPE" "$RUNTIME") || { echo "SKIPPED: could not create $NAME"; continue; }
  echo "== $NAME ($UDID)"
  xcrun simctl boot "$UDID"
  xcrun simctl bootstatus "$UDID" -b >/dev/null
  xcrun simctl status_bar "$UDID" override --time "9:41" --batteryState charged --batteryLevel 100 --cellularBars 4 --wifiBars 3 || true
  xcrun simctl ui "$UDID" appearance light || true
  shot() { xcrun simctl openurl "$UDID" "$1"; sleep "$2"; xcrun simctl io "$UDID" screenshot --type=png "$OUT/$3__$SAFE.png" >/dev/null && echo "  $3"; }
  shot "$BASE/" 25 "01-sign_in"
  shot "$BASE/?demo=mark" 12 "02-home"
  shot "$BASE/c/$CAL?tab=dates" 9 "03-year_view"
  shot "$BASE/c/$CAL?tab=dates&zoom=$MONTH" 9 "04-zoomed_month"
  shot "$BASE/c/$CAL?tab=dates&zoom=$MONTH&day=$DAY" 9 "05-day_details"
  shot "$BASE/c/$CAL?tab=dates&mode=mine" 9 "06-my_dates"
  shot "$BASE/c/$CAL?tab=parties" 9 "07-parties"
  shot "$BASE/c/$CAL/party/$PARTY" 9 "08-party"
  shot "$BASE/c/$CAL?tab=people" 9 "09-people"
  shot "$BASE/settings" 9 "10-settings"
  xcrun simctl ui "$UDID" appearance dark || true
  shot "$BASE/c/$CAL?tab=dates" 9 "11-dark_mode_year_view"
  shot "$BASE/c/$CAL/party/$PARTY" 9 "12-dark_mode_party"
  xcrun simctl shutdown "$UDID" || true
  xcrun simctl delete "$UDID" || true
done
ls "$OUT" | wc -l | sed 's/^/screenshots: /'
