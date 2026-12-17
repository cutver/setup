# Workflow Recipes

Two canonical Cutver 2.x release topologies powered by `cutver/setup@v1`.

---

## 1. Rolling Release PRs (`cutver/release-pr@v1`)

Best for protected `main` branches where maintainers review manifest diffs and release notes inside a
single rolling PR before merging:

```yaml
name: Release PR

on:
  push:
    branches: [main]

permissions:
  contents: write
  pull-requests: write

jobs:
  release-pr:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with:
          fetch-depth: 0

      - uses: cutver/setup@v1

      - uses: cutver/release-pr@v1
        with:
          token: ${{ secrets.GITHUB_TOKEN }}
```

See [`cutver/release-pr`](https://github.com/cutver/release-pr) for GitHub App token and `[gates]` recipes.

---

## 2. Manual Two-Phase Release (`workflow_dispatch`)

Best for bot-driven on-demand releases using canonical Cutver 2.x CLI commands (`cutver release bump`
and `cutver release publish`):

```yaml
name: Release

on:
  workflow_dispatch:
    inputs:
      bump:
        description: "SemVer bump level"
        required: false
        default: "auto"
        type: choice
        options: [auto, patch, minor, major]
      dry_run:
        description: "Simulate without committing, pushing, or tagging"
        required: false
        default: false
        type: boolean

permissions:
  contents: write

concurrency:
  group: cutver-release
  cancel-in-progress: false

jobs:
  release:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with:
          fetch-depth: 0

      - name: Setup Git identity
        run: |
          git config --global user.name "cutver-release[bot]"
          git config --global user.email "cutver-release[bot]@users.noreply.github.com"

      - name: Setup Cutver CLI
        id: setup-cutver
        uses: cutver/setup@v1

      - name: Restore declared plugins
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
        run: cutver plugin restore

      - name: Validate configuration and changelog
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
        run: cutver doctor --check-changelog

      - name: Bump and defer publish
        id: cutver
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
        run: |
          args=(--defer-publish)
          if [ "${{ inputs.dry_run }}" = "true" ]; then args+=(--dry-run); fi
          cutver release bump "${{ inputs.bump || 'auto' }}" "${args[@]}"

      - name: Render release notes
        if: inputs.dry_run != true && steps.cutver.outputs.released == 'true'
        run: |
          cutver changelog latest --template .github/templates/cutver/RELEASE.md > "$RUNNER_TEMP/RELEASE_NOTES.md"

      - name: Publish the release
        if: inputs.dry_run != true && steps.cutver.outputs.released == 'true'
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
          GITHUB_REPOSITORY: ${{ github.repository }}
        run: |
          cat "$RUNNER_TEMP/RELEASE_NOTES.md" | cutver release publish \
            --tag "${{ steps.cutver.outputs.tag }}" \
            --commit "${{ steps.cutver.outputs.commit }}" \
            --notes-file -

      - name: Promote the draft release
        if: inputs.dry_run != true && steps.cutver.outputs.released == 'true'
        env:
          TAG: ${{ steps.cutver.outputs.tag }}
          GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
        run: gh release edit "$TAG" --draft=false --prerelease=false --latest=true
```

---

## Related

- [Usage, Musl & Integrity Verification](usage.md)
- [Inputs & Outputs Reference](reference.md)
- [Back to README](../README.md)
