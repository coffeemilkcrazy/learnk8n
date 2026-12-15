#!/bin/sh
# Build shop images and copy them into the kind cluster.
#   ./shop/build.sh 1.0.0         all four services
#   ./shop/build.sh 1.1.0 menu    only the menu service
set -eu
version=${1:?"Usage: $0 VERSION [SERVICE...]"}
shift
[ $# -gt 0 ] || set -- web gateway menu orders
cd "$(dirname "$0")/services"
for service in "$@"; do
  image="shop-$service:$version"
  docker build --provenance=false --build-arg SERVICE="$service" --build-arg VERSION="$version" -t "$image" .
  kind load docker-image "$image" --name "${CLUSTER:-learn}"
done
