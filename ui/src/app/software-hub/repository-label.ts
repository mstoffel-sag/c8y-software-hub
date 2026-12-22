import { Component, Injectable, Injector, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { InventoryService } from '@c8y/client';
import { ActionBarFactory, ActionBarItem, CoreModule } from '@c8y/ngx-components';
import { Observable, filter, from, map, of, startWith, switchMap } from 'rxjs';
import { HubService } from './hub.service';
import { HubListMarker } from './list-marker';
import { HUB_ROOT } from './tabs.factory';
import { PIN_STATUS } from './text';

const SOURCE = 'c8y_SoftwareHubSource';
const ITEM_ROUTE = /^\/(software|firmware)\/(\d+)(?:[/?#]|$)/;

export interface HubOrigin {
  ownerTenant: string;
  sourceId: string;
  catalogName?: string;
  mode: 'pinned' | 'follow';
  merged: boolean;
}

/** The hub origin of the repository item on screen, shared between the factory and the label. */
@Injectable({ providedIn: 'root' })
export class HubOriginState {
  readonly origin = signal<HubOrigin | null>(null);
}

/** Shows "From software hub" in the action bar of software and firmware items imported through the hub. */
@Component({
  selector: 'hub-repository-label',
  standalone: true,
  imports: [CoreModule, RouterLink],
  host: { class: 'd-flex a-i-center p-l-16 p-r-16' },
  template: `
    @if (state.origin(); as o) {
      <a
        class="tag tag--info text-12"
        [routerLink]="['/', root, 'packages', o.ownerTenant, o.sourceId]"
        [title]="'Open this package in the Software hub' | translate"
      >
        <i c8yIcon="cloud-download" class="m-r-4"></i>
        <!-- A merged item is the tenant's own; only some of its versions came from the hub. -->
        {{ (o.merged ? 'Includes software hub versions' : 'From software hub') | translate }}
        @if (o.catalogName) { · {{ o.catalogName }} }
        · {{ pinStatus[o.mode] | translate }}
      </a>
    }
  `,
})
export class RepositoryLabelComponent {
  readonly pinStatus = PIN_STATUS;
  readonly state = inject(HubOriginState);
  readonly root = HUB_ROOT;
}

@Injectable()
export class RepositoryLabelFactory implements ActionBarFactory {
  private router = inject(Router);
  private inventory = inject(InventoryService);
  private hub = inject(HubService);
  private state = inject(HubOriginState);
  private injector = inject(Injector);
  private catalogNames?: Promise<Map<string, string>>;

  constructor() {
    // Action bar factories are created on app start, so this is where the list marker starts too.
    inject(HubListMarker).start();
  }

  get(): Observable<ActionBarItem[]> {
    return this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      startWith(null),
      map(() => ITEM_ROUTE.exec(this.router.url)?.[2] ?? null),
      switchMap((id) => (id ? from(this.lookup(id)) : of(null))),
      map((origin) => {
        this.state.origin.set(origin);
        return origin ? [{ placement: 'left', priority: 100, component: RepositoryLabelComponent, injector: this.injector } as ActionBarItem] : [];
      }),
    );
  }

  private async lookup(id: string): Promise<HubOrigin | null> {
    try {
      const { data } = await this.inventory.detail(id, { withParents: false });
      const src = data[SOURCE];
      if (!src?.sourceId) return null;
      const names = await this.names();
      return {
        ownerTenant: src.ownerTenant,
        sourceId: String(src.sourceId),
        catalogName: names.get(String(src.catalogId)),
        mode: src.mode === 'follow' ? 'follow' : 'pinned',
        merged: src.merged === true,
      };
    } catch {
      return null; // no access or not an inventory object: no label
    }
  }

  /** Catalog names, loaded once; the label still shows without them if the hub isn't reachable. */
  private names() {
    this.catalogNames ??= this.hub
      .offeredCatalogs()
      .then((cs) => new Map(cs.map((c) => [c.id, c.name])))
      .catch(() => new Map<string, string>());
    return this.catalogNames;
  }
}
