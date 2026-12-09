#!/bin/bash
set -u
variant="$1"
out="$2"
root="$(cd "$(dirname "$0")/.." && pwd)"
probe="$root/probe/probe"
port=47822
mkdir -p "$out"

DORSAL_VARIANT="$variant" DORSAL_PORT=$port DORSAL_LOG="$out/$variant.fs.events.jsonl" "$root/node_modules/.bin/electron" "$root" >"$out/$variant.fs.stdout.log" 2>&1 &
epid=$!
for _ in $(seq 1 40); do
  curl -sf "http://127.0.0.1:$port/state" >/dev/null && break
  sleep 0.25
done
sleep 1.5
pid=$(curl -sf "http://127.0.0.1:$port/state" | python3 -c 'import json,sys;print(json.load(sys.stdin)["pid"])')

osascript -e 'tell application "TextEdit" to make new document with properties {text:"fullscreen space"}' >/dev/null
osascript -e 'tell application "TextEdit" to activate'
sleep 1
osascript -e 'tell application "System Events" to keystroke "f" using {control down, command down}'
sleep 3
front=$("$probe" front)
before=$("$probe" windows "$pid")
textedit=$("$probe" windows | python3 -c 'import json,sys;print(json.dumps([w for w in json.load(sys.stdin) if w["owner"]=="TextEdit"]))')
osascript -e 'tell application "System Events" to keystroke "f" using {control down, command down}'
sleep 2
osascript -e 'tell application "TextEdit" to close front document saving no' >/dev/null
curl -sf "http://127.0.0.1:$port/quit" >/dev/null
sleep 0.5
kill $epid 2>/dev/null

python3 - "$variant" "$front" "$before" "$textedit" "$out/$variant.fullscreen.json" <<'PY'
import json, sys
variant, front, mine, textedit, dest = sys.argv[1:]
mine = json.loads(mine)
textedit = json.loads(textedit)
full = [w for w in textedit if w['bounds'].get('Height', 0) >= 1400 or w['bounds'].get('Width', 0) >= 5000]
result = {
  'variant': variant,
  'front': json.loads(front)['bundle'],
  'textedit_fullscreen_window': full[:1],
  'dorsal_windows_on_screen': mine,
  'panel_on_screen': any(w['bounds'].get('Width') == 380 for w in mine),
  'pills_on_screen': sum(1 for w in mine if w['bounds'].get('Width') == 220),
}
result['pass'] = result['front'] == 'com.apple.TextEdit' and bool(full) and result['panel_on_screen']
json.dump(result, open(dest, 'w'), indent=2)
print(json.dumps(result))
PY
