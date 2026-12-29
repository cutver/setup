# Usage, Musl Runners & Integrity Verification

Detailed configuration options for `cutver/setup@v1`.

---

## Pinning a Version or SemVer Range

Pass `"latest"`, an exact SemVer version (a leading `v` is stripped automatically), a major/minor pin,
or a caret range:

| Format | Example | Matches |
| :--- | :--- | :--- |
| Latest stable release | `"latest"` | Highest non-prerelease release from `releases/latest` |
| Exact version | `"2.3.0"`, `"v2.3.0"` | Exact release `2.3.0` (skips the GitHub Releases API lookup) |
| Major pin | `"2"`, `"2.x"`, `"v2"` | Highest stable `2.y.z` release |
| Minor pin | `"2.3"`, `"2.3.x"` | Highest stable `2.3.z` release |
| Caret range | `"^2.3"`, `"^2.3.0"` | Highest stable release compatible under SemVer caret rules (`>=2.3.0 <3.0.0`, and strict `0.x` / `0.0.x` bounds) |

Ranges are resolved against `GET /repos/cutver/cutver/releases?per_page=100`, ignoring drafts and
prereleases. If no stable release matches or the spec is invalid, the step fails with an actionable error.

```yaml
- name: Setup Cutver 2.x
  uses: cutver/setup@v1
  with:
    version: "^2.3.0"
```

---

## Authenticating GitHub API Requests & Downloads

Pass `github-token` to authenticate version/range lookups, checksum fetches, and release archive downloads
(avoiding unauthenticated GitHub rate limits):

```yaml
- name: Setup Cutver CLI
  uses: cutver/setup@v1
  with:
    version: "2.x"
    github-token: ${{ secrets.GITHUB_TOKEN }}
```

---

## Plugin-Enabled Default & Binary Contents

`plugins` defaults to `"true"`, selecting `cutver-plugins-<version>-<slug>`. Every release from Cutver
`1.0.0` onward publishes only that archive; from Cutver `2.2.0` onward it contains both `cutver` and the
sibling `cutver-mcp` stdio server.

Set `plugins: "false"` only when installing a historical pre-1.0 lean release (`cutver-<version>-<slug>`)
pinned explicitly via `version`.

`cutver/setup` exports `cutver-path` and `cutver-mcp-path` (empty string when the release does not
include `cutver-mcp`) so downstream steps can invoke either binary explicitly.

### Restoring Configured Plugins

Set `restore-plugins: "true"` to run `cutver plugin restore` automatically after the binaries are added
to `PATH`. When `github-token` is non-empty, it is forwarded as `GITHUB_TOKEN` without mutating the
action process environment:

```yaml
- name: Setup Cutver CLI and restore plugins
  uses: cutver/setup@v1
  with:
    restore-plugins: "true"
    github-token: ${{ secrets.GITHUB_TOKEN }}
```

---

## Supported Platforms & Alpine / Musl Runners

`cutver/setup` detects OS, architecture, and Linux libc automatically across all 64-bit targets:

- **Linux glibc**: `linux-x86_64`, `linux-arm64` (with fallback to historical Rust target triples)
- **Linux musl (Alpine)**: `linux-musl-x86_64`, `linux-musl-arm64`
- **macOS**: `macos-x86_64` (Intel), `macos-arm64` (Apple Silicon)
- **Windows**: `windows-x86_64`, `windows-arm64`

On Linux, `libc: "auto"` inspects the running process itself (so a glibc runner with a musl cross-compiler
installed is never misidentified). Override explicitly when needed:

```yaml
- name: Setup Cutver CLI (force musl)
  uses: cutver/setup@v1
  with:
    libc: "musl"
```

`libc` is ignored on macOS and Windows; an unknown value fails the step.

---

## Integrity Verification (`SHA256SUMS`) & Tool Cache

By default (`verify-checksum: "true"`), `cutver/setup` downloads the release's `SHA256SUMS` file from
`releases/download/v<version>/`, computes the SHA-256 digest of the downloaded archive, and fails closed
with both digests if they disagree or if the entry is absent.

- **Cosign signature verification**: by default (`verify-signature: "false"`), only `SHA256SUMS` is
  checked. Set `verify-signature: "true"` to verify `SHA256SUMS` against `SHA256SUMS.bundle` using
  `cosign verify-blob` before parsing `SHA256SUMS` or extracting the archive. This requires `cosign`
  on `PATH` (for example, `sigstore/cosign-installer@v3`) and `verify-checksum: "true"`.
- **Tool-cache hits**: a cached version is trusted without re-downloading or re-verifying. Pass
  `cache: "false"` when a job requires strict re-verification on warm runners.
- **Historical opt-out**: set `verify-checksum: "false"` only for legacy releases published before
  `SHA256SUMS` existed.

```yaml
- name: Install Cosign
  uses: sigstore/cosign-installer@v3

- name: Setup Cutver CLI with Cosign verification
  uses: cutver/setup@v1
  with:
    cache: "false"
    verify-signature: "true"
```

---

## Related

- [Inputs & Outputs Reference](reference.md)
- [Workflow Recipes](workflows.md)
- [Back to README](../README.md)
