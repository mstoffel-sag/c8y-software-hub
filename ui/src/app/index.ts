import '../assets/software-hub.css';
import { NavigatorNode, gettext, hookActionBar, hookNavigator, hookRoute, hookTab } from '@c8y/ngx-components';
import { RepositoryLabelFactory } from './software-hub/repository-label';
import { HUB_ROOT, SoftwareHubTabFactory } from './software-hub/tabs.factory';

/** Adds Management > Software hub to Device Management. */
export const softwareHubProviders = [
  hookNavigator(
    new NavigatorNode({
      path: `${HUB_ROOT}/browse`,
      label: gettext('Software hub'),
      icon: 'cloud-download',
      parent: gettext('Management'),
      priority: 25,
      routerLinkExact: false,
    }),
  ),
  hookRoute([
    { path: HUB_ROOT, redirectTo: `${HUB_ROOT}/browse`, pathMatch: 'full' },
    { path: `${HUB_ROOT}/browse`, loadComponent: () => import('./software-hub/browse.component').then((m) => m.BrowseComponent) },
    { path: `${HUB_ROOT}/catalogs`, loadComponent: () => import('./software-hub/catalogs.component').then((m) => m.CatalogsComponent) },
    { path: `${HUB_ROOT}/imported`, loadComponent: () => import('./software-hub/imported.component').then((m) => m.ImportedComponent) },
    {
      path: `${HUB_ROOT}/packages/:owner/:sourceId`,
      loadComponent: () => import('./software-hub/package-detail.component').then((m) => m.PackageDetailComponent),
    },
  ]),
  hookTab(SoftwareHubTabFactory),
  // "From software hub" label on imported items in the software and firmware repositories
  hookActionBar(RepositoryLabelFactory),
];
