# Changelog

All notable changes to this project will be documented in this file.
Format based on [Keep a Changelog](https://keepachangelog.com).

## [v1.6.0] - 2026-12-31
### 🚀 Features & Enhancements
- **version**: support namespaced package release tags in [#23](https://github.com/cutver/setup/pull/23) ([6d57954](https://github.com/cutver/setup/commit/6d579545b384a09ed7fa2f6221a05b323846df45)) by @Row0902

### 👥 Contributors
- @Row0902


---
**Full Changelog**: https://github.com/cutver/setup/compare/v1.5.0...v1.6.0 • *CI Build #9*
## [v1.5.0] - 2026-12-30
### 🚀 Features & Enhancements
- **security**: add opt-in Cosign bundle verification for SHA256SUMS in [#21](https://github.com/cutver/setup/pull/21) ([a076aba](https://github.com/cutver/setup/commit/a076aba5f18989a57665b4ac343dd2c5f20f8fdc)) by @Row0902
- **setup**: add restore-plugins input and binary path outputs in [#20](https://github.com/cutver/setup/pull/20) ([fcb3d77](https://github.com/cutver/setup/commit/fcb3d7715298c2ed7956ad5409cbfed2b45080bc)) by @Row0902
- **version**: support SemVer ranges, authenticated downloads, and English logs in [#19](https://github.com/cutver/setup/pull/19) ([66eb35a](https://github.com/cutver/setup/commit/66eb35abfa2de287791da393a8d273d25a56448b)) by @Row0902

### 📚 Documentation
- **release**: add v1.5.0 release notes and compatibility declaration in [#22](https://github.com/cutver/setup/pull/22) ([3e8ccb4](https://github.com/cutver/setup/commit/3e8ccb407c69547f0ba72ca53d273dbedc434c44)) by @Row0902
- **brand**: align README mark and badges with Larimar palette in [#14](https://github.com/cutver/setup/pull/14) ([fa1d0fd](https://github.com/cutver/setup/commit/fa1d0fdff558f2c070b4da6cb54040a567b38e2e)) by @Row0902

### 👥 Contributors
- @Row0902


---
**Full Changelog**: https://github.com/cutver/setup/compare/v1.4.2...v1.5.0 • *CI Build #7*
## [v1.4.2] - 2026-12-17
### 📚 Documentation
- **setup**: align README facade, cutver.toml, and release workflow with Cutver 2.2 ([325c2b5](https://github.com/cutver/setup/commit/325c2b55da780ec70d47c6b9c361f50610b23370)) by @Row0902

### 🛠️ Maintenance & Dependencies
- **release-pr**: enable rolling Release PR workflow via cutver/release-pr@v1 ([6d9c02b](https://github.com/cutver/setup/commit/6d9c02ba1edc1610a4222e9cea8ca82ac92a925f)) by @Row0902

### 👥 Contributors
- @Row0902


---
**Full Changelog**: https://github.com/cutver/setup/compare/v1.4.1...v1.4.2 • *CI Build #1*
## [v1.4.1] - 2026-12-06
### 🐛 Bug Fixes
- the input description named a version that never ships ([6ffeadb](https://github.com/cutver/setup/commit/6ffeadbad08ff45417370b9e484af85ab5d525be)) by @Row0902

### 👥 Contributors
- @Row0902


---
**Full Changelog**: https://github.com/cutver/setup/compare/v1.4.0...v1.4.1 • *CI Build #15*
## [v1.4.0] - 2026-12-06
### 🚀 Features & Enhancements
- install the plugin-enabled archive by default ([70ed754](https://github.com/cutver/setup/commit/70ed7547d95449e2724dd1b9324788eae51b5acd)) by @Row0902

### 🛠️ Maintenance & Dependencies
- **release**: declare compatibility for 1.4.0 ([e29a758](https://github.com/cutver/setup/commit/e29a7580b479c96b17a8650b881d7b6663c06e1a)) by @Row0902

### 👥 Contributors
- @Row0902


---
**Full Changelog**: https://github.com/cutver/setup/compare/v1.3.0...v1.4.0 • *CI Build #14*
## [v1.3.0] - 2026-11-26
### 🚀 Features & Enhancements
- install musl builds when the runner is musl-linked in [#9](https://github.com/cutver/setup/pull/9) ([66ba3e0](https://github.com/cutver/setup/commit/66ba3e0ef5b1ea5476e7ba0255f1fee93000ccfd)) by @Row0902
- verify the downloaded archive against SHA256SUMS ([f5750f1](https://github.com/cutver/setup/commit/f5750f14d73e8b98fd94227ea1ef631493504616)) by @Row0902

### 📚 Documentation
- declare 1.3.0 compatible with 1.x consumers in [#12](https://github.com/cutver/setup/pull/12) ([82b803b](https://github.com/cutver/setup/commit/82b803b069064d3c4de33ea40e880e5d69c658ab)) by @Row0902

### 🛠️ Maintenance & Dependencies
- let the doctor gate be dispatched by hand in [#11](https://github.com/cutver/setup/pull/11) ([be8d422](https://github.com/cutver/setup/commit/be8d422dd2a6f8eab06672ca295c249317336c5a)) by @Row0902
- cut a release with cutver itself, not with cutver/release in [#10](https://github.com/cutver/setup/pull/10) ([0f2473b](https://github.com/cutver/setup/commit/0f2473b6fbe53c6c08df1dbeda3066898e1c2916)) by @Row0902

### 👥 Contributors
- @Row0902


---
**Full Changelog**: https://github.com/cutver/setup/compare/v1.2.0...v1.3.0 • *CI Build #12*
## [v1.2.0] - 2026-11-11
### 🚀 Features & Enhancements
- add plugins input to install plugin-enabled cutver variant in [#8](https://github.com/cutver/setup/pull/8) ([5b78050](https://github.com/cutver/setup/commit/5b78050910b72cd1b15241783c6398c5864ac964)) by @Row0902

### 🛠️ Maintenance & Dependencies
- authenticate release workflow using cutver-release[bot] in [#7](https://github.com/cutver/setup/pull/7) ([a963825](https://github.com/cutver/setup/commit/a9638254bfaf80d868ad2df7e298563f071c3931)) by @Row0902
- convert release workflow to on-demand workflow_dispatch and add CI check in [#5](https://github.com/cutver/setup/pull/5) ([ce2167e](https://github.com/cutver/setup/commit/ce2167eb2ad242f586b6d841e9915d8845b09319)) by @Row0902

### 🛠️ Maintenance & Dependencies
- adopt modern release template, native floating major tags, and action outputs in [#6](https://github.com/cutver/setup/pull/6) ([3f67a22](https://github.com/cutver/setup/commit/3f67a22a7dfac093914bb98d4be678a2a69032cd)) by @Row0902

### 👥 Contributors
- @Row0902


---
**Full Changelog**: https://github.com/cutver/setup/compare/v1.1.0...v1.2.0 • *CI Build #10*
## [v1.1.0] - 2026-10-05

**✨ What's Changed in v1.1.0**

### 🚀 Features & Enhancements
- expand 64-bit matrix, dual-slug resolver with legacy fallback, and cache invalidation in [#4](https://github.com/cutver/setup/pull/4) ([39fd6f1](https://github.com/cutver/setup/commit/39fd6f1d70c3b6cc8a8256d61bced59cfcfc8647)) by @Row0902

### 👥 Contributors
- @Row0902

---
**Full Diff**: https://github.com/cutver/setup/compare/v1.0.4...v1.1.0
## [v1.0.4] - 2026-09-26

**✨ What's Changed in v1.0.4**

### 📚 Documentation
- **readme**: add comprehensive documentation, inputs, outputs, and examples (#2)

### 👥 Contributors
- @Row0902

---
**Full Diff**: https://github.com/cutver/setup/compare/v1.0.3...v1.0.4
## [v1.0.3] - 2026-09-26

**✨ What's Changed in v1.0.3**

### 🐛 Bug Fixes
- **installer**: use cutver organization as upstream and return resolved version (#1)

### 👥 Contributors
- @Row0902

---
**Full Diff**: https://github.com/cutver/setup/compare/v1.0.2...v1.0.3
## [v1.0.2] - 2026-09-25

**✨ What's Changed in v1.0.2**

### 🧰 Maintenance & Dependencies
- automate floating major tags and prune local tags before release

### 👥 Contributors
- @Row0902

---
**Full Diff**: https://github.com/cutver/setup/compare/v1.0.1...v1.0.2
## [v1.0.1] - 2026-09-25

**✨ What's Changed in v1.0.1**

### 🧰 Maintenance & Dependencies
- use cutver/release@v1 and disable check-changelog for floating tags
- use official cutver/release@v1 action
- use official cutver/release@v1 action

### 👥 Contributors
- @Row0902

---
**Full Diff**: https://github.com/cutver/setup/compare/v1.0.0...v1.0.1
## [v1.0.0] - 2026-09-25

**✨ What's Changed in v1.0.0**

### ⚠️ Breaking Changes
- initial implementation of setup action

### 👥 Contributors
- @Row0902
## [Unreleased]
