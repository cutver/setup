/**
 * Pure SemVer parsing, matching, and range resolution for Cutver releases.
 *
 * Keeps zero runtime dependencies so version range resolution can be tested
 * deterministically without network access or a GitHub Actions runner.
 */

export interface SemVer {
    readonly major: number;
    readonly minor: number;
    readonly patch: number;
    readonly raw: string;
}

export interface GitHubRelease {
    readonly tag_name: string;
    readonly draft?: boolean;
    readonly prerelease?: boolean;
}

export interface ResolvedRelease {
    readonly version: string;
    readonly tag: string;
}

export type VersionSpec =
    | { readonly kind: 'latest' }
    | { readonly kind: 'exact'; readonly version: string; readonly tag?: string }
    | { readonly kind: 'major'; readonly major: number }
    | { readonly kind: 'minor'; readonly major: number; readonly minor: number }
    | { readonly kind: 'caret'; readonly major: number; readonly minor: number; readonly patch: number | undefined };

const SUPPORTED_FORMATS = '"latest", exact (e.g. "2.3.0", "v2.3.0", "cutver-v2.5.0-rc.1"), major ("2", "2.x", "v2"), minor ("2.3", "2.3.x"), or caret ("^2.3", "^2.3.0")';

const NAMESPACE_PREFIX_PATTERN = /^(?:[a-z0-9][a-z0-9_-]*-)?v/i;
const STABLE_SEMVER_PATTERN = /^(?:[a-z0-9][a-z0-9_-]*-)?v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/i;
const EXACT_SEMVER_PATTERN = /^([a-z0-9][a-z0-9_-]*-)?v?((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?)$/i;
const MAJOR_SPEC_PATTERN = /^v?(0|[1-9]\d*)(?:\.x)?$/i;
const MINOR_SPEC_PATTERN = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)(?:\.x)?$/i;
const CARET_SPEC_PATTERN = /^\^v?(0|[1-9]\d*)\.(0|[1-9]\d*)(?:\.(0|[1-9]\d*))?$/i;

/** Strips an optional `<package>-v` or `v` tag prefix to recover bare SemVer. */
export function stripTagPrefix(tag: string): string {
    return tag.trim().replace(NAMESPACE_PREFIX_PATTERN, '');
}

/** Parses a stable `MAJOR.MINOR.PATCH` release tag (with optional `<pkg>-v` or `v` prefix). */
export function parseSemVer(raw: string): SemVer | undefined {
    const trimmed = raw.trim();
    const match = STABLE_SEMVER_PATTERN.exec(trimmed);
    if (!match) {
        return undefined;
    }

    const major = Number(match[1]);
    const minor = Number(match[2]);
    const patch = Number(match[3]);
    return {
        major,
        minor,
        patch,
        raw: `${major}.${minor}.${patch}`
    };
}

/** Compares two parsed stable SemVer values in ascending order. */
export function compareSemVer(a: SemVer, b: SemVer): number {
    if (a.major !== b.major) {
        return a.major - b.major;
    }
    if (a.minor !== b.minor) {
        return a.minor - b.minor;
    }
    return a.patch - b.patch;
}

/** Parses the caller-supplied `version` input into a normalized specification. */
export function parseVersionSpec(raw: string): VersionSpec {
    const trimmed = raw.trim();
    if (trimmed === '' || trimmed.toLowerCase() === 'latest') {
        return { kind: 'latest' };
    }

    const exactMatch = EXACT_SEMVER_PATTERN.exec(trimmed);
    if (exactMatch && exactMatch[2] !== undefined) {
        return exactMatch[1] !== undefined
            ? { kind: 'exact', version: exactMatch[2], tag: trimmed }
            : { kind: 'exact', version: exactMatch[2] };
    }

    const majorMatch = MAJOR_SPEC_PATTERN.exec(trimmed);
    if (majorMatch && majorMatch[1] !== undefined) {
        return { kind: 'major', major: Number(majorMatch[1]) };
    }

    const minorMatch = MINOR_SPEC_PATTERN.exec(trimmed);
    if (minorMatch && minorMatch[1] !== undefined && minorMatch[2] !== undefined) {
        return { kind: 'minor', major: Number(minorMatch[1]), minor: Number(minorMatch[2]) };
    }

    const caretMatch = CARET_SPEC_PATTERN.exec(trimmed);
    if (caretMatch && caretMatch[1] !== undefined && caretMatch[2] !== undefined) {
        return {
            kind: 'caret',
            major: Number(caretMatch[1]),
            minor: Number(caretMatch[2]),
            patch: caretMatch[3] !== undefined ? Number(caretMatch[3]) : undefined
        };
    }

    throw new Error(`Invalid version spec "${trimmed}". Supported formats: ${SUPPORTED_FORMATS}.`);
}

/** Returns whether a stable release version satisfies the given range spec. */
export function matchesVersionSpec(version: SemVer, spec: VersionSpec): boolean {
    switch (spec.kind) {
        case 'latest':
            return true;
        case 'exact':
            return version.raw === spec.version;
        case 'major':
            return version.major === spec.major;
        case 'minor':
            return version.major === spec.major && version.minor === spec.minor;
        case 'caret':
            return matchesCaret(version, spec.major, spec.minor, spec.patch);
    }
}

/**
 * Selects the highest stable SemVer release entry matching `spec`, preserving
 * the exact GitHub `tag_name`.
 */
export function selectMatchingReleaseEntry(
    releases: readonly GitHubRelease[],
    spec: VersionSpec
): ResolvedRelease | undefined {
    let best: { parsed: SemVer; tag: string } | undefined;

    for (const release of releases) {
        if (release.draft || release.prerelease) {
            continue;
        }

        const parsed = parseSemVer(release.tag_name);
        if (!parsed || !matchesVersionSpec(parsed, spec)) {
            continue;
        }

        if (!best || compareSemVer(parsed, best.parsed) > 0) {
            best = { parsed, tag: release.tag_name.trim() };
        }
    }

    return best ? { version: best.parsed.raw, tag: best.tag } : undefined;
}

/**
 * Selects the highest stable SemVer version matching `spec`, ignoring drafts,
 * prereleases, and non-SemVer tags.
 */
export function selectMatchingRelease(releases: readonly GitHubRelease[], spec: VersionSpec): string | undefined {
    return selectMatchingReleaseEntry(releases, spec)?.version;
}

/** Formats the `Authorization` header value for GitHub requests, if a token is set. */
export function buildAuthHeader(token?: string): string | undefined {
    const trimmed = token?.trim();
    return trimmed ? `token ${trimmed}` : undefined;
}

/** Builds HTTP headers for GitHub API and release asset requests. */
export function buildGitHubHeaders(token?: string, bypassCache = false): Record<string, string> {
    const headers: Record<string, string> = {
        'User-Agent': 'setup-cutver-action',
        Accept: 'application/vnd.github+json'
    };

    const auth = buildAuthHeader(token);
    if (auth) {
        headers['Authorization'] = auth;
    }

    if (bypassCache) {
        headers['Cache-Control'] = 'no-cache';
        headers['Pragma'] = 'no-cache';
    }

    return headers;
}

function matchesCaret(version: SemVer, major: number, minor: number, patch: number | undefined): boolean {
    const lower: SemVer = { major, minor, patch: patch ?? 0, raw: '' };
    if (compareSemVer(version, lower) < 0) {
        return false;
    }

    if (major > 0) {
        return version.major === major;
    }

    if (minor > 0 || patch === undefined) {
        return version.major === 0 && version.minor === minor;
    }

    return version.major === 0 && version.minor === 0 && version.patch === patch;
}
