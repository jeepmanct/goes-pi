#!/bin/bash
# Retention for ~/goes/data (run from cron):
#   1. raw full-disk / mesoscale PNGs (+ .json headers) older than RAW_DAYS are deleted;
#      the rendered views (globe, regions, fog) are kept much longer
#   2. EMWIN graphics older than EMWIN_DAYS are deleted
#   3. EMWIN text older than EMWIN_DAYS is deleted unless its issuing office is in keep-offices.txt
#      and, when KEPT_TEXT_DAYS is set, the kept offices' text older than that, except the FOREVER offices
#   4. backstop: if the whole data dir reaches 800 GB, delete the oldest files until it is back under
#      (the backup/ folder of state archives is never deleted by this)
DATA=${GOES_DATA:-/home/pi/goes/data}
KEEP=${GOES_KEEP:-/home/pi/goes/keep-offices.txt}
RAW_DAYS=${RAW_DAYS:-180}
EMWIN_DAYS=${EMWIN_DAYS:-3}
KEPT_TEXT_DAYS=${KEPT_TEXT_DAYS:-14}     # 0 = keep the listed offices' text without an age limit
FOREVER=${FOREVER:-KOKX}                  # offices (A|B|C) whose text is kept past KEPT_TEXT_DAYS too
TRIGGER=${TRIGGER:-$((800*1000*1000*1000))}
LOCK=${GOES_LOCK:-/tmp/goes-prune.lock}
exec 9>"$LOCK"; flock -n 9 || exit 0

n_raw=0 n_emwin=0
for r in fd m1 m2; do
  if [ -d "$DATA/goes19/$r" ]; then
    c=$(find "$DATA/goes19/$r" -type f \( -name '*.png' -o -name '*.json' \) -mtime +"$RAW_DAYS" -print -delete | wc -l)
    n_raw=$((n_raw + c))
  fi
done

if [ -d "$DATA/emwin" ]; then
  n_emwin=$(find "$DATA/emwin" -type f ! -iname '*.txt' -mtime +"$EMWIN_DAYS" -print -delete | wc -l)
  # The office test runs on the name alone, before -mtime has to look at the file: most of the folder is kept text.
  offices() { grep -oE '^[A-Z]{4}\b' "$1" 2>/dev/null | paste -sd'|'; }
  text_of() { echo ".*/[AZ]_[A-Z]{4}[0-9]{2}($1)[0-9]{6}_[^/]*"; }
  keep=$(offices "$KEEP")
  if [ -n "$keep" ]; then      # an empty or unreadable list must not turn into "delete everything"
    c=$(find "$DATA/emwin" -regextype posix-extended -iname '*.txt' ! -regex "$(text_of "$keep")" \
        -type f -mtime +"$EMWIN_DAYS" -print -delete | wc -l)
    n_emwin=$((n_emwin + c))
    if [ "$KEPT_TEXT_DAYS" -gt 0 ]; then
      c=$(find "$DATA/emwin" -regextype posix-extended -iname '*.txt' ! -regex "$(text_of "$FOREVER")" \
          -type f -mtime +"$KEPT_TEXT_DAYS" -print -delete | wc -l)
      n_emwin=$((n_emwin + c))
    fi
  else
    logger -t goes-prune "no offices readable in $KEEP; EMWIN text left alone"
  fi
fi

[ $((n_raw + n_emwin)) -gt 0 ] && logger -t goes-prune "removed $n_raw raw scan files and $n_emwin EMWIN files (older than ${RAW_DAYS} d / ${EMWIN_DAYS} d)"

used=$(du -sb "$DATA" | cut -f1)
if [ "$used" -ge "$TRIGGER" ]; then
  find "$DATA" -path "$DATA/backup" -prune -o -type f -printf '%T@ %s %p\n' | sort -n | while read -r _ size path; do   # never the state backups
    [ "$used" -lt "$TRIGGER" ] && break
    rm -f -- "$path" && used=$((used - size))
  done
  logger -t goes-prune "size cap reached; pruned oldest files, now $((used/1000000000)) GB"
fi
find "$DATA" -mindepth 1 -type d -empty -delete
