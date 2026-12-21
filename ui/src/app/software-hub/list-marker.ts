import { Injectable, NgZone, inject } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { InventoryService } from '@c8y/client';
import { filter } from 'rxjs';
import { HubService } from './hub.service';

/*
 * Marks hub items in Device Management's software and firmware lists.
 *
 * Device Management hard-codes those lists' columns and offers no hook for them, so this
 * decorates the rendered name cells instead: it looks for the name links that
 * c8y-repository-item-name-cell-renderer draws and adds an icon after the ones that point at
 * a hub item. If a Device Management update changes that markup, the icon simply stops
 * appearing; nothing else depends on it.
 */
const NAME_LINK = 'c8y-repository-item-name-cell-renderer a[href^="#/software/"], c8y-repository-item-name-cell-renderer a[href^="#/firmware/"]';
const LIST_ROUTE = /^\/(software|firmware)\/?(?:[?#]|$)/;
const MARK = 'hubMarked';

interface HubItem {
  merged: boolean;
  catalogId: string;
  deprecated: boolean;
}

@Injectable({ providedIn: 'root' })
export class HubListMarker {
  private router = inject(Router);
  private inventory = inject(InventoryService);
  private hub = inject(HubService);
  private zone = inject(NgZone);
  private items = new Map<string, HubItem>();
  private catalogNames = new Map<string, string>();
  private observer?: MutationObserver;
  private scheduled = false;
  private started = false;

  /** Called once; safe to call again. */
  start() {
    if (this.started) return;
    this.started = true;
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(() => this.onRoute());
    this.onRoute();
  }

  private async onRoute() {
    if (!LIST_ROUTE.test(this.router.url)) {
      this.observer?.disconnect();
      this.observer = undefined;
      return;
    }
    await this.load(); // reload on every visit, so new imports show without a page reload
    this.zone.runOutsideAngular(() => {
      this.observer ??= new MutationObserver(() => this.schedule());
      this.observer.observe(document.body, { childList: true, subtree: true });
    });
    this.schedule();
  }

  private async load() {
    try {
      const { data } = await this.inventory.list({
        query: "$filter=(has(c8y_SoftwareHubSource) and (type eq 'c8y_Software' or type eq 'c8y_Firmware'))",
        pageSize: 2000,
        withParents: false,
      });
      this.items = new Map(
        data
          .filter((mo) => mo['c8y_SoftwareHubSource']?.sourceId)
          .map((mo) => [String(mo.id), {
              merged: mo['c8y_SoftwareHubSource'].merged === true,
              catalogId: String(mo['c8y_SoftwareHubSource'].catalogId),
              deprecated: mo['c8y_SoftwareHubSource'].deprecated === true,
            }]),
      );
    } catch {
      this.items = new Map();
    }
    if (this.items.size && !this.catalogNames.size) {
      try {
        this.catalogNames = new Map((await this.hub.offeredCatalogs()).map((c) => [c.id, c.name]));
      } catch {
        /* the icon still shows without the catalog name */
      }
    }
  }

  private schedule() {
    if (this.scheduled) return;
    this.scheduled = true;
    requestAnimationFrame(() => {
      this.scheduled = false;
      this.decorate();
    });
  }

  private decorate() {
    document.querySelectorAll<HTMLAnchorElement>(NAME_LINK).forEach((a) => {
      const id = a.getAttribute('href')!.split('/')[2];
      const item = this.items.get(id);
      const existing = a.nextElementSibling?.classList.contains('hub-list-mark') ? a.nextElementSibling : null;
      // Rows are reused when the grid pages or filters, so re-check each link against its current id.
      if (a.dataset[MARK] === id && !!existing === !!item) return;
      existing?.remove();
      a.dataset[MARK] = id;
      if (!item) return;
      const icon = document.createElement('i');
      icon.className = `hub-list-mark icon c8y-icon dlt-c8y-icon-cloud-download m-l-4 ${item.deprecated ? 'text-danger' : 'text-info'}`;
      const catalog = this.catalogNames.get(item.catalogId);
      const what = item.deprecated
        ? 'From software hub, withdrawn by its owner'
        : item.merged
          ? 'Includes software hub versions'
          : 'From software hub';
      icon.title = catalog ? `${what} · ${catalog}` : what;
      icon.setAttribute('aria-label', icon.title);
      icon.setAttribute('role', 'img');
      a.after(icon);
    });
  }
}
