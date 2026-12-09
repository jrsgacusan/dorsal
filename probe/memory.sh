#!/bin/bash
set -u
pattern="$1"
settle="${2:-60}"
sleep "$settle"
pids=$(pgrep -f "$pattern" | tr '\n' ' ')
echo "pids: $pids"
footprint --noCategories $pids 2>/dev/null | grep -E "Footprint|footprint" | head -20
echo "rss_sum_kb: $(ps -o rss= -p $(echo $pids | tr ' ' ',') | awk '{s+=$1} END {print s}')"
