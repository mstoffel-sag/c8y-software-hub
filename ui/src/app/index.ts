import '../assets/software-hub.css';
import { NavigatorNode, gettext, hookActionBar, hookNavigator, hookRoute, hookTab } from '@c8y/ngx-components';
import { RepositoryLabelFactory } from './software-hub/repository-label';
import { SWITCH_PATH, SoftwareListActionFactory, SwitchListComponent } from './software-hub/software-list-takeover';
import { HUB_ROOT, SoftwareHubTabFactory, hubStartGuard } from './software-hub/tabs.factory';

/** Adds Management > Software hub to Device Management. */
export const softwareHubProviders = [
  hookNavigator(
    new NavigatorNode({
      path: HUB_ROOT,
      label: gettext('Software hub'),
      icon: 'cloud-download',
      parent: gettext('Management'),
      priority: 25,
      routerLinkExact: false,
    }),
  ),
  hookRoute([
    // Owners land on My catalogs, subscribers on Browse.
    { path: HUB_ROOT, pathMatch: 'full', canActivate: [hubStartGuard], children: [] },
    { path: `${HUB_ROOT}/my-catalogs`, loadComponent: () => import('./software-hub/my-catalogs.component').then((m) => m.MyCatalogsComponent) },
    {
      path: `${HUB_ROOT}/my-catalogs/:id`,
      loadComponent: () => import('./software-hub/catalog-packages.component').then((m) => m.CatalogPackagesComponent),
    },
    { path: `${HUB_ROOT}/browse`, loadComponent: () => import('./software-hub/browse.component').then((m) => m.BrowseComponent) },
    { path: `${HUB_ROOT}/catalogs`, loadComponent: () => import('./software-hub/catalogs.component').then((m) => m.CatalogsComponent) },
    { path: `${HUB_ROOT}/imported`, loadComponent: () => import('./software-hub/imported.component').then((m) => m.ImportedComponent) },
    {
      path: `${HUB_ROOT}/packages/:owner/:sourceId`,
      loadComponent: () => import('./software-hub/package-detail.component').then((m) => m.PackageDetailComponent),
    },
    // Passed through when Software repository switches between the grouped and the standard list.
    { path: SWITCH_PATH, component: SwitchListComponent },
  ]),
  hookTab(SoftwareHubTabFactory),
  // "From software hub" label on imported items in the software and firmware repositories
  hookActionBar(RepositoryLabelFactory),
  // Management > Software repository shows the grouped list; also starts the takeover
  hookActionBar(SoftwareListActionFactory),
];
