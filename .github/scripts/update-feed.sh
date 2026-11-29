#!/usr/bin/env bash
# Points update feeds to a published release, if it is newer than what they offer.
# Usage: update-feed.sh <release tag> <channel>...   (channels: stable, beta)
# Needs GH_TOKEN and GH_REPO. The feeds are stable.json and beta.json on the `updater` release.
set -euo pipefail
tag="$1"
shift
here="$(cd "$(dirname "$0")" && pwd)"
work="$(mktemp -d)"

gh release download "$tag" --pattern latest.json --dir "$work/new"
version=$(jq -r .version "$work/new/latest.json")
# Assets of a draft release get API addresses ending in an asset id: point each download to its file
# name on the published tag instead.
gh api "repos/$GH_REPO/releases/tags/$tag" --jq '[.assets[] | {key: (.id | tostring), value: .name}] | from_entries' > "$work/names.json"
jq --arg base "https://github.com/$GH_REPO/releases/download/$tag/" --slurpfile names "$work/names.json" \
  '.platforms |= map_values(.url |= ((split("/") | last) as $last | $base + ($names[0][$last] // $last)))' \
  "$work/new/latest.json" > "$work/fixed.json"
mv "$work/fixed.json" "$work/new/latest.json"

if ! gh release view updater > /dev/null 2>&1; then
  gh release create updater --prerelease --latest=false --title "Update feed" \
    --notes "Read by Katadacho to find new versions. Do not delete." --target "${GITHUB_SHA:-main}"
fi

for channel in "$@"; do
  current="0.0.0"
  if gh release download updater --pattern "$channel.json" --dir "$work/old" --clobber 2> /dev/null; then
    current=$(jq -r .version "$work/old/$channel.json")
  fi
  if node "$here/is-newer.mjs" "$version" "$current"; then
    cp "$work/new/latest.json" "$work/$channel.json"
    gh release upload updater "$work/$channel.json" --clobber
    echo "$channel: $current -> $version"
  else
    echo "$channel: stays on $current ($version is not newer)"
  fi
done
