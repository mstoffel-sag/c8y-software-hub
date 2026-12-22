import { Injectable, inject } from '@angular/core';
import { CanActivateFn, Params, Router } from '@angular/router';
import { Tab, TabFactory, gettext } from '@c8y/ngx-components';
import { HubService, OwnerInfo } from './hub.service';

export const HUB_ROOT = 'software-hub';

/**
 * Tabs of the Software hub: In this tenant for everyone, Add from hub and Catalogs for tenants that
 * can subscribe to catalogs, Publish for catalog owners. In platform mode an enterprise has all four. Older hubs
 * don't send `subscriber`, so it defaults to "not an owner".
 */
@Injectable()
export class SoftwareHubTabFactory implements TabFactory {
  private router = inject(Router);
  private hub = inject(HubService);

  async get(): Promise<Tab[]> {
    if (!this.router.url.startsWith(`/${HUB_ROOT}/`)) return [];
    const info = await this.hub.owner();
    const tabs: Tab[] = [{ path: `${HUB_ROOT}/in-tenant`, label: gettext('In this tenant'), icon: 'c8y-tools', priority: 30 } as Tab];
    if (isSubscriber(info)) {
      tabs.push({ path: `${HUB_ROOT}/add`, label: gettext('Add from hub'), icon: 'cloud-download', priority: 20 } as Tab);
      tabs.push({ path: `${HUB_ROOT}/catalogs`, label: gettext('Catalogs'), icon: 'list', priority: 15 } as Tab);
    }
    if (info.owner) tabs.push({ path: `${HUB_ROOT}/publish`, label: gettext('Publish'), icon: 'book', priority: 10 } as Tab);
    return tabs;
  }
}

const isSubscriber = (info: OwnerInfo) => info.subscriber ?? !info.owner;

/** Opens Publish for a tenant that only owns catalogs, and In this tenant for everyone else. */
export const hubStartGuard = async () => {
  const router = inject(Router);
  const info = await inject(HubService).owner();
  return router.createUrlTree(['/', HUB_ROOT, isSubscriber(info) ? 'in-tenant' : 'publish']);
};

/** Sends links to the tabs of 0.5.1 and older to where their content is now. */
export const movedTo =
  (path: string, queryParams: Params = {}): CanActivateFn =>
  (route) =>
    inject(Router).createUrlTree(['/', HUB_ROOT, path, ...(route.params['id'] ? [route.params['id']] : [])], { queryParams });
