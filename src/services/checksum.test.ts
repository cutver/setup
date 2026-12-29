import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import type { IPlatformStrategy } from '../types/platform';
import {
    findExpectedChecksum,
    mismatchedChecksumMessage,
    missingChecksumEntryMessage,
    missingChecksumFileMessage,
    sha256Matches,
    shouldVerifyChecksum
} from '#services/checksum';
import { CutverInstaller } from '#services/installer';

const ASSET = 'cutver-0.5.1-linux-x86_64.tar.gz';
const EXPECTED_DIGEST = '9f'.repeat(32);
const OTHER_DIGEST = '0d'.repeat(32);
const ACTUAL_DIGEST = '3c'.repeat(32);
const MISSING_ASSET = 'cutver-0.5.1-linux-arm64.tar.gz';

/** Realistic SHA256SUMS fixture: CRLF, binary marker ("*"), relative path, and unrelated entries. */
const SUMS = [
    `${OTHER_DIGEST}  cutver-0.5.1-macos-arm64.tar.gz`,
    `${EXPECTED_DIGEST.toUpperCase()} *${ASSET}`,
    `${OTHER_DIGEST}  ./cutver-0.5.1-windows-x86_64.zip`,
    ''
].join('\r\n');

describe('findExpectedChecksum', () => {
    it('returns the lowercase digest for the requested asset and ignores others', () => {
        assert.equal(findExpectedChecksum(SUMS, ASSET), EXPECTED_DIGEST);
    });

    it('returns undefined when the asset is missing from the file', () => {
        assert.equal(findExpectedChecksum(SUMS, MISSING_ASSET), undefined);
    });

    it('ignores malformed lines and comments', () => {
        const malformed = [
            '# comment',
            `${ASSET} ${EXPECTED_DIGEST}`,
            `not-a-digest  ${ASSET}`,
            ''
        ].join('\n');

        assert.equal(findExpectedChecksum(malformed, ASSET), undefined);
    });
});

describe('findExpectedChecksum fails closed on hostile SHA256SUMS', () => {
    it('rejects a digest truncated to 63 hex characters', () => {
        assert.equal(findExpectedChecksum(`${EXPECTED_DIGEST.slice(0, 63)}  ${ASSET}\n`, ASSET), undefined);
    });

    it('rejects when only another asset is listed even with the right digest', () => {
        assert.equal(findExpectedChecksum(`${EXPECTED_DIGEST}  cutver-0.5.1-linux-arm64.tar.gz\n`, ASSET), undefined);
    });

    it('rejects an HTML page served instead of the checksum file', () => {
        assert.equal(findExpectedChecksum(`<html>${EXPECTED_DIGEST}  ${ASSET}</html>`, ASSET), undefined);
    });

    it('does not verify anything for an empty or whitespace-only file', () => {
        assert.equal(findExpectedChecksum('', ASSET), undefined);
        assert.equal(findExpectedChecksum('  \n\r\n', ASSET), undefined);
    });

    it('uses the first matching line so a wrong digest before a valid one fails verification', () => {
        const sums = `${OTHER_DIGEST}  ${ASSET}\n${EXPECTED_DIGEST}  ${ASSET}\n`;
        assert.equal(sha256Matches(findExpectedChecksum(sums, ASSET)!, EXPECTED_DIGEST), false);
    });
});

describe('sha256Matches', () => {
    it('treats identical digests as equal regardless of case or surrounding whitespace', () => {
        assert.equal(sha256Matches(EXPECTED_DIGEST, EXPECTED_DIGEST), true);
        assert.equal(sha256Matches(` ${EXPECTED_DIGEST.toUpperCase()} `, EXPECTED_DIGEST), true);
    });

    it('rejects a mismatched digest', () => {
        assert.equal(sha256Matches(EXPECTED_DIGEST, OTHER_DIGEST), false);
    });

    it('rejects an expected value that is not a hexadecimal SHA-256 digest (fail closed)', () => {
        assert.equal(sha256Matches('abc', 'abc'), false);
        assert.equal(sha256Matches('', ''), false);
    });
});

describe('shouldVerifyChecksum', () => {
    it('verifies by default when the input is undefined', () => {
        assert.equal(shouldVerifyChecksum(undefined), true);
    });

    it('verifies when true and skips only when explicitly false', () => {
        assert.equal(shouldVerifyChecksum(true), true);
        assert.equal(shouldVerifyChecksum(false), false);
    });
});

describe('failure messages', () => {
    it('includes both expected and actual digests in mismatch messages', () => {
        const message = mismatchedChecksumMessage(ASSET, EXPECTED_DIGEST.toUpperCase(), ACTUAL_DIGEST);

        assert.equal(
            message,
            `SHA-256 verification failed for ${ASSET}: expected ${EXPECTED_DIGEST}, got ${ACTUAL_DIGEST}. Archive was not extracted.`
        );
    });

    it('explains how to opt out when SHA256SUMS is missing or omits the asset', () => {
        const url = 'https://github.com/cutver/cutver/releases/download/v0.5.1/SHA256SUMS';
        assert.equal(
            missingChecksumFileMessage('0.5.1', url),
            `SHA256SUMS was not found for release v0.5.1 (${url}). The download cannot be verified; set verify-checksum: false to skip verification (not recommended).`
        );
        assert.equal(
            missingChecksumEntryMessage('0.5.1', ASSET),
            `SHA256SUMS for release v0.5.1 does not contain an entry for ${ASSET}. The download cannot be verified; set verify-checksum: false to skip verification (not recommended).`
        );
    });
});

/**
 * Installer wiring tests: no network, no runner, and no real release.
 *
 * The non-deterministic download boundary is stubbed on the instance
 * (`downloadArchive`), and verification is wrapped to record call ordering while
 * still executing the real verification logic.
 */
const VERSION = '0.5.1';
const PRIMARY_ASSET = `cutver-${VERSION}-linux-x86_64.tar.gz`;
const LEGACY_ASSET = `cutver-${VERSION}-x86_64-unknown-linux-gnu.tar.gz`;
const ARCHIVE_CONTENT = 'test archive contents\n';
const ARCHIVE_SHA256 = createHash('sha256').update(ARCHIVE_CONTENT).digest('hex');
const RELEASE_URL = `https://github.com/cutver/cutver/releases/download/v${VERSION}`;

interface InstallerSeams {
    downloadArchive(url: string, token?: string): Promise<string>;
    verifyArchiveChecksum(version: string, assetName: string, archivePath: string, token?: string): Promise<void>;
}

class FakeStrategy implements IPlatformStrategy {
    readonly slug = 'linux-x86_64';
    readonly legacyTarget = 'x86_64-unknown-linux-gnu';
    readonly archiveExt = 'tar.gz';
    readonly binaryFileName = 'cutver';

    private readonly calls: string[];
    private readonly extractDirectory: string;

    constructor(calls: string[], extractDirectory: string) {
        this.calls = calls;
        this.extractDirectory = extractDirectory;
    }

    get target(): string {
        return this.slug;
    }

    getAssetFileName(version: string, useLegacy = false, plugins = false): string {
        const identifier = useLegacy && this.legacyTarget ? this.legacyTarget : this.slug;
        const prefix = plugins ? 'cutver-plugins' : 'cutver';
        return `${prefix}-${version}-${identifier}.${this.archiveExt}`;
    }

    async extract(archivePath: string): Promise<string> {
        this.calls.push(`extract:${archivePath}`);
        await mkdir(this.extractDirectory, { recursive: true });
        await writeFile(join(this.extractDirectory, this.binaryFileName), 'binary');
        return this.extractDirectory;
    }

    async preparePermissions(): Promise<void> { }
}

interface TestBed {
    root: string;
    archivePath: string;
    calls: string[];
    installer: CutverInstaller;
}

/** Creates an isolated temporary directory and removes it on exit. */
async function withTestBed(run: (bed: TestBed) => Promise<void>): Promise<void> {
    const root = await mkdtemp(join(tmpdir(), 'cutver-setup-test-'));
    const originalFetch = globalThis.fetch;
    try {
        const archivePath = join(root, 'archive.tar.gz');
        await writeFile(archivePath, ARCHIVE_CONTENT);

        const calls: string[] = [];
        const strategy = new FakeStrategy(calls, join(root, 'extracted'));
        const installer = new CutverInstaller('cutver', 'cutver', strategy);

        await run({ root, archivePath, calls, installer });
    } finally {
        globalThis.fetch = originalFetch;
        await rm(root, { recursive: true, force: true });
    }
}

/** Stubs asset download on the installer instance. */
function stubDownload(installer: CutverInstaller, impl: (url: string, token?: string) => Promise<string>): void {
    (installer as unknown as InstallerSeams).downloadArchive = impl;
}

/** Records call ordering and asset name while executing real verification. */
function recordVerification(installer: CutverInstaller, calls: string[]): void {
    const seams = installer as unknown as InstallerSeams;
    const original = seams.verifyArchiveChecksum.bind(installer);
    seams.verifyArchiveChecksum = async (version, assetName, archivePath, token) => {
        calls.push(`verify:${assetName}`);
        await original(version, assetName, archivePath, token);
    };
}

/** Stubs the `SHA256SUMS` fetch response. */
function stubChecksumResponse(body: string, status = 200): void {
    globalThis.fetch = (async () => new Response(body, { status })) as typeof fetch;
}

function extractCalls(calls: string[]): string[] {
    return calls.filter((call) => call.startsWith('extract:'));
}

describe('CutverInstaller: integrity verification', () => {
    it('verifies the primary asset after download and before extraction', async () => {
        await withTestBed(async ({ archivePath, calls, installer }) => {
            stubChecksumResponse(`${ARCHIVE_SHA256}  ${PRIMARY_ASSET}\n`);
            stubDownload(installer, async (url) => {
                calls.push(`download:${url}`);
                return archivePath;
            });
            recordVerification(installer, calls);

            await installer.install(VERSION, undefined, false, false, true);

            assert.deepEqual(calls, [
                `download:${RELEASE_URL}/${PRIMARY_ASSET}`,
                `verify:${PRIMARY_ASSET}`,
                `extract:${archivePath}`
            ]);
            assert.equal(extractCalls(calls).length, 1);
        });
    });

    it('does not extract when the digest mismatches and reports both digests', async () => {
        await withTestBed(async ({ archivePath, calls, installer }) => {
            stubChecksumResponse(`${OTHER_DIGEST}  ${PRIMARY_ASSET}\n`);
            stubDownload(installer, async (url) => {
                calls.push(`download:${url}`);
                return archivePath;
            });
            recordVerification(installer, calls);

            await assert.rejects(
                () => installer.install(VERSION, undefined, false, false, true),
                (error: Error) => {
                    assert.ok(error.message.includes(OTHER_DIGEST), 'missing expected digest');
                    assert.ok(error.message.includes(ARCHIVE_SHA256), 'missing actual digest');
                    return true;
                }
            );

            assert.deepEqual(extractCalls(calls), []);
            assert.deepEqual(calls, [`download:${RELEASE_URL}/${PRIMARY_ASSET}`, `verify:${PRIMARY_ASSET}`]);
        });
    });

    it('does not verify or extract when SHA256SUMS is not published', async () => {
        await withTestBed(async ({ archivePath, calls, installer }) => {
            stubChecksumResponse('Not Found', 404);
            stubDownload(installer, async () => archivePath);
            recordVerification(installer, calls);

            await assert.rejects(
                () => installer.install(VERSION, undefined, false, false, true),
                (error: Error) => {
                    assert.ok(error.message.includes('SHA256SUMS'));
                    assert.ok(error.message.includes('verify-checksum'));
                    return true;
                }
            );

            assert.deepEqual(extractCalls(calls), []);
        });
    });

    it('verifies the legacy asset on fallback instead of the primary asset', async () => {
        await withTestBed(async ({ archivePath, calls, installer }) => {
            // SHA256SUMS lists only the primary asset so verifying that name would wrongly pass.
            stubChecksumResponse(`${ARCHIVE_SHA256}  ${PRIMARY_ASSET}\n`);
            stubDownload(installer, async (url) => {
                if (url.endsWith(PRIMARY_ASSET)) {
                    throw new Error('404 primary');
                }
                calls.push(`download:${url}`);
                return archivePath;
            });
            recordVerification(installer, calls);

            await assert.rejects(
                () => installer.install(VERSION, undefined, false, false, true),
                (error: Error) => {
                    assert.ok(error.message.includes(LEGACY_ASSET), 'legacy asset was not named');
                    return true;
                }
            );

            assert.deepEqual(calls.filter((call) => call.startsWith('verify:')), [`verify:${LEGACY_ASSET}`]);
            assert.deepEqual(extractCalls(calls), []);
        });
    });

    it('installs on legacy fallback when SHA256SUMS lists the legacy asset', async () => {
        await withTestBed(async ({ archivePath, calls, installer }) => {
            stubChecksumResponse(`${ARCHIVE_SHA256}  ${LEGACY_ASSET}\n`);
            stubDownload(installer, async (url) => {
                if (url.endsWith(PRIMARY_ASSET)) {
                    throw new Error('404 primary');
                }
                calls.push(`download:${url}`);
                return archivePath;
            });
            recordVerification(installer, calls);

            await installer.install(VERSION, undefined, false, false, true);

            assert.deepEqual(calls, [
                `download:${RELEASE_URL}/${LEGACY_ASSET}`,
                `verify:${LEGACY_ASSET}`,
                `extract:${archivePath}`
            ]);
        });
    });

    it('extracts without verifying when verify-checksum=false (explicit opt-out)', async () => {
        await withTestBed(async ({ archivePath, calls, installer }) => {
            let networkCalls = 0;
            globalThis.fetch = (async () => {
                networkCalls += 1;
                return new Response('', { status: 200 });
            }) as typeof fetch;
            stubDownload(installer, async () => archivePath);
            recordVerification(installer, calls);

            await installer.install(VERSION, undefined, false, false, false);

            assert.equal(networkCalls, 0);
            assert.deepEqual(calls, [`extract:${archivePath}`]);
        });
    });

    it('skips download and verification on a tool-cache hit', async () => {
        await withTestBed(async ({ root, calls, installer }) => {
            const toolCache = join(root, 'tool-cache');
            const cachedTool = join(toolCache, 'cutver', VERSION, 'linux-x86_64');
            await mkdir(cachedTool, { recursive: true });
            await writeFile(`${cachedTool}.complete`, '');

            const previousToolCache = process.env['RUNNER_TOOL_CACHE'];
            process.env['RUNNER_TOOL_CACHE'] = toolCache;

            let networkCalls = 0;
            globalThis.fetch = (async () => {
                networkCalls += 1;
                return new Response('', { status: 200 });
            }) as typeof fetch;
            stubDownload(installer, async (url) => {
                calls.push(`download:${url}`);
                throw new Error('cache hit must not download');
            });
            recordVerification(installer, calls);

            try {
                const result = await installer.install(VERSION, undefined, true, false, true);
                assert.equal(result.path, cachedTool);
            } finally {
                if (previousToolCache === undefined) {
                    delete process.env['RUNNER_TOOL_CACHE'];
                } else {
                    process.env['RUNNER_TOOL_CACHE'] = previousToolCache;
                }
            }

            assert.deepEqual(calls, []);
            assert.equal(networkCalls, 0);
        });
    });
});
