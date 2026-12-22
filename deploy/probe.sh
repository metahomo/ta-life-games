#!/usr/bin/env bash
# probe.sh — 교체 중 «끊기지 않았음» 을 숫자로. 0.2초 간격으로 도메인 /api/health 를 부르고 상태코드·판을 기록한다.
#   deploy/probe.sh start <이름>   백그라운드 시작(로그: ~/ta-life-games-releases/probe-<이름>.log)
#   deploy/probe.sh stop  <이름>   멈추고 요약(요청 수·비-200 수·보인 판)
set -uo pipefail
LOG="${REL_HOME:-$HOME/ta-life-games-releases}/probe-$2.log"; PID="$LOG.pid"
case "$1" in
  start) : > "$LOG"
         ( while true; do r=$(curl -s -m 5 -w ' %{http_code}' https://p7.axcamp.com/api/health); c=${r##* }
             v=$(echo "$r" | sed -n 's/.*"version":"\([^"]*\)".*/\1/p'); echo "$(date +%H:%M:%S) $c ${v:--}" >> "$LOG"; sleep 0.2; done ) &
         echo $! > "$PID"; echo "probe $2 시작";;
  stop)  kill "$(cat "$PID")" 2>/dev/null; rm -f "$PID"
         n=$(wc -l < "$LOG" | tr -d ' '); bad=$(awk '$2!=200' "$LOG" | wc -l | tr -d ' ')
         echo "probe $2: 요청 $n · 비-200 $bad · 판 $(awk '{print $3}' "$LOG" | uniq | tr '\n' ' ')"
         [ "$bad" = 0 ] || awk '$2!=200' "$LOG" | head -5;;
esac
