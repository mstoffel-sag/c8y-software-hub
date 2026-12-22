import '../assets/software-hub.css';
import { NavigatorNode, gettext, hookActionBar, hookNavigator, hookRoute, hookTab } from '@c8y/ngx-components';
import { RepositoryLabelFactory } from './software-hub/repository-label';
import { HUB_ROOT, SoftwareHubTabFactory, hubStartGuard, movedTo } from './software-hub/tabs.factory';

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
    { path: HUB_ROOT, pathMatch: 'full', canActivate: [hubStartGuard], children: [] },
    { path: `${HUB_ROOT}/in-tenant`, loadComponent: () => import('./software-hub/in-tenant.component').then((m) => m.InTenantComponent) },
    { path: `${HUB_ROOT}/add`, loadComponent: () => import('./software-hub/add-from-hub.component').then((m) => m.AddFromHubComponent) },
    { path: `${HUB_ROOT}/catalogs`, loadComponent: () => import('./software-hub/catalogs.component').then((m) => m.CatalogsComponent) },
    { path: `${HUB_ROOT}/publish`, loadComponent: () => import('./software-hub/my-catalogs.component').then((m) => m.MyCatalogsComponent) },
    {
      path: `${HUB_ROOT}/publish/:id`,
      loadComponent: () => import('./software-hub/catalog-packages.component').then((m) => m.CatalogPackagesComponent),
    },
    {
      path: `${HUB_ROOT}/packages/:owner/:sourceId`,
      loadComponent: () => import('./software-hub/package-detail.component').then((m) => m.PackageDetailComponent),
    },
    // Tabs of 0.5.1 and older, for bookmarks
    { path: `${HUB_ROOT}/imported`, canActivate: [movedTo('in-tenant', { origin: 'hub' })], children: [] },
    { path: `${HUB_ROOT}/software`, canActivate: [movedTo('in-tenant', { kind: 'software' })], children: [] },
    { path: `${HUB_ROOT}/firmware`, canActivate: [movedTo('in-tenant', { kind: 'firmware' })], children: [] },
    { path: `${HUB_ROOT}/browse`, canActivate: [movedTo('add')], children: [] },
    { path: `${HUB_ROOT}/my-catalogs`, canActivate: [movedTo('publish')], children: [] },
    { path: `${HUB_ROOT}/my-catalogs/:id`, canActivate: [movedTo('publish')], children: [] },
  ]),
  hookTab(SoftwareHubTabFactory),
  // "From software hub" label on imported items in the software and firmware repositories
  hookActionBar(RepositoryLabelFactory),
];
