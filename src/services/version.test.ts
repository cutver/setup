import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
    buildAuthHeader,
    buildGitHubHeaders,
    compareSemVer,
    matchesVersionSpec,
    parseSemVer,
    parseVersionSpec,
    selectMatchingRelease,
    type GitHubRelease
} from '#services/version';
import { CutverInstaller } from '#services/installer';
import type { IPlatformStrategy } from '../types/platform';

function release(tag: string, options: { draft?: boolean; prerelease?: boolean } = {}): GitHubRelease {
    return {
        tag_name: tag,
        draft: options.draft ?? false,
        prerelease: options.prerelease ?? false
    };
}

describe('parseSemVer', () => {
    it('parses bare and v-prefixed stable versions', () => {
        assert.deepEqual(parseSemVer('2.3.0'), { major: 2, minor: 3, patch: 0, raw: '2.3.0' });
        assert.deepEqual(parseSemVer('v1.12.4'), { major: 1, minor: 12, patch: 4, raw: '1.12.4' });
        assert.deepEqual(parseSemVer(' V0.5.1 '), { major: 0, minor: 5, patch: 1, raw: '0.5.1' });
    });

    it('returns undefined for prereleases, malformed tags, or leading zeros', () => {
        assert.equal(parseSemVer('2.3.0-alpha.1'), undefined);
        assert.equal(parseSemVer('2.3'), undefined);
        assert.equal(parseSemVer('02.3.0'), undefined);
        assert.equal(parseSemVer('nightly'), undefined);
        assert.equal(parseSemVer(''), undefined);
    });
});

describe('compareSemVer', () => {
    it('orders by major, then minor, then patch', () => {
        const a = parseSemVer('1.9.9')!;
        const b = parseSemVer('2.0.0')!;
        const c = parseSemVer('2.3.0')!;
        const d = parseSemVer('2.3.1')!;

        assert.ok(compareSemVer(a, b) < 0);
        assert.ok(compareSemVer(b, c) < 0);
        assert.ok(compareSemVer(c, d) < 0);
        assert.equal(compareSemVer(c, parseSemVer('2.3.0')!), 0);
        assert.ok(compareSemVer(d, c) > 0);
    });
});

describe('parseVersionSpec', () => {
    it('treats empty string and latest (case-insensitive) as latest', () => {
        assert.deepEqual(parseVersionSpec(''), { kind: 'latest' });
        assert.deepEqual(parseVersionSpec('   '), { kind: 'latest' });
        assert.deepEqual(parseVersionSpec('latest'), { kind: 'latest' });
        assert.deepEqual(parseVersionSpec(' LATEST '), { kind: 'latest' });
    });

    it('parses exact versions with or without v prefix', () => {
        assert.deepEqual(parseVersionSpec('2.3.0'), { kind: 'exact', version: '2.3.0' });
        assert.deepEqual(parseVersionSpec('v2.3.0'), { kind: 'exact', version: '2.3.0' });
        assert.deepEqual(parseVersionSpec('v0.22.0-alpha.1'), { kind: 'exact', version: '0.22.0-alpha.1' });
        assert.deepEqual(parseVersionSpec('2.3.0+build.4'), { kind: 'exact', version: '2.3.0+build.4' });
    });

    it('parses major pins (2, 2.x, v2, v2.x)', () => {
        assert.deepEqual(parseVersionSpec('2'), { kind: 'major', major: 2 });
        assert.deepEqual(parseVersionSpec('2.x'), { kind: 'major', major: 2 });
        assert.deepEqual(parseVersionSpec('2.X'), { kind: 'major', major: 2 });
        assert.deepEqual(parseVersionSpec('v2'), { kind: 'major', major: 2 });
        assert.deepEqual(parseVersionSpec('v2.x'), { kind: 'major', major: 2 });
    });

    it('parses minor pins (2.3, 2.3.x, v2.3, v2.3.x)', () => {
        assert.deepEqual(parseVersionSpec('2.3'), { kind: 'minor', major: 2, minor: 3 });
        assert.deepEqual(parseVersionSpec('2.3.x'), { kind: 'minor', major: 2, minor: 3 });
        assert.deepEqual(parseVersionSpec('v2.3'), { kind: 'minor', major: 2, minor: 3 });
        assert.deepEqual(parseVersionSpec('v2.3.X'), { kind: 'minor', major: 2, minor: 3 });
    });

    it('parses caret ranges (^2.3, ^2.3.0, ^0.2.3, ^0.0.3)', () => {
        assert.deepEqual(parseVersionSpec('^2.3'), { kind: 'caret', major: 2, minor: 3, patch: undefined });
        assert.deepEqual(parseVersionSpec('^2.3.0'), { kind: 'caret', major: 2, minor: 3, patch: 0 });
        assert.deepEqual(parseVersionSpec('^0.2.3'), { kind: 'caret', major: 0, minor: 2, patch: 3 });
        assert.deepEqual(parseVersionSpec('^0.0.3'), { kind: 'caret', major: 0, minor: 0, patch: 3 });
    });

    it('rejects invalid or unsupported specs with an actionable message', () => {
        for (const bad of ['invalid', '~2.3.0', '>=2.0.0', '2.3.4.5', '2.x.1', '^', '^2', 'v', '02.3.0']) {
            assert.throws(
                () => parseVersionSpec(bad),
                (error: Error) => {
                    assert.ok(error.message.includes(bad), `missing spec in error: ${error.message}`);
                    assert.ok(error.message.includes('latest'), `missing format guidance in error: ${error.message}`);
                    return true;
                }
            );
        }
    });
});

describe('matchesVersionSpec', () => {
    it('matches major pins', () => {
        const spec = parseVersionSpec('2.x');
        assert.equal(matchesVersionSpec(parseSemVer('1.9.9')!, spec), false);
        assert.equal(matchesVersionSpec(parseSemVer('2.0.0')!, spec), true);
        assert.equal(matchesVersionSpec(parseSemVer('2.9.1')!, spec), true);
        assert.equal(matchesVersionSpec(parseSemVer('3.0.0')!, spec), false);
    });

    it('matches minor pins', () => {
        const spec = parseVersionSpec('2.3.x');
        assert.equal(matchesVersionSpec(parseSemVer('2.2.9')!, spec), false);
        assert.equal(matchesVersionSpec(parseSemVer('2.3.0')!, spec), true);
        assert.equal(matchesVersionSpec(parseSemVer('2.3.12')!, spec), true);
        assert.equal(matchesVersionSpec(parseSemVer('2.4.0')!, spec), false);
    });

    it('matches caret ranges with standard 0.x and 0.0.x semantics', () => {
        const caret23 = parseVersionSpec('^2.3');
        assert.equal(matchesVersionSpec(parseSemVer('2.2.9')!, caret23), false);
        assert.equal(matchesVersionSpec(parseSemVer('2.3.0')!, caret23), true);
        assert.equal(matchesVersionSpec(parseSemVer('2.9.9')!, caret23), true);
        assert.equal(matchesVersionSpec(parseSemVer('3.0.0')!, caret23), false);

        const caret234 = parseVersionSpec('^2.3.4');
        assert.equal(matchesVersionSpec(parseSemVer('2.3.3')!, caret234), false);
        assert.equal(matchesVersionSpec(parseSemVer('2.3.4')!, caret234), true);
        assert.equal(matchesVersionSpec(parseSemVer('2.4.0')!, caret234), true);
        assert.equal(matchesVersionSpec(parseSemVer('3.0.0')!, caret234), false);

        const caret023 = parseVersionSpec('^0.2.3');
        assert.equal(matchesVersionSpec(parseSemVer('0.2.2')!, caret023), false);
        assert.equal(matchesVersionSpec(parseSemVer('0.2.3')!, caret023), true);
        assert.equal(matchesVersionSpec(parseSemVer('0.2.9')!, caret023), true);
        assert.equal(matchesVersionSpec(parseSemVer('0.3.0')!, caret023), false);

        const caret00 = parseVersionSpec('^0.0');
        assert.equal(matchesVersionSpec(parseSemVer('0.0.0')!, caret00), true);
        assert.equal(matchesVersionSpec(parseSemVer('0.0.5')!, caret00), true);
        assert.equal(matchesVersionSpec(parseSemVer('0.1.0')!, caret00), false);

        const caret003 = parseVersionSpec('^0.0.3');
        assert.equal(matchesVersionSpec(parseSemVer('0.0.2')!, caret003), false);
        assert.equal(matchesVersionSpec(parseSemVer('0.0.3')!, caret003), true);
        assert.equal(matchesVersionSpec(parseSemVer('0.0.4')!, caret003), false);
    });
});

describe('selectMatchingRelease', () => {
    const releases: GitHubRelease[] = [
        release('v3.0.0-alpha.1', { prerelease: true }),
        release('v2.9.9', { draft: true }),
        release('v2.4.0-rc.1'),
        release('v2.4.1'),
        release('v2.3.5'),
        release('v2.3.1'),
        release('v2.2.0'),
        release('v1.9.0'),
        release('not-a-version')
    ];

    it('picks the highest stable release matching a major pin', () => {
        assert.equal(selectMatchingRelease(releases, parseVersionSpec('2')), '2.4.1');
        assert.equal(selectMatchingRelease(releases, parseVersionSpec('v2')), '2.4.1');
        assert.equal(selectMatchingRelease(releases, parseVersionSpec('2.x')), '2.4.1');
    });

    it('picks the highest stable release matching a minor pin', () => {
        assert.equal(selectMatchingRelease(releases, parseVersionSpec('2.3')), '2.3.5');
        assert.equal(selectMatchingRelease(releases, parseVersionSpec('2.3.x')), '2.3.5');
    });

    it('picks the highest stable release matching a caret range', () => {
        assert.equal(selectMatchingRelease(releases, parseVersionSpec('^2.3.0')), '2.4.1');
        assert.equal(selectMatchingRelease(releases, parseVersionSpec('^2.3')), '2.4.1');
    });

    it('ignores drafts, prereleases, and non-semver tags', () => {
        assert.equal(selectMatchingRelease(releases, parseVersionSpec('3')), undefined);
        assert.equal(selectMatchingRelease([release('v2.9.9', { draft: true })], parseVersionSpec('2')), undefined);
        assert.equal(selectMatchingRelease([release('v2.9.9-beta.1', { prerelease: true })], parseVersionSpec('2')), undefined);
    });
});

class StubStrategy implements IPlatformStrategy {
    readonly slug = 'linux-x86_64';
    readonly legacyTarget = undefined;
    readonly archiveExt = 'tar.gz';
    readonly binaryFileName = 'cutver';

    get target(): string {
        return this.slug;
    }

    getAssetFileName(version: string, _useLegacy = false, plugins = false): string {
        const prefix = plugins ? 'cutver-plugins' : 'cutver';
        return `${prefix}-${version}-${this.slug}.${this.archiveExt}`;
    }

    async extract(archivePath: string): Promise<string> {
        return archivePath;
    }

    async preparePermissions(): Promise<void> { }
}

describe('buildAuthHeader and buildGitHubHeaders', () => {
    it('formats non-empty tokens as token auth headers and omits empty/whitespace tokens', () => {
        assert.equal(buildAuthHeader('ghp_abc'), 'token ghp_abc');
        assert.equal(buildAuthHeader('  ghp_abc  '), 'token ghp_abc');
        assert.equal(buildAuthHeader(''), undefined);
        assert.equal(buildAuthHeader('   '), undefined);
        assert.equal(buildAuthHeader(undefined), undefined);

        const unauthHeaders = buildGitHubHeaders('   ', false);
        assert.equal(unauthHeaders['Authorization'], undefined);
        assert.equal(unauthHeaders['Cache-Control'], undefined);

        const authHeaders = buildGitHubHeaders('ghp_abc', true);
        assert.equal(authHeaders['Authorization'], 'token ghp_abc');
        assert.equal(authHeaders['Cache-Control'], 'no-cache');
        assert.equal(authHeaders['Pragma'], 'no-cache');
    });
});

describe('CutverInstaller version resolution', () => {
    it('resolves range specs via GitHub Releases API with per_page=100 and auth header', async () => {
        const originalFetch = globalThis.fetch;
        const captured: Array<{ url: string; headers: Headers }> = [];
        globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
            captured.push({ url: String(input), headers: new Headers(init?.headers) });
            return new Response(JSON.stringify([
                release('v2.4.0'),
                release('v2.3.9'),
                release('v2.3.1'),
                release('v2.5.0-alpha.1', { prerelease: true })
            ]), { status: 200 });
        }) as typeof fetch;

        try {
            const installer = new CutverInstaller('cutver', 'cutver', new StubStrategy());
            const resolved = await installer.resolveVersion('2.3.x', 'ghp_secret', false);

            assert.equal(resolved, '2.3.9');
            assert.equal(captured.length, 1);
            assert.equal(captured[0]!.url, 'https://api.github.com/repos/cutver/cutver/releases?per_page=100');
            assert.equal(captured[0]!.headers.get('authorization'), 'token ghp_secret');
        } finally {
            globalThis.fetch = originalFetch;
        }
    });

    it('resolves latest via releases/latest endpoint', async () => {
        const originalFetch = globalThis.fetch;
        const captured: string[] = [];
        globalThis.fetch = (async (input: string | URL | Request) => {
            captured.push(String(input));
            return new Response(JSON.stringify({ tag_name: 'v2.4.1' }), { status: 200 });
        }) as typeof fetch;

        try {
            const installer = new CutverInstaller('cutver', 'cutver', new StubStrategy());
            const resolved = await installer.resolveVersion('latest', undefined, false);

            assert.equal(resolved, '2.4.1');
            assert.deepEqual(captured, ['https://api.github.com/repos/cutver/cutver/releases/latest']);
        } finally {
            globalThis.fetch = originalFetch;
        }
    });

    it('returns exact versions without calling fetch', async () => {
        const originalFetch = globalThis.fetch;
        let calls = 0;
        globalThis.fetch = (async () => {
            calls += 1;
            return new Response('', { status: 500 });
        }) as typeof fetch;

        try {
            const installer = new CutverInstaller('cutver', 'cutver', new StubStrategy());
            assert.equal(await installer.resolveVersion('v2.3.0', undefined, false), '2.3.0');
            assert.equal(calls, 0);
        } finally {
            globalThis.fetch = originalFetch;
        }
    });

    it('throws an actionable error when no release matches a range', async () => {
        const originalFetch = globalThis.fetch;
        globalThis.fetch = (async () => new Response(JSON.stringify([release('v1.2.0')]), { status: 200 })) as typeof fetch;

        try {
            const installer = new CutverInstaller('cutver', 'cutver', new StubStrategy());
            await assert.rejects(
                () => installer.resolveVersion('^2.3.0', undefined, false),
                (error: Error) => {
                    assert.ok(error.message.includes('^2.3.0'));
                    assert.ok(error.message.includes('cutver/cutver'));
                    return true;
                }
            );
        } finally {
            globalThis.fetch = originalFetch;
        }
    });

    it('passes Authorization token to downloadArchive when token is non-empty', async () => {
        const installer = new CutverInstaller('cutver', 'cutver', new StubStrategy());
        const received: Array<{ url: string; auth: string | undefined }> = [];

        const seams = installer as unknown as {
            downloadArchive(url: string, token?: string): Promise<string>;
        };
        const originalDownload = seams.downloadArchive;
        assert.equal(typeof originalDownload, 'function');

        // Verify install forwards token into downloadArchive
        seams.downloadArchive = async (url: string, token?: string) => {
            received.push({ url, auth: token });
            throw new Error('stop-after-download');
        };

        await assert.rejects(
            () => installer.install('2.3.0', 'ghp_token_value', false, true, true),
            /stop-after-download/
        );

        assert.deepEqual(received, [
            {
                url: 'https://github.com/cutver/cutver/releases/download/v2.3.0/cutver-plugins-2.3.0-linux-x86_64.tar.gz',
                auth: 'ghp_token_value'
            }
        ]);
    });

    it('parses and resolves namespaced package tags like cutver-v2.5.0-rc.1', () => {
        assert.deepEqual(parseSemVer('cutver-v2.5.0'), { major: 2, minor: 5, patch: 0, raw: '2.5.0' });
        assert.deepEqual(parseVersionSpec('cutver-v2.5.0-rc.1'), {
            kind: 'exact',
            version: '2.5.0-rc.1',
            tag: 'cutver-v2.5.0-rc.1'
        });
        assert.equal(selectMatchingRelease([release('cutver-v2.5.0')], parseVersionSpec('2.x')), '2.5.0');
    });
});
