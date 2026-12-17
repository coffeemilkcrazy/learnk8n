#!/bin/sh
# Build shop images for Google Cloud and push them to your registry.
#   ./shop/push-gcp.sh 1.0.0 web gateway orders
#   ./shop/push-gcp.sh 1.1.0 menu
# Needs PROJECT_ID and REGION to be set.
set -eu
: "${PROJECT_ID:?Set it first: export PROJECT_ID=your-project-id}"
: "${REGION:?Set it first: export REGION=us-central1}"
version=${1:?"Usage: $0 VERSION [SERVICE...]"}
shift
[ $# -gt 0 ] || set -- web gateway menu orders
cd "$(dirname "$0")/services"
for service in "$@"; do
  image="$REGION-docker.pkg.dev/$PROJECT_ID/shop/shop-$service:$version"
  # An Apple silicon Mac builds arm64 by default. These cloud machines need amd64.
  docker build --platform linux/amd64 --provenance=false \
    --build-arg SERVICE="$service" --build-arg VERSION="$version" -t "$image" .
  docker push "$image"
done
