import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';

import type { IPlatformStrategy } from '../types/platform';
import { CutverInstaller } from '#services/installer';

const VERSION = '2.3.0';

interface InstallerSeams {
    downloadArchive(url: string, token?: string): Promise<string>;
    verifySignature(checksumsPath: string, bundlePath: string): Promise<void>;
}

class FakeStrategy implements IPlatformStrategy {
    readonly slug: string;
    readonly legacyTarget?: string | undefined;
    readonly archiveExt: 'tar.gz' | 'zip';
    readonly binaryFileName: string;

    private readonly extractDirectory: string;
    private readonly includeMcp: boolean;
    readonly permissionPaths: string[] = [];
    extractCalled = false;

    constructor(extractDirectory: string, options: { includeMcp: boolean; windows?: boolean }) {
        this.extractDirectory = extractDirectory;
        this.includeMcp = options.includeMcp;
        if (options.windows) {
            this.slug = 'windows-x86_64';
            this.archiveExt = 'zip';
            this.binaryFileName = 'cutver.exe';
        } else {
            this.slug = 'linux-x86_64';
            this.archiveExt = 'tar.gz';
            this.binaryFileName = 'cutver';
        }
    }

    get target(): string {
        return this.slug;
    }

    getAssetFileName(version: string, useLegacy = false, plugins = false): string {
        const identifier = useLegacy && this.legacyTarget ? this.legacyTarget : this.slug;
        const prefix = plugins ? 'cutver-plugins' : 'cutver';
        return `${prefix}-${version}-${identifier}.${this.archiveExt}`;
    }

    async extract(_archivePath: string): Promise<string> {
        this.extractCalled = true;
        await mkdir(this.extractDirectory, { recursive: true });
        await writeFile(join(this.extractDirectory, this.binaryFileName), 'cutver-binary');
        if (this.includeMcp) {
            const mcpName = this.binaryFileName.endsWith('.exe') ? 'cutver-mcp.exe' : 'cutver-mcp';
            await writeFile(join(this.extractDirectory, mcpName), 'cutver-mcp-binary');
        }
        return this.extractDirectory;
    }

    async preparePermissions(binaryPath: string): Promise<void> {
        this.permissionPaths.push(binaryPath);
    }
}

async function withTempDir(run: (root: string) => Promise<void>): Promise<void> {
    const root = await mkdtemp(join(tmpdir(), 'cutver-installer-test-'));
    const previousToolCache = process.env['RUNNER_TOOL_CACHE'];
    const previousTemp = process.env['RUNNER_TEMP'];
    process.env['RUNNER_TOOL_CACHE'] = join(root, 'tool-cache');
    process.env['RUNNER_TEMP'] = join(root, 'temp');

    try {
        await run(root);
    } finally {
        if (previousToolCache === undefined) {
            delete process.env['RUNNER_TOOL_CACHE'];
        } else {
            process.env['RUNNER_TOOL_CACHE'] = previousToolCache;
        }
        if (previousTemp === undefined) {
            delete process.env['RUNNER_TEMP'];
        } else {
            process.env['RUNNER_TEMP'] = previousTemp;
        }
        await rm(root, { recursive: true, force: true });
    }
}

function stubDownload(installer: CutverInstaller, archivePath: string): void {
    (installer as unknown as InstallerSeams).downloadArchive = async () => archivePath;
}

function stubVerifySignature(
    installer: CutverInstaller,
    fn: (checksumsPath: string, bundlePath: string) => Promise<void>
): void {
    (installer as unknown as InstallerSeams).verifySignature = fn;
}

async function withMockFetch(
    handler: (input: string | URL | Request, init?: RequestInit) => Promise<Response>,
    run: () => Promise<void>
): Promise<void> {
    const previousFetch = globalThis.fetch;
    globalThis.fetch = handler as typeof globalThis.fetch;
    try {
        await run();
    } finally {
        globalThis.fetch = previousFetch;
    }
}

function sha256Hex(content: string): string {
    return createHash('sha256').update(content).digest('hex');
}

describe('CutverInstaller: binary paths and MCP permissions', () => {
    it('prepares permissions and returns both binary paths when sibling cutver-mcp is present', async () => {
        await withTempDir(async (root) => {
            const archivePath = join(root, 'archive.tar.gz');
            await writeFile(archivePath, 'archive');
            const extractDir = join(root, 'extracted');
            const strategy = new FakeStrategy(extractDir, { includeMcp: true });
            const installer = new CutverInstaller('cutver', 'cutver', strategy);
            stubDownload(installer, archivePath);

            const result = await installer.install(VERSION, undefined, false, true, false);

            assert.equal(result.version, VERSION);
            assert.equal(result.path, extractDir);
            assert.equal(result.cutverPath, join(extractDir, 'cutver'));
            assert.equal(result.cutverMcpPath, join(extractDir, 'cutver-mcp'));
            assert.deepEqual(strategy.permissionPaths, [
                join(extractDir, 'cutver'),
                join(extractDir, 'cutver-mcp')
            ]);
        });
    });

    it('returns empty cutverMcpPath and prepares only cutver when sibling cutver-mcp is absent', async () => {
        await withTempDir(async (root) => {
            const archivePath = join(root, 'archive.tar.gz');
            await writeFile(archivePath, 'archive');
            const extractDir = join(root, 'extracted');
            const strategy = new FakeStrategy(extractDir, { includeMcp: false });
            const installer = new CutverInstaller('cutver', 'cutver', strategy);
            stubDownload(installer, archivePath);

            const result = await installer.install(VERSION, undefined, false, true, false);

            assert.equal(result.version, VERSION);
            assert.equal(result.cutverPath, join(extractDir, 'cutver'));
            assert.equal(result.cutverMcpPath, '');
            assert.deepEqual(strategy.permissionPaths, [join(extractDir, 'cutver')]);
        });
    });

    it('returns paths relative to the cached directory after caching fresh extracts', async () => {
        await withTempDir(async (root) => {
            const archivePath = join(root, 'archive.tar.gz');
            await writeFile(archivePath, 'archive');
            const extractDir = join(root, 'extracted');
            const strategy = new FakeStrategy(extractDir, { includeMcp: true });
            const installer = new CutverInstaller('cutver', 'cutver', strategy);
            stubDownload(installer, archivePath);

            const result = await installer.install(VERSION, undefined, true, true, false);

            assert.notEqual(result.path, extractDir);
            assert.equal(result.cutverPath, join(result.path, 'cutver'));
            assert.equal(result.cutverMcpPath, join(result.path, 'cutver-mcp'));
        });
    });

    it('returns both binary paths on a tool-cache hit when cutver-mcp exists', async () => {
        await withTempDir(async (root) => {
            const cachedTool = join(root, 'tool-cache', 'cutver-plugins', VERSION, 'linux-x86_64');
            await mkdir(cachedTool, { recursive: true });
            await writeFile(join(cachedTool, 'cutver'), 'cutver');
            await writeFile(join(cachedTool, 'cutver-mcp'), 'cutver-mcp');
            await writeFile(`${cachedTool}.complete`, '');

            const strategy = new FakeStrategy(join(root, 'unused'), { includeMcp: false });
            const installer = new CutverInstaller('cutver', 'cutver', strategy);

            const result = await installer.install(VERSION, undefined, true, true, true);

            assert.equal(result.path, cachedTool);
            assert.equal(result.cutverPath, join(cachedTool, 'cutver'));
            assert.equal(result.cutverMcpPath, join(cachedTool, 'cutver-mcp'));
        });
    });

    it('returns empty cutverMcpPath on a tool-cache hit when cutver-mcp is absent', async () => {
        await withTempDir(async (root) => {
            const cachedTool = join(root, 'tool-cache', 'cutver-plugins', VERSION, 'linux-x86_64');
            await mkdir(cachedTool, { recursive: true });
            await writeFile(join(cachedTool, 'cutver'), 'cutver');
            await writeFile(`${cachedTool}.complete`, '');

            const strategy = new FakeStrategy(join(root, 'unused'), { includeMcp: false });
            const installer = new CutverInstaller('cutver', 'cutver', strategy);

            const result = await installer.install(VERSION, undefined, true, true, true);

            assert.equal(result.path, cachedTool);
            assert.equal(result.cutverPath, join(cachedTool, 'cutver'));
            assert.equal(result.cutverMcpPath, '');
        });
    });

    it('resolves .exe sibling binary names on Windows', async () => {
        await withTempDir(async (root) => {
            const archivePath = join(root, 'archive.zip');
            await writeFile(archivePath, 'archive');
            const extractDir = join(root, 'extracted');
            const strategy = new FakeStrategy(extractDir, { includeMcp: true, windows: true });
            const installer = new CutverInstaller('cutver', 'cutver', strategy);
            stubDownload(installer, archivePath);

            const result = await installer.install(VERSION, undefined, false, true, false);

            assert.equal(result.cutverPath, join(extractDir, 'cutver.exe'));
            assert.equal(result.cutverMcpPath, join(extractDir, 'cutver-mcp.exe'));
        });
    });
});

describe('CutverInstaller: Cosign signature verification', () => {
    it('fails closed before any download when verify-signature is true and verify-checksum is false', async () => {
        await withTempDir(async (root) => {
            const strategy = new FakeStrategy(join(root, 'extracted'), { includeMcp: true });
            const installer = new CutverInstaller('cutver', 'cutver', strategy);
            let downloadCalled = false;
            (installer as unknown as InstallerSeams).downloadArchive = async () => {
                downloadCalled = true;
                return join(root, 'unused.tar.gz');
            };

            let fetchCalled = false;
            await withMockFetch(
                async () => {
                    fetchCalled = true;
                    return new Response('unexpected', { status: 500 });
                },
                async () => {
                    await assert.rejects(
                        () => installer.install(VERSION, undefined, false, true, false, true),
                        (error: Error) => {
                            assert.match(error.message, /verify-signature/);
                            assert.match(error.message, /verify-checksum/);
                            return true;
                        }
                    );
                }
            );

            assert.equal(downloadCalled, false);
            assert.equal(fetchCalled, false);
            assert.equal(strategy.extractCalled, false);
        });
    });

    it('fails closed before extraction when SHA256SUMS.bundle is missing', async () => {
        await withTempDir(async (root) => {
            const archiveContent = 'archive-content';
            const archivePath = join(root, 'archive.tar.gz');
            await writeFile(archivePath, archiveContent);
            const assetName = `cutver-plugins-${VERSION}-linux-x86_64.tar.gz`;
            const checksums = `${sha256Hex(archiveContent)}  ${assetName}\n`;

            const strategy = new FakeStrategy(join(root, 'extracted'), { includeMcp: true });
            const installer = new CutverInstaller('cutver', 'cutver', strategy);
            stubDownload(installer, archivePath);

            await withMockFetch(
                async (input) => {
                    const url = String(input);
                    if (url.endsWith('/SHA256SUMS')) {
                        return new Response(checksums, { status: 200 });
                    }
                    if (url.endsWith('/SHA256SUMS.bundle')) {
                        return new Response('Not Found', { status: 404, statusText: 'Not Found' });
                    }
                    return new Response('unexpected', { status: 500 });
                },
                async () => {
                    await assert.rejects(
                        () => installer.install(VERSION, undefined, false, true, true, true),
                        (error: Error) => {
                            assert.match(error.message, /SHA256SUMS\.bundle/);
                            return true;
                        }
                    );
                }
            );

            assert.equal(strategy.extractCalled, false);
        });
    });

    it('fails closed before extraction and cleans temp dir when cosign verification fails', async () => {
        await withTempDir(async (root) => {
            const archiveContent = 'archive-content';
            const archivePath = join(root, 'archive.tar.gz');
            await writeFile(archivePath, archiveContent);
            const assetName = `cutver-plugins-${VERSION}-linux-x86_64.tar.gz`;
            // Intentionally use a bogus checksum to prove signature runs before digest check
            const checksums = `${'0'.repeat(64)}  ${assetName}\n`;
            const bundleContent = '{"mediaType":"application/vnd.dev.sigstore.bundle.v0.3+json"}';

            const strategy = new FakeStrategy(join(root, 'extracted'), { includeMcp: true });
            const installer = new CutverInstaller('cutver', 'cutver', strategy);
            stubDownload(installer, archivePath);

            let capturedTempDir = '';
            stubVerifySignature(installer, async (checksumsPath, bundlePath) => {
                capturedTempDir = dirname(checksumsPath);
                assert.equal(dirname(bundlePath), capturedTempDir);
                throw new Error('Cosign signature verification failed (exit code 1).');
            });

            await withMockFetch(
                async (input) => {
                    const url = String(input);
                    if (url.endsWith('/SHA256SUMS')) {
                        return new Response(checksums, { status: 200 });
                    }
                    if (url.endsWith('/SHA256SUMS.bundle')) {
                        return new Response(bundleContent, { status: 200 });
                    }
                    return new Response('unexpected', { status: 500 });
                },
                async () => {
                    await assert.rejects(
                        () => installer.install(VERSION, undefined, false, true, true, true),
                        (error: Error) => {
                            assert.match(error.message, /Cosign signature verification failed/);
                            return true;
                        }
                    );
                }
            );

            assert.ok(capturedTempDir);
            await assert.rejects(() => access(capturedTempDir));
            assert.equal(strategy.extractCalled, false);
        });
    });

    it('verifies signature with exact downloaded contents, cleans temp dir, then extracts', async () => {
        await withTempDir(async (root) => {
            const archiveContent = 'archive-content';
            const archivePath = join(root, 'archive.tar.gz');
            await writeFile(archivePath, archiveContent);
            const assetName = `cutver-plugins-${VERSION}-linux-x86_64.tar.gz`;
            const checksums = `${sha256Hex(archiveContent)}  ${assetName}\n`;
            const bundleContent = '{"mediaType":"application/vnd.dev.sigstore.bundle.v0.3+json"}';

            const extractDir = join(root, 'extracted');
            const strategy = new FakeStrategy(extractDir, { includeMcp: true });
            const installer = new CutverInstaller('cutver', 'cutver', strategy);
            stubDownload(installer, archivePath);

            const authHeaders: Array<string | null> = [];
            let capturedTempDir = '';
            let verifiedBeforeExtract = false;
            stubVerifySignature(installer, async (checksumsPath, bundlePath) => {
                verifiedBeforeExtract = !strategy.extractCalled;
                capturedTempDir = dirname(checksumsPath);
                assert.equal(await readFile(checksumsPath, 'utf8'), checksums);
                assert.equal(await readFile(bundlePath, 'utf8'), bundleContent);
            });

            await withMockFetch(
                async (input, init) => {
                    const headers = new Headers(init?.headers);
                    authHeaders.push(headers.get('authorization'));
                    const url = String(input);
                    if (url.endsWith('/SHA256SUMS')) {
                        return new Response(checksums, { status: 200 });
                    }
                    if (url.endsWith('/SHA256SUMS.bundle')) {
                        return new Response(bundleContent, { status: 200 });
                    }
                    return new Response('unexpected', { status: 500 });
                },
                async () => {
                    const result = await installer.install(VERSION, 'ghp_test_token', false, true, true, true);
                    assert.equal(result.version, VERSION);
                    assert.equal(result.cutverPath, join(extractDir, 'cutver'));
                }
            );

            assert.equal(verifiedBeforeExtract, true);
            assert.equal(strategy.extractCalled, true);
            assert.deepEqual(authHeaders, ['token ghp_test_token', 'token ghp_test_token']);
            assert.ok(capturedTempDir);
            await assert.rejects(() => access(capturedTempDir));
        });
    });

    it('downloads assets and checksums from namespaced release tags using bare version filenames', async () => {
        await withTempDir(async (root) => {
            const rcVersion = '2.5.0-rc.1';
            const rcTag = `cutver-v${rcVersion}`;
            const archiveContent = 'rc-archive';
            const archivePath = join(root, 'rc.tar.gz');
            await writeFile(archivePath, archiveContent);
            const assetName = `cutver-plugins-${rcVersion}-linux-x86_64.tar.gz`;
            const checksums = `${sha256Hex(archiveContent)}  ${assetName}\n`;

            const extractDir = join(root, 'extracted-rc');
            const strategy = new FakeStrategy(extractDir, { includeMcp: true });
            const installer = new CutverInstaller('cutver', 'cutver', strategy);
            let downloadUrl = '';
            (installer as unknown as InstallerSeams).downloadArchive = async (url: string) => {
                downloadUrl = url;
                return archivePath;
            };

            const fetchedUrls: string[] = [];
            await withMockFetch(
                async (input) => {
                    fetchedUrls.push(String(input));
                    return new Response(checksums, { status: 200 });
                },
                async () => {
                    const result = await installer.install(rcTag, undefined, false, true, true, false);
                    assert.equal(result.version, rcVersion);
                }
            );

            assert.equal(
                downloadUrl,
                `https://github.com/cutver/cutver/releases/download/${rcTag}/${assetName}`
            );
            assert.deepEqual(fetchedUrls, [
                `https://github.com/cutver/cutver/releases/download/${rcTag}/SHA256SUMS`
            ]);
        });
    });
});
