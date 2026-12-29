# Inputs & Outputs Reference

Complete reference for every input and output declared in [`action.yml`](../action.yml).

---

## Inputs

| Input | Default | Description |
| :--- | :--- | :--- |
| `version` | `"latest"` | Target version or SemVer range to install: `"latest"`, exact (`"2.3.0"`, `"v2.3.0"`), major (`"2"`, `"2.x"`, `"v2"`), minor (`"2.3"`, `"2.3.x"`), or caret (`"^2.3"`, `"^2.3.0"`). Drafts and prereleases are ignored for range resolution. |
| `github-token` | `${{ github.token }}` | GitHub token used to authenticate API requests, checksum fetches, and release archive downloads. |
| `cache` | `"true"` | Reuse the runner tool-cache (`"false"` forces a fresh download and checksum verification). |
| `plugins` | `"true"` | Install the plugin-enabled archive (`cutver-plugins-*`). Releases from Cutver `1.0.0` onward publish only that archive; set `"false"` only for older pinned lean releases. |
| `libc` | `"auto"` | Linux libc family selector (`"auto"` inspects the running process; `"gnu"` or `"musl"` force it). Ignored outside Linux. |
| `verify-checksum` | `"true"` | Verify the downloaded archive against the release `SHA256SUMS` before extracting; fails closed on mismatch or missing file. |
| `verify-signature` | `"false"` | Verify `SHA256SUMS` against the release `SHA256SUMS.bundle` using `cosign verify-blob` (requires `cosign` on `PATH`, e.g. `sigstore/cosign-installer@v3`, and `verify-checksum: "true"`). Pass `cache: "false"` to force re-verification on warm runners. |
| `restore-plugins` | `"false"` | Run `cutver plugin restore` after adding the binaries to `PATH`, forwarding a non-empty `github-token` as `GITHUB_TOKEN`. |

---

## Outputs

| Output | Example | Description |
| :--- | :--- | :--- |
| `installed-version` | `2.2.0` | Exact SemVer version of Cutver installed on the runner. |
| `cutver-path` | `/opt/hostedtoolcache/cutver-plugins/2.2.0/x64/cutver` | Absolute path to the installed `cutver` executable. |
| `cutver-mcp-path` | `/opt/hostedtoolcache/cutver-plugins/2.2.0/x64/cutver-mcp` | Absolute path to the installed `cutver-mcp` executable, or an empty string when absent on older releases. |

---

## Related

- [Usage, Musl & Integrity Verification](usage.md)
- [Workflow Recipes](workflows.md)
- [Back to README](../README.md)
