/**
 * Cosign bundle verification for release `SHA256SUMS` files.
 *
 * Uses `@actions/exec` to invoke `cosign verify-blob` with GitHub Actions OIDC
 * issuer and a repository-scoped certificate identity regex derived from
 * `repoOwner` and `repoName`.
 */

import * as exec from '@actions/exec';
import { CHECKSUM_ASSET_NAME, VERIFY_CHECKSUM_INPUT } from '#services/checksum';

/** Name of the release asset that publishes the Cosign bundle for `SHA256SUMS`. */
export const BUNDLE_ASSET_NAME = 'SHA256SUMS.bundle';

/** GitHub Actions OIDC issuer expected on Cutver release certificates. */
export const GITHUB_OIDC_ISSUER = 'https://token.actions.githubusercontent.com';

/** Name of the action input that enables Cosign signature verification. */
export const VERIFY_SIGNATURE_INPUT = 'verify-signature';

export type ExecFn = (commandLine: string, args?: string[], options?: exec.ExecOptions) => Promise<number>;

/**
 * Builds an anchored regular expression matching the GitHub Actions Fulcio
 * certificate identity for the release workflow on `main` or `v*` tags.
 */
export function buildCertificateIdentityRegexp(repoOwner: string, repoName: string): string {
    return `^https://github\\.com/${escapeRegExp(repoOwner)}/${escapeRegExp(repoName)}/\\.github/workflows/release\\.yml@refs/(heads/main|tags/v.+)$`;
}

/** Builds the `cosign verify-blob` argument list for verifying `SHA256SUMS`. */
export function buildCosignVerifyArgs(
    checksumsPath: string,
    bundlePath: string,
    repoOwner: string,
    repoName: string
): string[] {
    return [
        'verify-blob',
        '--bundle',
        bundlePath,
        '--certificate-oidc-issuer',
        GITHUB_OIDC_ISSUER,
        '--certificate-identity-regexp',
        buildCertificateIdentityRegexp(repoOwner, repoName),
        checksumsPath
    ];
}

/**
 * Verifies `checksumsPath` against `bundlePath` using `cosign verify-blob`.
 *
 * Fails closed when `cosign` is missing from `PATH` or exits non-zero.
 */
export async function verifyChecksumsSignature(
    checksumsPath: string,
    bundlePath: string,
    repoOwner: string,
    repoName: string,
    execFn: ExecFn = exec.exec
): Promise<void> {
    const args = buildCosignVerifyArgs(checksumsPath, bundlePath, repoOwner, repoName);
    let stdout = '';
    let stderr = '';
    let exitCode: number;

    try {
        exitCode = await execFn('cosign', args, {
            ignoreReturnCode: true,
            listeners: {
                stdout: (data: Buffer) => {
                    stdout += data.toString('utf8');
                },
                stderr: (data: Buffer) => {
                    stderr += data.toString('utf8');
                }
            }
        });
    } catch (error) {
        if (isCosignNotFoundError(error)) {
            throw new Error(
                'Cosign executable was not found on PATH. Install cosign before enabling verify-signature (for example, add `uses: sigstore/cosign-installer@v3`).'
            );
        }
        throw error;
    }

    if (exitCode !== 0) {
        const detail = stderr.trim() || stdout.trim();
        const suffix = detail ? ` Output: ${detail}` : '';
        throw new Error(
            `Cosign signature verification failed for ${CHECKSUM_ASSET_NAME} (exit code ${exitCode}). Archive was not extracted.${suffix}`
        );
    }
}

/** Error message when `verify-signature` is enabled while `verify-checksum` is disabled. */
export function signatureRequiresChecksumMessage(): string {
    return `${VERIFY_SIGNATURE_INPUT}: true requires ${VERIFY_CHECKSUM_INPUT}: true. Enable ${VERIFY_CHECKSUM_INPUT} or disable ${VERIFY_SIGNATURE_INPUT}.`;
}

/** Error message when a release does not publish `SHA256SUMS.bundle`. */
export function missingSignatureBundleMessage(version: string, bundleUrl: string): string {
    return `${BUNDLE_ASSET_NAME} was not found for release v${version} (${bundleUrl}). Signature verification cannot proceed and the archive was not extracted.`;
}

function escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isCosignNotFoundError(error: unknown): boolean {
    if (!(error instanceof Error)) {
        return false;
    }

    const code = (error as NodeJS.ErrnoException).code;
    return code === 'ENOENT' || /ENOENT|Unable to locate executable file/i.test(error.message);
}
