# Inputs & Outputs Reference

Complete reference for every input and output declared in [`action.yml`](../action.yml).

---

## Inputs

| Input | Default | Description |
| :--- | :--- | :--- |
| `version` | `"latest"` | Target SemVer version of Cutver to install (e.g. `"2.2.0"` or `"latest"`). A leading `v` is stripped automatically. |
| `github-token` | `${{ github.token }}` | GitHub token used to authenticate API requests when resolving `"latest"`. |
| `cache` | `"true"` | Reuse the runner tool-cache (`"false"` forces a fresh download and checksum verification). |
| `plugins` | `"true"` | Install the plugin-enabled archive (`cutver-plugins-*`). Releases from Cutver `1.0.0` onward publish only that archive; set `"false"` only for older pinned lean releases. |
| `libc` | `"auto"` | Linux libc family selector (`"auto"` inspects the running process; `"gnu"` or `"musl"` force it). Ignored outside Linux. |
| `verify-checksum` | `"true"` | Verify the downloaded archive against the release `SHA256SUMS` before extracting; fails closed on mismatch or missing file. |

---

## Outputs

| Output | Example | Description |
| :--- | :--- | :--- |
| `installed-version` | `2.2.0` | Exact SemVer version of Cutver installed on the runner. |

---

## Related

- [Usage, Musl & Integrity Verification](usage.md)
- [Workflow Recipes](workflows.md)
- [Back to README](../README.md)
