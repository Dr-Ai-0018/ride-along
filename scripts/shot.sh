#!/bin/sh
# SEQ=1 连截三帧小图，看跑起来的样子。
# HOURS="6 9.5" 同一画面换钟点接着拍。
# EV=1 开电车。
# BARE=1 藏起界面。
# 并行截图（先 pnpm build）。合计限 2 核。例：scripts/shot.sh menu city bridge station
W=$(cd "$(dirname "$0")/.." && pwd); C=$(awk "BEGIN{print ${CPUS:-2}/$#}"); P=; R=0
for v in "$@"; do timeout 100 docker run --rm --name "nc-shot-$v" --cpus="$C" --memory=1100m --network none ${SEQ:+-e SEQ=1} ${BARE:+-e BARE=1} ${EV:+-e EV=1} -e HOURS="$HOURS" -v "$W":/w --entrypoint node "${IMAGE:?先设 IMAGE，用带 Playwright 的镜像}" /w/scripts/shot.cjs "$v" & P="$P $!"; done
for p in $P; do wait "$p" || R=1; done; exit $R
