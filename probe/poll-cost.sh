#!/bin/bash
set -u
root="$(cd "$(dirname "$0")/.." && pwd)"
out="$1"
window="${2:-120}"
app="$root/dist/mac-arm64/DorsalSpike.app/Contents/MacOS/DorsalSpike"
wal="$HOME/Library/Application Support/orca/agent-hooks/last-status.db-wal"
mkdir -p "$out"

orca_cpu() {
  ps -Ao cputime=,command= | grep "/Applications/Orca.app/Contents" | grep -v " orca " | grep -v "bin/orca" | awk '{split($1,a,":"); n=split($1,a,":"); s=0; for(i=1;i<=n;i++) s=s*60+a[i]; t+=s} END {printf "%.2f", t}'
}

run_window() {
  label="$1"
  poll="$2"
  DORSAL_VARIANT=addon DORSAL_POLL="$poll" DORSAL_PORT=47824 DORSAL_LOG="$out/$label.events.jsonl" "$app" >"$out/$label.stdout.log" 2>&1 &
  apid=$!
  sleep 15
  c0=$(orca_cpu)
  w0=$(stat -f "%m" "$wal")
  sleep "$window"
  c1=$(orca_cpu)
  w1=$(stat -f "%m" "$wal")
  pids=$(pgrep -f "DorsalSpike.app/Contents" | tr '\n' ' ')
  foot=$(footprint --noCategories $pids 2>/dev/null | grep "Summary Footprint")
  curl -sf http://127.0.0.1:47824/quit >/dev/null
  sleep 2
  kill $apid 2>/dev/null
  echo "$label orca_cpu_seconds=$(echo "$c1 - $c0" | bc) window=$window wal_mtime_changed=$([ "$w0" != "$w1" ] && echo yes || echo no) app_$foot"
}

run_window baseline 0
sleep 5
run_window polling 1
python3 - "$out/polling.events.jsonl" <<'PY'
import json, sys, statistics
polls = [json.loads(l) for l in open(sys.argv[1]) if '"poll"' in l]
if polls:
    ms = [p['ms'] for p in polls]
    cpu = [p['user'] + p['sys'] for p in polls if p['user'] is not None]
    rss = [p['maxRssMB'] for p in polls if p['maxRssMB'] is not None]
    print(json.dumps({
        'calls': len(polls),
        'exit_codes': sorted(set(p['code'] for p in polls)),
        'ms_median': statistics.median(ms), 'ms_max': max(ms),
        'cli_cpu_s_per_call_median': round(statistics.median(cpu), 3),
        'cli_cpu_pct_of_one_core_at_5s': round(100 * statistics.median(cpu) / 5, 1),
        'cli_max_rss_mb_median': statistics.median(rss),
        'bytes_median': statistics.median(p['bytes'] for p in polls),
    }))
PY
