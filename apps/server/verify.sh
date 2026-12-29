#!/bin/bash
set -euo pipefail

repo_root=$(cd -P -- "$(dirname "${BASH_SOURCE[0]}")/../.." >/dev/null && pwd -P)
readonly repo_root
readonly builder_name=gtp-api-repro
readonly buildkit_image=moby/buildkit:v0.33.0@sha256:6c2fa84a6b61ccd72899dde4239f8d5717f05f9a8ca6f3cad185fb1a95a94de3
readonly turbo_version=2.5.8
readonly verify_image=gtp-api-verify
readonly public_paths=(
  package.json
  .yarnrc.yml
  tsconfig.base.json
  .dockerignore
  apps/server/package.json
  apps/server/tsconfig.json
  apps/server/tee.Dockerfile
  apps/server/verify.sh
  apps/server/src
  apps/server/scripts
  apps/server/assets
  shared/package.json
  shared/src
)

usage() {
  cat >&2 <<EOF
usage:
  $0 assemble <dest>                  (GTP only)
  $0 paths                            (GTP only)
  $0 setup-builder                    (CI only)
  $0 build <staging|production> <oci-path> [extra docker buildx args...]
  $0 check <expected-digest> <hostname>
EOF
  exit 2
}

# The published lockfile lists only the server's dependencies, at the versions the full lockfile resolves.
prune_lockfile() {
  local dest=$1 workspace
  workspace=$(mktemp -d)
  git -C "$repo_root" archive HEAD | tar -x -C "$workspace"
  printf '{"$schema":"https://turbo.build/schema.json","tasks":{}}\n' > "$workspace/turbo.json"
  (cd "$workspace" && npx -y "turbo@$turbo_version" prune @gtp/server --docker --out-dir out >/dev/null)
  cp -- "$workspace/out/yarn.lock" "$dest/yarn.lock"
  rm -rf -- "$workspace"
}

assemble_public_tree() {
  [ "$#" -eq 1 ] || usage
  local dest=$1
  mkdir -- "$dest"
  git -C "$repo_root" archive HEAD -- "${public_paths[@]}" | tar -x -C "$dest"
  prune_lockfile "$dest"
  git -C "$repo_root" show HEAD:.opensource/README.md > "$dest/README.md"
  git -C "$repo_root" show HEAD:.opensource/LICENSE > "$dest/LICENSE"
  printf '* -text\n' > "$dest/.gitattributes"
}

ensure_pinned_builder() {
  if ! docker buildx inspect "$builder_name" 2>/dev/null | grep -qF "image=\"$buildkit_image\""; then
    docker buildx rm "$builder_name" >/dev/null 2>&1 || true
    docker buildx create --name "$builder_name" --driver docker-container --driver-opt "image=$buildkit_image" >/dev/null
  fi
}

build_image() {
  [ "$#" -ge 2 ] || usage
  local mode=$1 oci_dest=$2
  shift 2
  case "$mode" in
    staging | production) ;;
    *) usage ;;
  esac

  chmod -R u=rwX,go=rX,a-s "${public_paths[@]/#/$repo_root/}" "$repo_root/yarn.lock"
  ensure_pinned_builder

  docker buildx build \
    --builder "$builder_name" \
    --provenance=false \
    --sbom=false \
    --platform linux/amd64 \
    --build-arg SOURCE_DATE_EPOCH=0 \
    --build-arg DEPLOYMENT_MODE="$mode" \
    --output "type=oci,dest=$oci_dest,rewrite-timestamp=true,oci-mediatypes=true,compression=gzip,compression-level=9,force-compression=true" \
    -f "$repo_root/apps/server/tee.Dockerfile" \
    "$@" \
    "$repo_root"

  tar -xOf "$oci_dest" index.json | jq -r '.manifests[0].digest'
}

check_attestation() {
  [ "$#" -eq 2 ] || usage
  local expected_digest=$1 hostname=$2
  ensure_pinned_builder

  docker buildx build \
    --builder "$builder_name" \
    --platform linux/amd64 \
    --target build \
    --load \
    --tag "$verify_image" \
    -f "$repo_root/apps/server/tee.Dockerfile" \
    "$repo_root"

  docker run --rm --workdir /app/apps/server "$verify_image" yarn tsx scripts/verify-tee.ts "$hostname" "$expected_digest"
}

[ "$#" -ge 1 ] || usage
cmd=$1
shift
case "$cmd" in
  assemble) assemble_public_tree "$@" ;;
  paths) printf '%s\n' "${public_paths[@]}" ;;
  setup-builder) ensure_pinned_builder ;;
  build) build_image "$@" ;;
  check) check_attestation "$@" ;;
  *) usage ;;
esac
