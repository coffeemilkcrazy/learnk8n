#!/bin/sh
# Check that production grows when it is busy and shrinks when it is quiet.
#   ./shop/test-autoscaling.sh           traffic goes straight to the gateway
#   ./shop/test-autoscaling.sh web       traffic goes through the web page's service
# It takes about 5 minutes. Press Ctrl+C to stop early; the traffic is always removed.
set -eu

entry=${1:-gateway}
case $entry in
  gateway) busy="gateway menu";     idle="web orders" ;;
  web)     busy="web gateway menu"; idle="orders" ;;
  *) echo "Usage: $0 [gateway|web]"; exit 2 ;;
esac

dir=$(cd "$(dirname "$0")" && pwd)
# Always name the cluster, so this can never send traffic to the wrong one.
k() { kubectl --context "${CONTEXT:-kind-learn}" -n shop-production "$@"; }
load() { sed "s#http://gateway/#http://$entry/#" "$dir/load-test.yaml" | k "$@" -f - >/dev/null; }

# One line per autoscaler: name, current Pods, minimum Pods, CPU %.
snapshot() {
  k get hpa -o jsonpath='{range .items[*]}{.metadata.name} {.status.currentReplicas} {.spec.minReplicas} {.status.currentMetrics[0].resource.current.averageUtilization}{"\n"}{end}'
}
field() { echo "$now" | awk -v name="$1" -v n="$2" '$1 == name { print $n }'; }
show() {
  printf '%6ss' "$1"
  for s in web gateway menu orders; do
    cpu=$(field $s 4)
    printf '  %-16s' "$s $(field $s 2) (${cpu:-?}%)"
  done
  echo
}
# True when every service is at its minimum and has a CPU reading.
quiet() { echo "$now" | awk 'NF < 4 || $2 != $3 { bad = 1 } END { exit bad }'; }
wait_until_quiet() { # seconds to wait
  t=0
  while now=$(snapshot); ! quiet; do
    [ "$t" -lt "$1" ] || return 1
    [ "$2" = silent ] || show "$t"
    sleep 10; t=$((t + 10))
  done
}

echo "1. Checking that production is ready and quiet"
if [ -z "$(k get hpa -o name)" ]; then
  echo "   There are no autoscalers in shop-production. Finish step 5 of the tutorial first."; exit 1
fi
if ! wait_until_quiet 120 silent; then
  show 0
  echo "   Every service should be at its minimum, with a CPU reading."
  echo "   No CPU reading? Check metrics-server: kubectl -n kube-system get pods"; exit 1
fi
show 0

echo "2. Sending traffic to $entry. Columns show Pods and CPU; the target is 60%."
trap 'load delete --ignore-not-found --wait=false' EXIT
trap 'exit 130' INT TERM
load apply
peak=$now
t=0
while [ "$t" -lt 150 ]; do
  sleep 10; t=$((t + 10)); now=$(snapshot); show "$t"
  # Remember the highest number of Pods seen for each service.
  peak=$(printf '%s\n%s\n' "$peak" "$now" | awk '$2 > max[$1] { max[$1] = $2; min[$1] = $3 } END { for (s in max) print s, max[s], min[s] }')
done

echo "3. Stopping the traffic and waiting for the Pods to go away"
load delete --ignore-not-found
shrunk=yes
wait_until_quiet 300 print || shrunk=no
show "$t"

echo "4. Results"
failed=0
check() { # description, command...
  what=$1; shift
  if "$@"; then echo "   PASS  $what"; else echo "   FAIL  $what"; failed=1; fi
}
now=$peak
for s in $busy; do check "$s grew from $(field $s 3) to $(field $s 2) Pods" [ "$(field $s 2)" -gt "$(field $s 3)" ]; done
for s in $idle; do check "$s was idle and stayed at $(field $s 3) Pods (highest: $(field $s 2))" [ "$(field $s 2)" -eq "$(field $s 3)" ]; done
check "every service went back to its minimum" [ "$shrunk" = yes ]
exit $failed
