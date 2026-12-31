import * as core from '@actions/core';
import * as tc from '@actions/tool-cache';
import * as path from 'node:path';
import * as os from 'node:os';
import * as fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import type { IPlatformStrategy } from '../types/platform';
import {
    CHECKSUM_ASSET_NAME,
    findExpectedChecksum,
    mismatchedChecksumMessage,
    missingChecksumEntryMessage,
    missingChecksumFileMessage,
    sha256Matches,
    shouldVerifyChecksum
} from '#services/checksum';
import { resolveInstalledBinaries } from '#services/plugins';
import {
    BUNDLE_ASSET_NAME,
    missingSignatureBundleMessage,
    signatureRequiresChecksumMessage,
    verifyChecksumsSignature
} from '#services/signature';
import {
    buildAuthHeader,
    buildGitHubHeaders,
    parseVersionSpec,
    selectMatchingReleaseEntry,
    stripTagPrefix,
    type GitHubRelease,
    type ResolvedRelease,
    type VersionSpec
} from '#services/version';

export interface InstallResult {
    readonly path: string;
    readonly version: string;
    readonly cutverPath: string;
    readonly cutverMcpPath: string;
}

export class CutverInstaller {
    private readonly repoOwner: string;
    private readonly repoName: string;
    private readonly strategy: IPlatformStrategy;

    constructor(repoOwner: string, repoName: string, strategy: IPlatformStrategy) {
        this.repoOwner = repoOwner;
        this.repoName = repoName;
        this.strategy = strategy;
    }

    async resolveLatestRelease(token?: string, bypassCache = false): Promise<ResolvedRelease> {
        const headers = buildGitHubHeaders(token, bypassCache);
        const url = bypassCache
            ? `https://api.github.com/repos/${this.repoOwner}/${this.repoName}/releases/latest?_ts=${Date.now()}`
            : `https://api.github.com/repos/${this.repoOwner}/${this.repoName}/releases/latest`;

        const response = await fetch(url, { headers });

        if (!response.ok) {
            throw new Error(`Failed to query latest release from GitHub API (${response.status} ${response.statusText}).`);
        }

        const data = (await response.json()) as { tag_name: string };
        const tag = data.tag_name.trim();
        return { version: stripTagPrefix(tag), tag };
    }

    async resolveLatestVersion(token?: string, bypassCache = false): Promise<string> {
        return (await this.resolveLatestRelease(token, bypassCache)).version;
    }

    async resolveRelease(requestedVersion: string, token?: string, bypassCache = false): Promise<ResolvedRelease> {
        const spec = parseVersionSpec(requestedVersion);

        if (spec.kind === 'exact') {
            return { version: spec.version, tag: spec.tag ?? `v${spec.version}` };
        }

        if (spec.kind === 'latest') {
            return await this.resolveLatestRelease(token, bypassCache);
        }

        return await this.resolveVersionRange(requestedVersion, spec, token, bypassCache);
    }

    async resolveVersion(requestedVersion: string, token?: string, bypassCache = false): Promise<string> {
        return (await this.resolveRelease(requestedVersion, token, bypassCache)).version;
    }

    async install(
        requestedVersion: string,
        token?: string,
        useCache = true,
        plugins = false,
        verifyChecksum?: boolean,
        verifySignature = false
    ): Promise<InstallResult> {
        if (verifySignature && !shouldVerifyChecksum(verifyChecksum)) {
            throw new Error(signatureRequiresChecksumMessage());
        }

        const { version, tag } = await this.resolveRelease(requestedVersion, token, !useCache);

        const toolName = plugins ? 'cutver-plugins' : 'cutver';
        const prefix = plugins ? 'cutver-plugins' : 'cutver';

        core.info(`Resolved ${toolName} version: ${tag}`);

        if (useCache) {
            let toolDirectory = tc.find(toolName, version, this.strategy.slug);
            if (!toolDirectory && this.strategy.legacyTarget) {
                toolDirectory = tc.find(toolName, version, this.strategy.legacyTarget);
            }

            if (toolDirectory) {
                core.info(`${toolName} v${version} found in local tool-cache.`);
                const binaries = await resolveInstalledBinaries(toolDirectory, this.strategy.binaryFileName);
                return { path: toolDirectory, version, ...binaries };
            }
        } else {
            core.info('Bypassing local tool-cache due to cache=false.');
        }

        const primaryAssetName = this.strategy.getAssetFileName(version, false, plugins);
        const primaryUrl = `https://github.com/${this.repoOwner}/${this.repoName}/releases/download/${tag}/${primaryAssetName}`;

        let archivePath: string;
        let downloadedAssetName = primaryAssetName;
        try {
            core.info(`Downloading binary from: ${primaryUrl}`);
            archivePath = await this.downloadArchive(primaryUrl, token);
        } catch (error) {
            if (this.strategy.legacyTarget) {
                const legacyAssetName = this.strategy.getAssetFileName(version, true, plugins);
                const legacyUrl = `https://github.com/${this.repoOwner}/${this.repoName}/releases/download/${tag}/${legacyAssetName}`;
                core.warning(`Primary asset download failed (${primaryAssetName}). Trying legacy fallback: ${legacyUrl}`);
                archivePath = await this.downloadArchive(legacyUrl, token);
                downloadedAssetName = legacyAssetName;
            } else {
                throw error;
            }
        }

        if (shouldVerifyChecksum(verifyChecksum)) {
            await this.verifyArchiveChecksum(version, downloadedAssetName, archivePath, token, verifySignature, tag);
        } else {
            core.warning('SHA-256 integrity verification skipped (verify-checksum=false).');
        }

        core.info('Extracting archive...');
        const extractedRoot = await this.strategy.extract(archivePath);

        const candidates = [
            extractedRoot,
            path.join(extractedRoot, `${prefix}-${version}-${this.strategy.slug}`),
            ...(this.strategy.legacyTarget ? [path.join(extractedRoot, `${prefix}-${version}-${this.strategy.legacyTarget}`)] : []),
            path.join(extractedRoot, `cutver-${version}-${this.strategy.slug}`)
        ];

        let finalBinaryDir = extractedRoot;
        for (const candidate of candidates) {
            try {
                const stats = await fs.stat(path.join(candidate, this.strategy.binaryFileName));
                if (stats.isFile()) {
                    finalBinaryDir = candidate;
                    break;
                }
            } catch {
                // Ignore missing file check and proceed to next candidate
            }
        }

        const extractedBinaries = await resolveInstalledBinaries(finalBinaryDir, this.strategy.binaryFileName);
        await this.strategy.preparePermissions(extractedBinaries.cutverPath);
        if (extractedBinaries.cutverMcpPath) {
            await this.strategy.preparePermissions(extractedBinaries.cutverMcpPath);
        }

        let toolDirectory = finalBinaryDir;
        if (useCache) {
            core.info('Caching tool in runner tool-cache...');
            toolDirectory = await tc.cacheDir(finalBinaryDir, toolName, version, this.strategy.slug);
        }

        const binaries = toolDirectory === finalBinaryDir
            ? extractedBinaries
            : await resolveInstalledBinaries(toolDirectory, this.strategy.binaryFileName);

        return { path: toolDirectory, version, ...binaries };
    }

    private async resolveVersionRange(requestedVersion: string, spec: VersionSpec, token?: string, bypassCache = false): Promise<ResolvedRelease> {
        const headers = buildGitHubHeaders(token, bypassCache);
        const url = bypassCache
            ? `https://api.github.com/repos/${this.repoOwner}/${this.repoName}/releases?per_page=100&_ts=${Date.now()}`
            : `https://api.github.com/repos/${this.repoOwner}/${this.repoName}/releases?per_page=100`;

        const response = await fetch(url, { headers });
        if (!response.ok) {
            throw new Error(`Failed to query releases from GitHub API (${response.status} ${response.statusText}). Pass github-token if you hit rate limits.`);
        }

        const releases = (await response.json()) as GitHubRelease[];
        const matched = selectMatchingReleaseEntry(releases, spec);
        if (!matched) {
            throw new Error(`No stable release found in ${this.repoOwner}/${this.repoName} matching version spec "${requestedVersion.trim()}".`);
        }

        return matched;
    }

    /**
     * Downloads a release asset to disk and returns its local path.
     *
     * Exposed as an instance method so unit tests can replace it without network
     * access; in production it always delegates to `tc.downloadTool`.
     */
    private async downloadArchive(url: string, token?: string): Promise<string> {
        return await tc.downloadTool(url, undefined, buildAuthHeader(token));
    }

    /**
     * Verifies the downloaded `SHA256SUMS` file against its Cosign bundle.
     *
     * Exposed as an instance method so unit tests can replace it without
     * requiring a `cosign` binary on the runner.
     */
    private async verifySignature(checksumsPath: string, bundlePath: string): Promise<void> {
        await verifyChecksumsSignature(checksumsPath, bundlePath, this.repoOwner, this.repoName);
    }

    /**
     * Verifies the downloaded archive against `SHA256SUMS` from the same release.
     *
     * When `verifySignature` is enabled, `SHA256SUMS` is verified against
     * `SHA256SUMS.bundle` before its contents are trusted or parsed.
     *
     * Fails closed: if the release does not publish checksums (or the bundle
     * when required), signature verification fails, the downloaded asset is
     * omitted, or the digest mismatches, an error is thrown before extraction runs.
     */
    private async verifyArchiveChecksum(
        version: string,
        assetName: string,
        archivePath: string,
        token?: string,
        verifySignature = false,
        tag = `v${version}`
    ): Promise<void> {
        const checksumUrl = `https://github.com/${this.repoOwner}/${this.repoName}/releases/download/${tag}/${CHECKSUM_ASSET_NAME}`;
        const headers = buildGitHubHeaders(token);

        core.info(`Downloading checksums from: ${checksumUrl}`);
        const response = await fetch(checksumUrl, { headers });
        if (!response.ok) {
            throw new Error(missingChecksumFileMessage(version, checksumUrl));
        }

        const checksumContent = await response.text();

        if (verifySignature) {
            const bundleUrl = `https://github.com/${this.repoOwner}/${this.repoName}/releases/download/${tag}/${BUNDLE_ASSET_NAME}`;
            core.info(`Downloading signature bundle from: ${bundleUrl}`);
            const bundleResponse = await fetch(bundleUrl, { headers });
            if (!bundleResponse.ok) {
                throw new Error(missingSignatureBundleMessage(version, bundleUrl));
            }

            const bundleBytes = Buffer.from(await bundleResponse.arrayBuffer());
            const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'cutver-sig-'));
            try {
                const checksumsPath = path.join(tempDir, CHECKSUM_ASSET_NAME);
                const bundlePath = path.join(tempDir, BUNDLE_ASSET_NAME);
                await fs.writeFile(checksumsPath, checksumContent, 'utf8');
                await fs.writeFile(bundlePath, bundleBytes);

                core.info(`Verifying ${CHECKSUM_ASSET_NAME} signature with cosign...`);
                await this.verifySignature(checksumsPath, bundlePath);
                core.info(`Verified Cosign signature for ${CHECKSUM_ASSET_NAME}.`);
            } finally {
                await fs.rm(tempDir, { recursive: true, force: true });
            }
        }

        const expectedChecksum = findExpectedChecksum(checksumContent, assetName);
        if (!expectedChecksum) {
            throw new Error(missingChecksumEntryMessage(version, assetName));
        }

        core.info(`Computing SHA-256 for ${assetName}...`);
        const actualChecksum = await computeFileSha256(archivePath);
        if (!sha256Matches(expectedChecksum, actualChecksum)) {
            throw new Error(mismatchedChecksumMessage(assetName, expectedChecksum, actualChecksum));
        }

        core.info(`Verified SHA-256 for ${assetName}: ${expectedChecksum}`);
    }
}

/** Computes the SHA-256 digest of a file without loading it fully into memory. */
async function computeFileSha256(filePath: string): Promise<string> {
    const hash = createHash('sha256');
    await pipeline(createReadStream(filePath), hash);
    return hash.digest('hex');
}
