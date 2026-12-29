import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import type { ExecOptions } from '@actions/exec';
import { resolveInstalledBinaries, restorePlugins } from '#services/plugins';

async function withTempDir(run: (dir: string) => Promise<void>): Promise<void> {
    const dir = await mkdtemp(join(tmpdir(), 'cutver-plugins-test-'));
    try {
        await run(dir);
    } finally {
        await rm(dir, { recursive: true, force: true });
    }
}

async function withEnv(overrides: Record<string, string | undefined>, run: () => Promise<void>): Promise<void> {
    const previous: Record<string, string | undefined> = {};
    for (const [key, value] of Object.entries(overrides)) {
        previous[key] = process.env[key];
        if (value === undefined) {
            delete process.env[key];
        } else {
            process.env[key] = value;
        }
    }

    try {
        await run();
    } finally {
        for (const [key, value] of Object.entries(previous)) {
            if (value === undefined) {
                delete process.env[key];
            } else {
                process.env[key] = value;
            }
        }
    }
}

describe('resolveInstalledBinaries', () => {
    it('returns both paths when sibling cutver-mcp exists on Unix', async () => {
        await withTempDir(async (dir) => {
            const cutverPath = join(dir, 'cutver');
            const mcpPath = join(dir, 'cutver-mcp');
            await writeFile(cutverPath, 'cutver');
            await writeFile(mcpPath, 'mcp');

            const binaries = await resolveInstalledBinaries(dir, 'cutver');
            assert.deepEqual(binaries, { cutverPath, cutverMcpPath: mcpPath });
        });
    });

    it('returns both paths with .exe suffix when sibling cutver-mcp.exe exists on Windows', async () => {
        await withTempDir(async (dir) => {
            const cutverPath = join(dir, 'cutver.exe');
            const mcpPath = join(dir, 'cutver-mcp.exe');
            await writeFile(cutverPath, 'cutver');
            await writeFile(mcpPath, 'mcp');

            const binaries = await resolveInstalledBinaries(dir, 'cutver.exe');
            assert.deepEqual(binaries, { cutverPath, cutverMcpPath: mcpPath });
        });
    });

    it('returns empty string for cutverMcpPath when sibling cutver-mcp is absent', async () => {
        await withTempDir(async (dir) => {
            const cutverPath = join(dir, 'cutver');
            await writeFile(cutverPath, 'cutver');

            const binaries = await resolveInstalledBinaries(dir, 'cutver');
            assert.deepEqual(binaries, { cutverPath, cutverMcpPath: '' });
        });
    });
});

describe('restorePlugins', () => {
    it('runs cutver plugin restore with trimmed GITHUB_TOKEN without mutating process.env', async () => {
        await withEnv({ GITHUB_TOKEN: undefined, CUSTOM_FLAG: '1' }, async () => {
            let capturedCommand = '';
            let capturedArgs: string[] | undefined;
            let capturedOptions: ExecOptions | undefined;

            await restorePlugins('/tools/cutver', '  ghp_secret  ', async (cmd, args, options) => {
                capturedCommand = cmd;
                capturedArgs = args;
                capturedOptions = options;
                return 0;
            });

            assert.equal(capturedCommand, '/tools/cutver');
            assert.deepEqual(capturedArgs, ['plugin', 'restore']);
            assert.equal(capturedOptions?.env?.['GITHUB_TOKEN'], 'ghp_secret');
            assert.equal(capturedOptions?.env?.['CUSTOM_FLAG'], '1');
            assert.equal(capturedOptions?.ignoreReturnCode, true);
            assert.equal(process.env['GITHUB_TOKEN'], undefined);
        });
    });

    it('does not forward a blank GITHUB_TOKEN', async () => {
        await withEnv({ GITHUB_TOKEN: undefined }, async () => {
            let capturedOptions: ExecOptions | undefined;

            await restorePlugins('/tools/cutver', '   ', async (_cmd, _args, options) => {
                capturedOptions = options;
                return 0;
            });

            assert.ok(capturedOptions?.env);
            assert.equal('GITHUB_TOKEN' in capturedOptions.env, false);
        });
    });

    it('throws an actionable error when plugin restore exits non-zero', async () => {
        await assert.rejects(
            () => restorePlugins('/tools/cutver', 'ghp_secret', async () => 2),
            (error: Error) => {
                assert.match(error.message, /plugin restore/);
                assert.match(error.message, /code 2/);
                assert.match(error.message, /github-token/i);
                return true;
            }
        );
    });
});
