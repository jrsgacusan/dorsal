#!/bin/bash
set -u
variant="$1"
out="$2"
root="$(cd "$(dirname "$0")/.." && pwd)"
probe="$root/probe/probe"
port=47821
log="$out/$variant.events.jsonl"
mkdir -p "$out"

osascript -e 'tell application "TextEdit" to make new document with properties {text:"dorsal focus check "}' >/dev/null
osascript -e 'tell application "TextEdit" to activate'
sleep 1
"$probe" type "typing-before " >/dev/null

DORSAL_VARIANT="$variant" DORSAL_PILL=0 DORSAL_PORT=$port DORSAL_LOG="$log" "$root/node_modules/.bin/electron" "$root" >"$out/$variant.stdout.log" 2>&1 &
epid=$!
for _ in $(seq 1 40); do
  curl -sf "http://127.0.0.1:$port/state" >/dev/null && break
  sleep 0.25
done
sleep 1.5
alive=$(kill -0 $epid 2>/dev/null && echo yes || echo no)
rects=$(curl -sf "http://127.0.0.1:$port/rects" || echo '{}')
front0=$("$probe" front)
hx=$(echo "$rects" | python3 -c 'import json,sys;d=json.load(sys.stdin);print(d.get("hit",{}).get("x",""))')
hy=$(echo "$rects" | python3 -c 'import json,sys;d=json.load(sys.stdin);print(d.get("hit",{}).get("y",""))')
rx=$(echo "$rects" | python3 -c 'import json,sys;d=json.load(sys.stdin);print(d.get("reply",{}).get("x",""))')
ry=$(echo "$rects" | python3 -c 'import json,sys;d=json.load(sys.stdin);print(d.get("reply",{}).get("y",""))')

frontClick='{}'; frontField='{}'; frontType='{}'; frontSend='{}'
case "$front0" in
  *com.apple.TextEdit*) ;;
  *) osascript -e 'tell application "TextEdit" to activate'; sleep 0.8; front0=$("$probe" front) ;;
esac
case "$front0" in
  *com.apple.TextEdit*) ;;
  *) hx="" ; echo "abort: TextEdit is not frontmost: $front0" >&2 ;;
esac
if [ -n "$hx" ]; then
  frontClick=$("$probe" click "$hx" "$hy")
  frontField=$("$probe" click "$rx" "$ry")
  frontType=$("$probe" type "hello-agent")
  frontSend=$("$probe" return)
  sleep 0.4
  "$probe" type "after-send" >/dev/null
fi
sleep 0.5
state=$(curl -sf "http://127.0.0.1:$port/state" || echo '{}')
docText=$(osascript -e 'tell application "TextEdit" to get text of front document')
curl -sf "http://127.0.0.1:$port/quit" >/dev/null
sleep 0.5
kill $epid 2>/dev/null
osascript -e 'tell application "TextEdit" to close front document saving no' >/dev/null

python3 - "$variant" "$alive" "$front0" "$frontClick" "$frontField" "$frontType" "$frontSend" "$docText" "$state" "$out/$variant.result.json" <<'PY'
import json, sys
variant, alive, f0, fc, ff, ft, fs, doc, state, dest = sys.argv[1:]
state = json.loads(state or '{}')
events = state.get('events', [])
typed = [e.get('value') for e in events if e.get('kind') == 'typed']
result = {
  'variant': variant,
  'alive_after_show': alive == 'yes',
  'front_before': json.loads(f0)['bundle'],
  'front_after_click': json.loads(fc).get('bundle'),
  'front_after_field_click': json.loads(ff).get('bundle'),
  'front_after_typing': json.loads(ft).get('bundle'),
  'front_after_send': json.loads(fs).get('bundle'),
  'panel_got_click': '[click]' in typed,
  'panel_got_text': 'hello-agent' in typed,
  'sent': any(e.get('kind') == 'sent' for e in events),
  'keyboard_returned_to_textedit': 'after-send' in doc,
  'textedit_text': doc,
  'native': (state.get('panel') or {}).get('native'),
}
result['pass_click'] = result['alive_after_show'] and result['front_after_click'] == 'com.apple.TextEdit' and result['panel_got_click']
result['pass_reply'] = result['front_after_typing'] == 'com.apple.TextEdit' and result['panel_got_text'] and 'hello-agent' not in doc and result['keyboard_returned_to_textedit']
json.dump(result, open(dest, 'w'), indent=2)
print(json.dumps(result))
PY
