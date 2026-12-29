import * as core from '@actions/core';
import { PlatformFactory } from './factory/platform-factory';
import { CutverInstaller } from './services/installer';
import { restorePlugins } from '#services/plugins';

async function run(): Promise<void> {
    try {
        const rawVersion = core.getInput('version') || 'latest';
        const token = core.getInput('github-token');
        const useCache = core.getBooleanInput('cache');
        const plugins = core.getBooleanInput('plugins');
        const libc = core.getInput('libc') || 'auto';
        const verifyChecksum = core.getBooleanInput('verify-checksum');
        const verifySignature = core.getBooleanInput('verify-signature');
        const restorePluginsInput = core.getBooleanInput('restore-plugins');

        if (!plugins) {
            core.warning('plugins=false requests the lean archive (cutver-<version>-<slug>), which releases cut by cutver 1.0.0 and later no longer publish. Keep it only alongside an older version pinned in `version`.');
        }

        const strategy = await PlatformFactory.create(libc);

        const installer = new CutverInstaller('cutver', 'cutver', strategy);

        const { path: installedPath, version, cutverPath, cutverMcpPath } = await installer.install(
            rawVersion,
            token,
            useCache,
            plugins,
            verifyChecksum,
            verifySignature
        );

        core.addPath(installedPath);
        core.setOutput('installed-version', version);
        core.setOutput('cutver-path', cutverPath);
        core.setOutput('cutver-mcp-path', cutverMcpPath);

        if (restorePluginsInput) {
            await restorePlugins(cutverPath, token);
        }

        core.info('cutver configured successfully on the runner.');
    } catch (error) {
        if (error instanceof Error) {
            core.setFailed(error.message);
        }
    }
}

run();
