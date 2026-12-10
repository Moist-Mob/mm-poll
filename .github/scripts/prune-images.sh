#!/usr/bin/env bash
# Deletes old versions of an image from GHCR. Shared by every repo that publishes one
# (copied with templates/build.yml; moist-ops' workflows run this file).
#
#   IMAGE=ghcr.io/<owner>/<name> PRUNE_KEEP=3 [PRUNE_DRY_RUN=true] GH_TOKEN=... prune-images.sh
#
# Kept:
#   - what `stable` and `dev` point to;
#   - the newest PRUNE_KEEP release (YYYYMMDD-sha7) and dev (dev-sha7) images;
#   - anything younger than 30 minutes: a run in progress may still need it;
#   - what a kept image is made of. A publish is five versions: the tagged image index, its
#     platform manifest and provenance attestation (untagged), and cosign's signature: a
#     `sha256-<index digest>` tag (GHCR has no referrers API) whose index holds the sigstore
#     bundle (untagged).
# Everything else is deleted, untagged leftovers included.
#
# PRUNE_KEEP=0 keeps nothing but the young: for test images. PRUNE_DRY_RUN=true lists what
# would go and deletes nothing. GH_TOKEN needs packages: read (and write, to delete). The
# result is appended to GITHUB_STEP_SUMMARY when set, else printed.
set -euo pipefail

: "${IMAGE:?} ${PRUNE_KEEP:?} ${GH_TOKEN:?}"
dry_run=${PRUNE_DRY_RUN:-false}
summary=${GITHUB_STEP_SUMMARY:-/dev/stdout}
pkg=${IMAGE#ghcr.io/} # owner/name
api="/orgs/${pkg%%/*}/packages/container/${pkg#*/}/versions"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# Every version of the package: id, digest (.name), tags, created_at.
gh api --paginate "$api?per_page=100" | jq -s add >"$work/versions"

bearer=$(curl -fsS -u "x:$GH_TOKEN" "https://ghcr.io/token?scope=repository:$pkg:pull" | jq -r .token)

# children <digest>: the digests an index lists (none for a plain manifest).
children() {
  curl -fsS -H "Authorization: Bearer $bearer" \
    -H "Accept: application/vnd.oci.image.index.v1+json,application/vnd.oci.image.manifest.v1+json" \
    -H "Accept: application/vnd.docker.distribution.manifest.list.v2+json,application/vnd.docker.distribution.manifest.v2+json" \
    "https://ghcr.io/v2/$pkg/manifests/$1" | jq -r '.manifests[]?.digest'
}

# 1. The images to keep, by their tags and age.
cutoff=$(date -u -d '30 minutes ago' +%Y-%m-%dT%H:%M:%SZ)
jq -r --argjson n "$PRUNE_KEEP" --arg cutoff "$cutoff" '
  def tags: .metadata.container.tags;
  def newest($re): [.[] | select(any(tags[]; test($re)))] | sort_by(.created_at) | reverse | .[:$n][];
  (if $n > 0 then
     (.[] | select(any(tags[]; . == "stable" or . == "dev"))),
     newest("^[0-9]{8}-[0-9a-f]{7}$"),
     newest("^dev-[0-9a-f]{7}$")
   else empty end),
  (.[] | select(.created_at > $cutoff))
  | .name' "$work/versions" | sort -u >"$work/keep"

# 2. Their parts.
while read -r digest; do
  children "$digest"
done <"$work/keep" >"$work/parts"
sort -u "$work/keep" "$work/parts" -o "$work/keep"

# 3. Their signatures, and the signatures' parts.
jq -r '.[] | .name as $digest | .metadata.container.tags[]
       | select(test("^sha256-[0-9a-f]{64}")) | [$digest, "sha256:" + .[7:71]] | @tsv' "$work/versions" |
  while IFS=$'\t' read -r signature subject; do
    if grep -qx "$subject" "$work/keep"; then
      echo "$signature"
      children "$signature"
    fi
  done >"$work/signatures"
sort -u "$work/keep" "$work/signatures" -o "$work/keep"

# 4. Everything else goes.
jq -r --rawfile keep "$work/keep" '($keep | split("\n")) as $kept
  | .[] | select(.name as $d | any($kept[]; . == $d) | not)
  | [.id, .name[7:19], (.metadata.container.tags | join(","))] | @tsv' "$work/versions" >"$work/delete"

note=""
[ "$dry_run" = true ] && note=" (dry run: nothing deleted)"
{
  echo "### $IMAGE: $(wc -l <"$work/keep") versions kept, $(wc -l <"$work/delete") to delete$note"
  awk -F'\t' '{ printf "- `%s` %s\n", $2, $3 }' "$work/delete"
} >>"$summary"

if [ "$dry_run" != true ]; then
  while IFS=$'\t' read -r id _; do
    gh api -X DELETE "$api/$id" >/dev/null
  done <"$work/delete"
fi
