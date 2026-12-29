import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { ExecOptions } from '@actions/exec';
import {
    BUNDLE_ASSET_NAME,
    GITHUB_OIDC_ISSUER,
    buildCertificateIdentityRegexp,
    buildCosignVerifyArgs,
    missingSignatureBundleMessage,
    signatureRequiresChecksumMessage,
    verifyChecksumsSignature
} from '#services/signature';

describe('signature constants and helpers', () => {
    it('exports exact bundle asset name and GitHub OIDC issuer', () => {
        assert.equal(BUNDLE_ASSET_NAME, 'SHA256SUMS.bundle');
        assert.equal(GITHUB_OIDC_ISSUER, 'https://token.actions.githubusercontent.com');
    });

    it('matches release.yml on refs/heads/main and refs/tags/v*', () => {
        const pattern = new RegExp(buildCertificateIdentityRegexp('cutver', 'cutver'));

        assert.equal(
            pattern.test('https://github.com/cutver/cutver/.github/workflows/release.yml@refs/heads/main'),
            true
        );
        assert.equal(
            pattern.test('https://github.com/cutver/cutver/.github/workflows/release.yml@refs/tags/v2.3.0'),
            true
        );
        assert.equal(
            pattern.test('https://github.com/cutver/cutver/.github/workflows/release.yml@refs/tags/v2.3.0-rc.1'),
            true
        );
    });

    it('rejects forks, other repos, other workflows, and disallowed refs', () => {
        const pattern = new RegExp(buildCertificateIdentityRegexp('cutver', 'cutver'));

        const rejected = [
            'https://github.com/fork/cutver/.github/workflows/release.yml@refs/heads/main',
            'https://github.com/cutver/other/.github/workflows/release.yml@refs/heads/main',
            'https://github.com/cutver/cutver/.github/workflows/ci.yml@refs/heads/main',
            'https://github.com/cutver/cutver/.github/workflows/release.yml@refs/heads/feature',
            'https://github.com/cutver/cutver/.github/workflows/release.yml@refs/tags/2.3.0',
            'https://github.com/cutver/cutver/.github/workflows/release.yml@refs/tags/v',
            'https://github.com/cutver/cutver/.github/workflows/release.yml@refs/heads/main/extra',
            'prefix-https://github.com/cutver/cutver/.github/workflows/release.yml@refs/heads/main'
        ];

        for (const identity of rejected) {
            assert.equal(pattern.test(identity), false, `expected rejection for ${identity}`);
        }
    });

    it('escapes regex metacharacters in repo owner and name', () => {
        const pattern = new RegExp(buildCertificateIdentityRegexp('my.org', 'my+repo'));

        assert.equal(
            pattern.test('https://github.com/my.org/my+repo/.github/workflows/release.yml@refs/heads/main'),
            true
        );
        assert.equal(
            pattern.test('https://github.com/myXorg/my+repo/.github/workflows/release.yml@refs/heads/main'),
            false
        );
        assert.equal(
            pattern.test('https://github.com/my.org/myrepo/.github/workflows/release.yml@refs/heads/main'),
            false
        );
    });

    it('builds cosign verify-blob arguments with issuer and identity regexp', () => {
        const args = buildCosignVerifyArgs('/tmp/SHA256SUMS', '/tmp/SHA256SUMS.bundle', 'cutver', 'cutver');

        assert.deepEqual(args, [
            'verify-blob',
            '--bundle',
            '/tmp/SHA256SUMS.bundle',
            '--certificate-oidc-issuer',
            'https://token.actions.githubusercontent.com',
            '--certificate-identity-regexp',
            '^https://github\\.com/cutver/cutver/\\.github/workflows/release\\.yml@refs/(heads/main|tags/v.+)$',
            '/tmp/SHA256SUMS'
        ]);
    });

    it('formats clear error messages for invalid configuration and missing bundle', () => {
        const configError = signatureRequiresChecksumMessage();
        assert.match(configError, /verify-signature/);
        assert.match(configError, /verify-checksum/);

        const bundleError = missingSignatureBundleMessage('2.3.0', 'https://example.invalid/SHA256SUMS.bundle');
        assert.match(bundleError, /SHA256SUMS\.bundle/);
        assert.match(bundleError, /v2\.3\.0/);
        assert.match(bundleError, /https:\/\/example\.invalid\/SHA256SUMS\.bundle/);
    });
});

describe('verifyChecksumsSignature', () => {
    it('succeeds when cosign exits 0 and configures listeners and ignoreReturnCode', async () => {
        let capturedCmd = '';
        let capturedArgs: string[] | undefined;
        let capturedOptions: ExecOptions | undefined;

        await verifyChecksumsSignature(
            '/tmp/SHA256SUMS',
            '/tmp/SHA256SUMS.bundle',
            'cutver',
            'cutver',
            async (cmd, args, options) => {
                capturedCmd = cmd;
                capturedArgs = args;
                capturedOptions = options;
                options?.listeners?.stdout?.(Buffer.from('Verified OK\n'));
                return 0;
            }
        );

        assert.equal(capturedCmd, 'cosign');
        assert.deepEqual(
            capturedArgs,
            buildCosignVerifyArgs('/tmp/SHA256SUMS', '/tmp/SHA256SUMS.bundle', 'cutver', 'cutver')
        );
        assert.equal(capturedOptions?.ignoreReturnCode, true);
        assert.equal(typeof capturedOptions?.listeners?.stdout, 'function');
        assert.equal(typeof capturedOptions?.listeners?.stderr, 'function');
    });

    it('throws an actionable error when cosign spawn fails with ENOENT', async () => {
        await assert.rejects(
            () => verifyChecksumsSignature(
                '/tmp/SHA256SUMS',
                '/tmp/SHA256SUMS.bundle',
                'cutver',
                'cutver',
                async () => {
                    const error = Object.assign(new Error('spawn cosign ENOENT'), { code: 'ENOENT' });
                    throw error;
                }
            ),
            (error: Error) => {
                assert.match(error.message, /cosign/i);
                assert.match(error.message, /sigstore\/cosign-installer@v3/);
                return true;
            }
        );
    });

    it('throws an actionable error when @actions/exec cannot locate cosign', async () => {
        await assert.rejects(
            () => verifyChecksumsSignature(
                '/tmp/SHA256SUMS',
                '/tmp/SHA256SUMS.bundle',
                'cutver',
                'cutver',
                async () => {
                    throw new Error('Unable to locate executable file: cosign. Please verify either the file path exists or the file can be found within a directory specified by the PATH environment variable.');
                }
            ),
            (error: Error) => {
                assert.match(error.message, /cosign/i);
                assert.match(error.message, /sigstore\/cosign-installer@v3/);
                return true;
            }
        );
    });

    it('fails closed with stderr detail when cosign exits non-zero', async () => {
        await assert.rejects(
            () => verifyChecksumsSignature(
                '/tmp/SHA256SUMS',
                '/tmp/SHA256SUMS.bundle',
                'cutver',
                'cutver',
                async (_cmd, _args, options) => {
                    options?.listeners?.stderr?.(Buffer.from('Error: invalid signature digest\n'));
                    return 1;
                }
            ),
            (error: Error) => {
                assert.match(error.message, /code 1/);
                assert.match(error.message, /invalid signature digest/);
                return true;
            }
        );
    });
});
