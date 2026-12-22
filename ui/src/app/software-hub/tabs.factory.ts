import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Tab, TabFactory, gettext } from '@c8y/ngx-components';
import { HubService } from './hub.service';

export const HUB_ROOT = 'software-hub';

/**
 * Tabs of the Software hub view. A catalog owner gets My catalogs; a subscriber gets Browse, Catalogs and
 * Imported; both get Software and Firmware. In platform mode an enterprise tenant is both. Older hubs don't
 * send `subscriber`, so it defaults to "not an owner".
 */
@Injectable()
export class SoftwareHubTabFactory implements TabFactory {
  private router = inject(Router);
  private hub = inject(HubService);

  async get(): Promise<Tab[]> {
    if (!this.router.url.startsWith(`/${HUB_ROOT}/`)) return [];
    const info = await this.hub.owner();
    const tabs: Tab[] = [];
    if (info.owner) tabs.push({ path: `${HUB_ROOT}/my-catalogs`, label: gettext('My catalogs'), icon: 'book', priority: 40 } as Tab);
    if (info.subscriber ?? !info.owner) {
      tabs.push(
        { path: `${HUB_ROOT}/browse`, label: gettext('Browse'), icon: 'search', priority: 30 } as Tab,
        { path: `${HUB_ROOT}/catalogs`, label: gettext('Catalogs'), icon: 'book', priority: 20 } as Tab,
        { path: `${HUB_ROOT}/imported`, label: gettext('Imported'), icon: 'download', priority: 10 } as Tab,
      );
    }
    // The tenant's own repository items, for owners and subscribers
    tabs.push(
      { path: `${HUB_ROOT}/software`, label: gettext('Software'), icon: 'c8y-tools', priority: 8 } as Tab,
      { path: `${HUB_ROOT}/firmware`, label: gettext('Firmware'), icon: 'c8y-firmware', priority: 6 } as Tab,
    );
    return tabs;
  }
}

/** Opens My catalogs for an owner and Browse for everyone else. */
export const hubStartGuard = async () => {
  const hub = inject(HubService);
  const router = inject(Router);
  const { owner } = await hub.owner();
  return router.parseUrl(`/${HUB_ROOT}/${owner ? 'my-catalogs' : 'browse'}`);
};
