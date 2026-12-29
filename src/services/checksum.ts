/**
 * SHA-256 integrity verification for release archives downloaded by the action.
 *
 * This module is pure: it performs no network or filesystem I/O so the rules can
 * be tested without a runner or a real release. Downloading and hashing live in
 * `installer.ts`.
 */

/** Name of the release asset that publishes SHA-256 digests. */
export const CHECKSUM_ASSET_NAME = 'SHA256SUMS';

/** Name of the action input that allows callers to opt out of verification. */
export const VERIFY_CHECKSUM_INPUT = 'verify-checksum';

/** A full hexadecimal SHA-256 digest. */
const SHA256_HEX_PATTERN = /^[0-9a-f]{64}$/i;

/** A `SHA256SUMS` line: "<digest>  <name>" or "<digest> *<name>". */
const CHECKSUM_LINE_PATTERN = /^([0-9a-f]{64})[ \t]+\*?(.+)$/i;

/**
 * Finds the expected digest for `assetName` inside `SHA256SUMS`.
 *
 * Returns the lowercase digest, or `undefined` when the asset is absent so the
 * caller fails closed.
 */
export function findExpectedChecksum(checksumFileContent: string, assetName: string): string | undefined {
    const normalizedAssetName = normalizeFileName(assetName);

    for (const rawLine of checksumFileContent.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (line.length === 0 || line.startsWith('#')) {
            continue;
        }

        const match = CHECKSUM_LINE_PATTERN.exec(line);
        if (!match) {
            continue;
        }

        const digest = match[1];
        const fileName = match[2];
        if (digest === undefined || fileName === undefined) {
            continue;
        }

        if (normalizeFileName(fileName) === normalizedAssetName) {
            return digest.toLowerCase();
        }
    }

    return undefined;
}

/**
 * Compares an expected digest against a computed digest, ignoring case and
 * surrounding whitespace. Non-hex expected values always fail closed.
 */
export function sha256Matches(expected: string, actual: string): boolean {
    const normalizedExpected = expected.trim().toLowerCase();
    const normalizedActual = actual.trim().toLowerCase();

    return SHA256_HEX_PATTERN.test(normalizedExpected) && normalizedExpected === normalizedActual;
}

/**
 * Determines whether archive verification should run. Verification is enabled
 * by default and skipped only on an explicit `false`.
 */
export function shouldVerifyChecksum(verifyChecksum: boolean | undefined): boolean {
    return verifyChecksum !== false;
}

/** Error message when a computed digest does not match the published digest. */
export function mismatchedChecksumMessage(assetName: string, expected: string, actual: string): string {
    return `SHA-256 verification failed for ${assetName}: expected ${expected.trim().toLowerCase()}, got ${actual.trim().toLowerCase()}. Archive was not extracted.`;
}

/** Error message when a release does not publish `SHA256SUMS`. */
export function missingChecksumFileMessage(version: string, checksumUrl: string): string {
    return `${CHECKSUM_ASSET_NAME} was not found for release v${version} (${checksumUrl}). The download cannot be verified; set ${VERIFY_CHECKSUM_INPUT}: false to skip verification (not recommended).`;
}

/** Error message when `SHA256SUMS` omits the downloaded asset. */
export function missingChecksumEntryMessage(version: string, assetName: string): string {
    return `${CHECKSUM_ASSET_NAME} for release v${version} does not contain an entry for ${assetName}. The download cannot be verified; set ${VERIFY_CHECKSUM_INPUT}: false to skip verification (not recommended).`;
}

/** Normalizes a filename entry from `SHA256SUMS` before comparison. */
function normalizeFileName(fileName: string): string {
    return fileName.trim().replace(/^\.\//, '');
}
