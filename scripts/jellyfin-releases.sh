#!/bin/bash
# Opens an issue for every new version of the Jellyfin server and of Jellyfin Desktop, and adds how Lounge's tests went.
# GitHub runs it every day, see .github/workflows/jellyfin-releases.yml.
#   jellyfin-releases.sh open              opens the issues that are missing
#   jellyfin-releases.sh untested          lists the server versions that still have to be tested, as JSON
#   jellyfin-releases.sh report 12.5 dir   adds the result to the issue. dir has the files "status" and "output" of the tests
# Needs gh, and GH_REPO and GH_TOKEN for it. SINCE leaves out everything older.
set -euo pipefail
since=${SINCE:-2026-12-25}
label='jellyfin release'
untested='jellyfin untested'

# The name, the repository, and any more labels.
open() {
  local name=$1 repo=$2 labels=$label${3:+,$3} known found version url early body
  known=$(gh issue list --label "$label" --state all --limit 1000 --json body --jq '.[].body')
  # Test versions are left out by their number, such as 12.0-rc7. GitHub's own mark for them is not enough:
  # Jellyfin Desktop 2.0.0 has it too.
  found=$(gh api "repos/$repo/releases?per_page=50" --jq '
    map(select((.draft | not) and .published_at >= "'"$since"'" and (.tag_name | test("^v?[0-9]+([.][0-9]+)+$"))))
    | reverse[] | [(.tag_name | ltrimstr("v")), .html_url, .prerelease] | @tsv')
  while IFS=$'\t' read -r version url early; do
    [ -n "$version" ] || continue
    # The link to the release says which one an issue is about, so its title can be changed.
    if grep -qF "($url)" <<<"$known"; then continue; fi
    body="$name $version is out. [Release notes]($url)"
    [ "$early" != true ] || body+=$'\n\nJellyfin marks it as a pre-release.'
    [ -z "${3:-}" ] || body+=$'\n\nLounge is tested with it as soon as its Docker image is there. The result is added here.'
    gh issue create --title "$name $version is out" --body "$body" --label "$labels" --assignee "${GH_REPO%%/*}"
    # GitHub takes a moment to list a new issue, and "untested" needs it there.
    for _ in {1..20}; do
      known=$(gh issue list --label "$label" --state all --limit 1000 --json body --jq '.[].body')
      if grep -qF "($url)" <<<"$known"; then break; fi
      sleep 3
    done
  done <<<"$found"
}

case "${1:-}" in
  open)
    for l in "$label" "$untested"; do
      gh label list --limit 200 --json name --jq '.[].name' | grep -xF "$l" >/dev/null || gh label create "$l" --color 00a4dc
    done
    open 'Jellyfin server' jellyfin/jellyfin "$untested"
    since=2025-12-01 open 'Jellyfin Desktop' jellyfin/jellyfin-desktop
    ;;
  untested)
    gh issue list --label "$untested" --state open --limit 100 --json body --jq '
      .[].body | capture("jellyfin/jellyfin/releases/tag/v?(?<version>[0-9]+([.][0-9]+)+)[)]").version' |
    while read -r version; do
      # The image can come hours after the release. Tomorrow is early enough then.
      if docker manifest inspect "jellyfin/jellyfin:$version" >/dev/null 2>&1; then
        echo "$version"
      else
        echo "There is no Docker image of $version yet." >&2
      fi
    done | jq --raw-input --slurp --compact-output 'split("\n") | map(select(. != "")) | unique'
    ;;
  report)
    version=$2
    status=$(cat "$3/status" 2>/dev/null || echo none)
    run="${GITHUB_SERVER_URL:-https://github.com}/$GH_REPO/actions/runs/${GITHUB_RUN_ID:-}"
    case $status in
      0) text="**Lounge works with Jellyfin $version.** All container tests pass. To test every change with it, put $version in \`build.yml\` and \`demo.sh\`." ;;
      none) text="**The tests with Jellyfin $version did not finish.**" ;;
      *) text="**Some tests fail with Jellyfin $version.** A test can also fail for another reason. To be sure, choose **Re-run failed jobs** in the run." ;;
    esac
    if [ -f "$3/output" ]; then
      # Playwright ends with a summary, which names the tests that failed. Without one, something went wrong before the tests.
      summary=$(sed -nE '/^  [0-9]+ (failed|flaky|interrupted|skipped|did not run|passed)/,$p' "$3/output")
      [ -n "$summary" ] || summary=$(tail -n 20 "$3/output")
      text+=$'\n\n```\n'$(head -n 60 <<<"$summary" | cut -c1-300)$'\n```'
    fi
    text+=$'\n\n'"[The run]($run)"
    # A second try has no label any more, so the issue is found by its link.
    gh issue list --label "$label" --state all --limit 1000 --json number,body --jq '
      .[] | select(.body | test("jellyfin/jellyfin/releases/tag/v?'"${version//./[.]}"'[)]")) | .number' |
      while read -r number; do
        gh issue comment "$number" --body "$text"
        gh issue edit "$number" --remove-label "$untested"
      done
    ;;
  *) echo "Use open, untested or report." >&2 && exit 2 ;;
esac
