<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/cutver-mark-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="assets/cutver-mark-light.svg">
  <img alt="Cutver logo: a geometric C monogram combined with an emerald green verified release checkmark, separated by an atomic 45-degree cut" src="assets/cutver-mark-dark.svg" width="84" height="84" />
</picture>

# cutver/setup

Official GitHub Action to download, verify (`SHA256SUMS`), cache, and add the [Cutver](https://github.com/cutver/cutver)
CLI (and sibling `cutver-mcp` binary from `v2.2.0+`) to `$PATH` on Linux, macOS, and Windows runners.

[![CI](https://github.com/cutver/setup/actions/workflows/ci.yml/badge.svg)](https://github.com/cutver/setup/actions/workflows/ci.yml)
[![Release](https://github.com/cutver/setup/actions/workflows/release.yml/badge.svg)](https://github.com/cutver/setup/actions/workflows/release.yml)
[![GitHub Release](https://img.shields.io/github/v/release/cutver/setup?logo=github&color=blue&style=flat-square)](https://github.com/cutver/setup/releases)
[![released with: cutver](https://img.shields.io/badge/released%20with-cutver-0969da?style=flat-square&logo=git&logoColor=white)](https://github.com/cutver/cutver)
[![Platforms](https://img.shields.io/badge/platforms-Linux%20%7C%20macOS%20%7C%20Windows-blue?style=flat-square)](docs/usage.md)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg?style=flat-square)](LICENSE)

<p align="center">
  <a href="#quickstart">Quickstart</a> •
  <a href="#why-it-is-built-this-way">Why this design</a> •
  <a href="#documentation">Docs</a>
</p>

</div>

## Quickstart

Install the latest plugin-enabled Cutver release (ships both `cutver` and `cutver-mcp` from `v2.2.0+`):

```yaml
steps:
  - uses: actions/checkout@v7
    with:
      fetch-depth: 0

  - name: Setup Cutver CLI
    uses: cutver/setup@v1

  - name: Verify installation
    run: |
      cutver --version
      cutver-mcp --version
```

> **Pinning by commit SHA:** When supply-chain reproducibility matters, pin `uses: cutver/setup@<40-char-sha>`
> instead of the floating `@v1` major tag.

---

## Why it is built this way

| Capability | How `cutver/setup` handles it |
| :--- | :--- |
| **Plugin-enabled by default** | Installs `cutver-plugins-<version>-<slug>` (`plugins: "true"` by default), matching every Cutver 1.0+ release archive and exposing both `cutver` and `cutver-mcp`. |
| **Fail-closed checksums** | Verifies every downloaded archive against the release's `SHA256SUMS` before extracting (`verify-checksum: "true"` by default) and fails loudly on mismatch or missing entry. |
| **Full 64-bit platform matrix** | Supports Linux glibc & musl (`x86_64`, `arm64`, with automatic process libc detection for Alpine), macOS (`x86_64`, `arm64`), and Windows (`x86_64`, `arm64`). |
| **Fast tool-cache integration** | Caches extracted binaries via `@actions/tool-cache` across steps (`cache: "false"` forces a fresh verified download). |
| **Standalone Node 24 bundle** | Bundled with `@vercel/ncc` into `dist/index.js` with zero runner package installs. |

---

## Documentation

| Area | Guides & References |
| :--- | :--- |
| **Configuration & Security** | [Usage, Musl & Integrity Verification](docs/usage.md) · [Inputs & Outputs Reference](docs/reference.md) |
| **CI/CD Workflows** | [Release & Release PR Workflow Recipes](docs/workflows.md) |
| **Cutver Ecosystem** | [Cutver Engine (`cutver/cutver`)](https://github.com/cutver/cutver) · [Release PR Action (`cutver/release-pr`)](https://github.com/cutver/release-pr) · [Agent Skills (`cutver/skills`)](https://github.com/cutver/skills) · [Machine Contract](https://github.com/cutver/cutver/blob/main/docs/internals/machine-contract.md) |

---

## License

MIT © [Cutver Authors](https://github.com/cutver/cutver) & [Row0902](https://github.com/Row0902)
