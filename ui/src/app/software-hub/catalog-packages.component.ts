import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { IManagedObject, InventoryService } from '@c8y/client';
import { AlertService, CoreModule } from '@c8y/ngx-components';
import { HUB_ROOT } from './tabs.factory';
import { HubService, OwnedCatalog } from './hub.service';

const PUBLISHED = 'c8y_SoftwareHubPublished';

interface Item {
  id: string;
  name: string;
  description?: string;
  kind: 'software' | 'firmware';
  softwareType?: string;
  deviceType?: string;
  published: boolean;
  /** Imported from the hub: publishing it is curation, which only some packages allow. */
  fromHub: boolean;
}

/** Packages of one owned catalog: tick items from the tenant's own repositories to publish them. */
@Component({
  selector: 'hub-catalog-packages',
  standalone: true,
  imports: [CoreModule, FormsModule, RouterLink],
  template: `
    <c8y-title>{{ catalog()?.name ?? ('Catalog' | translate) }}</c8y-title>
    @for (c of catalog() ? [catalog()!] : []; track c.id) {
      <c8y-breadcrumb>
        <c8y-breadcrumb-item icon="cloud-download" [label]="'Software hub' | translate" [path]="'/' + root + '/my-catalogs'"></c8y-breadcrumb-item>
        <c8y-breadcrumb-item [label]="c.name"></c8y-breadcrumb-item>
      </c8y-breadcrumb>
    }
    <div class="card content-fullpage">
      <div class="card-header separator">
        <h4 class="card-title">{{ 'Packages in this catalog' | translate }}</h4>
        <span class="m-l-8 text-muted">{{ publishedCount() }} / {{ items().length }}</span>
      </div>
      <div class="card-block p-b-0">
        <p class="text-muted">
          {{ 'Tick a package to publish it. Subscribed tenants see the change at once; packages they already imported stay with them when you withdraw one.' | translate }}
        </p>
        <p class="text-muted">
          <i c8yIcon="info-circle" class="m-r-4"></i>
          {{ 'Only packages in the repositories of this tenant are listed. To offer a new one, add it to the' | translate }}
          <a [routerLink]="['/software']">{{ 'software repository' | translate }}</a>
          {{ 'or' | translate }}
          <a [routerLink]="['/firmware']">{{ 'firmware repository' | translate }}</a>
          {{ 'first.' | translate }}
        </p>
        <div class="d-flex gap-8 m-b-8">
          <div class="input-group input-group-search" style="max-width: 320px">
            <input class="form-control" type="search" placeholder="{{ 'Search packages' | translate }}" [ngModel]="q()" (ngModelChange)="q.set($event)" />
            <span class="input-group-addon"><i c8yIcon="search"></i></span>
          </div>
          <div class="c8y-select-wrapper" style="max-width: 220px">
            <select class="form-control" [ngModel]="kind()" (ngModelChange)="kind.set($event)">
              <option value="">{{ 'Software and firmware' | translate }}</option>
              <option value="software">{{ 'Software' | translate }}</option>
              <option value="firmware">{{ 'Firmware' | translate }}</option>
            </select>
          </div>
          <label class="c8y-checkbox a-s-center m-l-8">
            <input type="checkbox" [ngModel]="onlyPublished()" (ngModelChange)="onlyPublished.set($event)" />
            <span></span>
            <span>{{ 'Only packages in this catalog' | translate }}</span>
          </label>
        </div>
      </div>
      @if (loading()) {
        <c8y-loading></c8y-loading>
      } @else {
        <table class="table table-striped hub-table">
          <thead>
            <tr>
              <th style="width: 1%">{{ 'In catalog' | translate }}</th>
              <th>{{ 'Name' | translate }}</th>
              <th>{{ 'Kind' | translate }}</th>
              <th>{{ 'Software type' | translate }}</th>
              <th>{{ 'Device type' | translate }}</th>
            </tr>
          </thead>
          <tbody>
            @for (i of shown(); track i.id) {
              <tr>
                <td class="text-center">
                  <label class="c8y-checkbox">
                    <input type="checkbox" [checked]="i.published" [disabled]="busy().has(i.id)" (change)="toggle(i)"
                      [attr.aria-label]="('Publish' | translate) + ' ' + i.name" />
                    <span></span>
                  </label>
                </td>
                <td>
                  <a [routerLink]="['/', i.kind, i.id]">{{ i.name }}</a>
                  @if (i.fromHub) {
                    <span class="tag tag--info m-l-4" [title]="'Imported from a management catalog. It can be published here only if management offers it to all tenants.' | translate">
                      {{ 'From hub' | translate }}
                    </span>
                  }
                  @if (i.description) {
                    <div class="text-muted small">{{ i.description }}</div>
                  }
                </td>
                <td>{{ i.kind }}</td>
                <td>{{ i.softwareType ?? '–' }}</td>
                <td>{{ i.deviceType ?? 'Any' }}</td>
              </tr>
            } @empty {
              <tr>
                <td colspan="5" class="text-muted">
                  {{ 'No packages match.' | translate }}
                  <a [routerLink]="['/software']">{{ 'Add software' | translate }}</a> ·
                  <a [routerLink]="['/firmware']">{{ 'Add firmware' | translate }}</a>
                </td>
              </tr>
            }
          </tbody>
        </table>
      }
    </div>
  `,
})
export class CatalogPackagesComponent implements OnInit {
  private hub = inject(HubService);
  private inventory = inject(InventoryService);
  private alert = inject(AlertService);
  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);
  readonly root = HUB_ROOT;
  catalog = signal<OwnedCatalog | null>(null);
  items = signal<Item[]>([]);
  loading = signal(true);
  busy = signal(new Set<string>());
  q = signal('');
  kind = signal('');
  onlyPublished = signal(false);
  publishedCount = computed(() => this.items().filter((i) => i.published).length);
  shown = computed(() => {
    const q = this.q().trim().toLowerCase();
    return this.items().filter(
      (i) =>
        (!this.kind() || i.kind === this.kind()) &&
        (!this.onlyPublished() || i.published) &&
        (!q || i.name.toLowerCase().includes(q) || (i.description ?? '').toLowerCase().includes(q)),
    );
  });

  ngOnInit() {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((p) => this.load(p.get('id')!));
  }

  async load(id: string) {
    this.loading.set(true);
    try {
      const [catalogs, { data }] = await Promise.all([
        this.hub.ownedCatalogs(),
        this.inventory.list({
          query: "$filter=(type eq 'c8y_Software' or type eq 'c8y_Firmware') $orderby=name",
          pageSize: 2000,
          withParents: false,
        }),
      ]);
      const catalog = catalogs.find((c) => c.id === id) ?? null;
      if (!catalog) this.alert.danger(`Catalog ${id} not found.`);
      this.catalog.set(catalog);
      this.items.set(data.map((mo) => this.toItem(mo, id)));
    } catch (e) {
      this.alert.addServerFailure(e);
    } finally {
      this.loading.set(false);
    }
  }

  private toItem(mo: IManagedObject, catalogId: string): Item {
    return {
      id: String(mo.id),
      name: mo['name'] ?? String(mo.id),
      description: mo['description'] || undefined,
      kind: mo['type'] === 'c8y_Firmware' ? 'firmware' : 'software',
      softwareType: mo['softwareType'] || undefined,
      deviceType: mo['c8y_Filter']?.type || undefined,
      published: (mo[PUBLISHED]?.catalogs ?? []).map(String).includes(catalogId),
      fromHub: !!mo['c8y_SoftwareHubSource'],
    };
  }

  async toggle(i: Item) {
    const c = this.catalog();
    if (!c) return;
    const next = !i.published;
    this.busy.update((s) => new Set(s).add(i.id));
    try {
      await this.hub.setPublished(c.id, i.id, next);
      this.items.update((all) => all.map((x) => (x.id === i.id ? { ...x, published: next } : x)));
      this.alert.success(next ? `Published ${i.name} in ${c.name}.` : `Withdrew ${i.name} from ${c.name}.`);
    } catch (e) {
      this.alert.addServerFailure(e);
      this.items.update((all) => [...all]); // re-render the checkbox in its old state
    } finally {
      this.busy.update((s) => {
        const n = new Set(s);
        n.delete(i.id);
        return n;
      });
    }
  }
}
