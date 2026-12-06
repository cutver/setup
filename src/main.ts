import * as core from '@actions/core';
import { PlatformFactory } from './factory/platform-factory';
import { CutverInstaller } from './services/installer';

async function run(): Promise<void> {
    try {
        const rawVersion = core.getInput('version') || 'latest';
        const token = core.getInput('github-token');
        const useCache = core.getBooleanInput('cache');
        const plugins = core.getBooleanInput('plugins');
        const libc = core.getInput('libc') || 'auto';
        const verifyChecksum = core.getBooleanInput('verify-checksum');

        if (!plugins) {
            core.warning('plugins=false pide el archivo lean (cutver-<version>-<slug>), que los releases cortados por cutver 0.24.0 o posterior ya no publican. Dejalo solo junto a una versión anterior fijada en `version`.');
        }

        const strategy = await PlatformFactory.create(libc);

        const installer = new CutverInstaller('cutver', 'cutver', strategy);

        const { path: installedPath, version } = await installer.install(rawVersion, token, useCache, plugins, verifyChecksum);

        core.addPath(installedPath);
        core.setOutput('installed-version', version);

        core.info('cutver configurado con éxito en el runner.');
    } catch (error) {
        if (error instanceof Error) {
            core.setFailed(error.message);
        }
    }
}

run();
