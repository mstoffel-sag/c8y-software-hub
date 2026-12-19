import type { ConfigurationOptions } from '@c8y/devkit';
import { version, name, license } from './package.json';

export default {
  runTime: {
    version,
    name: 'Software hub',
    contextPath: name,
    key: `${name}-key`,
    license,
    description: 'Browse catalogs of the software hub and import packages into the local repository.',
    package: 'plugin',
    isPackage: true,
    noAppSwitcher: true,
    // Lets `ng serve --shell devicemanagement` load this local build into the shell.
    remotes: { [name]: ['softwareHubProviders'] },
    exports: [
      {
        name: 'Software hub',
        module: 'softwareHubProviders',
        path: './src/app/index.ts',
        description: 'Adds Management > Software hub to Device Management: catalogs, browse, package detail and imported packages.',
      },
    ],
  },
  buildTime: {
    federation: [
      '@angular/animations',
      '@angular/cdk',
      '@angular/common',
      '@angular/compiler',
      '@angular/core',
      '@angular/forms',
      '@angular/platform-browser',
      '@angular/platform-browser-dynamic',
      '@angular/router',
      '@c8y/client',
      '@c8y/ngx-components',
      'ngx-bootstrap',
      '@ngx-translate/core',
      '@ngx-formly/core',
    ],
  },
} as const satisfies ConfigurationOptions;
