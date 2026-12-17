# Usage, Musl Runners & Integrity Verification

Detailed configuration options for `cutver/setup@v1`.

---

## Pinning a Specific Version

Pass a bare SemVer string (a leading `v` is stripped automatically):

```yaml
- name: Setup Cutver 2.2.0
  uses: cutver/setup@v1
  with:
    version: "2.2.0"
```

---

## Authenticating GitHub API Requests

When resolving `version: "latest"`, pass `github-token` to avoid unauthenticated GitHub API rate limits:

```yaml
- name: Setup Cutver CLI
  uses: cutver/setup@v1
  with:
    version: "latest"
    github-token: ${{ secrets.GITHUB_TOKEN }}
```

---

## Plugin-Enabled Default & Binary Contents

`plugins` defaults to `"true"`, selecting `cutver-plugins-<version>-<slug>`. Every release from Cutver
`1.0.0` onward publishes only that archive; from Cutver `2.2.0` onward it contains both `cutver` and the
sibling `cutver-mcp` stdio server.

Set `plugins: "false"` only when installing a historical pre-1.0 lean release (`cutver-<version>-<slug>`)
pinned explicitly via `version`.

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

- **Cosign scope**: `cutver/setup` verifies `SHA256SUMS`, not the Cosign signature (`SHA256SUMS.bundle`).
  Verify the Cosign bundle separately if your threat model requires signature verification.
- **Tool-cache hits**: a cached version is trusted without re-downloading or re-hashing. Pass
  `cache: "false"` when a job requires a fresh verified download.
- **Historical opt-out**: set `verify-checksum: "false"` only for legacy releases published before
  `SHA256SUMS` existed.

---

## Related

- [Inputs & Outputs Reference](reference.md)
- [Workflow Recipes](workflows.md)
- [Back to README](../README.md)
