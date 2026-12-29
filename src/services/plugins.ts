import * as exec from '@actions/exec';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';

export type ExecFn = (commandLine: string, args?: string[], options?: exec.ExecOptions) => Promise<number>;

export interface InstalledBinaries {
    readonly cutverPath: string;
    readonly cutverMcpPath: string;
}

/** Returns the sibling `cutver-mcp` executable name matching the platform's `cutver` binary name. */
export function mcpBinaryFileName(cutverBinaryFileName: string): string {
    return cutverBinaryFileName.endsWith('.exe') ? 'cutver-mcp.exe' : 'cutver-mcp';
}

/**
 * Resolves `cutver` and optional sibling `cutver-mcp` paths inside `toolDirectory`.
 * Returns an empty string for `cutverMcpPath` when the sibling binary is absent (older releases).
 */
export async function resolveInstalledBinaries(toolDirectory: string, binaryFileName: string): Promise<InstalledBinaries> {
    const cutverPath = path.join(toolDirectory, binaryFileName);
    const candidateMcpPath = path.join(toolDirectory, mcpBinaryFileName(binaryFileName));

    try {
        const stats = await fs.stat(candidateMcpPath);
        return {
            cutverPath,
            cutverMcpPath: stats.isFile() ? candidateMcpPath : ''
        };
    } catch {
        return {
            cutverPath,
            cutverMcpPath: ''
        };
    }
}

/**
 * Runs `cutver plugin restore`, forwarding a non-empty `github-token` as `GITHUB_TOKEN`
 * without mutating `process.env`. Throws an actionable error on non-zero exit code.
 */
export async function restorePlugins(
    cutverPath: string,
    token = '',
    execFn: ExecFn = exec.exec
): Promise<void> {
    const env = buildRestoreEnv(token);
    const exitCode = await execFn(cutverPath, ['plugin', 'restore'], {
        env,
        ignoreReturnCode: true
    });

    if (exitCode !== 0) {
        throw new Error(
            `Failed to restore cutver plugins ("${cutverPath} plugin restore" exited with code ${exitCode}). Check cutver.toml plugin entries and ensure github-token has access to required plugin releases.`
        );
    }
}

function buildRestoreEnv(token: string): Record<string, string> {
    const env: Record<string, string> = {};
    for (const [key, value] of Object.entries(process.env)) {
        if (value !== undefined) {
            env[key] = value;
        }
    }

    const trimmedToken = token.trim();
    if (trimmedToken) {
        env['GITHUB_TOKEN'] = trimmedToken;
    }

    return env;
}
