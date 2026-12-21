import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AlertService, CoreModule, ModalService, Status } from '@c8y/ngx-components';
import { HUB_ROOT } from './tabs.factory';
import { HubService, OwnedCatalog, Subtenant } from './hub.service';

interface Draft {
  id?: string;
  name: string;
  description: string;
  offerAll: boolean;
  tenants: Set<string>;
}

/** Catalogs this tenant owns: create, edit, delete, and see who subscribes. */
@Component({
  selector: 'hub-my-catalogs',
  standalone: true,
  imports: [CoreModule, FormsModule, RouterLink],
  template: `
    <c8y-title>{{ 'Software hub' | translate }}</c8y-title>
    <c8y-action-bar-item [placement]="'right'">
      <button class="btn btn-link" type="button" (click)="startCreate()" [disabled]="!!draft()">
        <i c8yIcon="plus-circle"></i>
        {{ 'New catalog' | translate }}
      </button>
    </c8y-action-bar-item>

    @if (draft(); as d) {
      <div class="card">
        <div class="card-header separator">
          <h4 class="card-title">{{ (d.id ? 'Edit catalog' : 'New catalog') | translate }}</h4>
        </div>
        <form class="card-block" #f="ngForm" (ngSubmit)="save()">
          <div class="row">
            <div class="col-md-6">
              <c8y-form-group>
                <label for="hubCatalogName">{{ 'Name' | translate }}</label>
                <input class="form-control" id="hubCatalogName" name="name" [(ngModel)]="d.name" required
                  placeholder="{{ 'e.g. Gateway base' | translate }}" />
              </c8y-form-group>
              <c8y-form-group>
                <label for="hubCatalogDescription">{{ 'Description' | translate }}</label>
                <input class="form-control" id="hubCatalogDescription" name="description" [(ngModel)]="d.description"
                  placeholder="{{ 'e.g. Base packages for all gateways' | translate }}" />
              </c8y-form-group>
            </div>
            <div class="col-md-6">
              <div class="legend form-block">{{ 'Offered to' | translate }}</div>
              <label class="c8y-radio">
                <input type="radio" name="offer" [value]="true" [(ngModel)]="d.offerAll" />
                <span></span>
                <span>{{ (platformHost() ? 'All tenants' : 'All subtenants') | translate }}</span>
              </label>
              <label class="c8y-radio">
                <input type="radio" name="offer" [value]="false" [(ngModel)]="d.offerAll" />
                <span></span>
                <span>{{ (platformHost() ? 'Selected tenants' : 'Selected subtenants') | translate }}</span>
              </label>
              @if (!d.offerAll) {
                <div class="m-t-8 hub-tenant-list">
                  @for (t of subtenants(); track t.id) {
                    <label class="c8y-checkbox">
                      <input type="checkbox" [checked]="d.tenants.has(t.id)" (change)="toggleTenant(t.id)" />
                      <span></span>
                      <span>
                        {{ t.domain ?? t.id }}
                        <span class="text-muted small">{{ t.id }}</span>
                        @if (!t.hubSubscribed) {
                          <span class="tag tag--warning m-l-4" title="{{ 'This tenant is not subscribed to the software hub, so it cannot use the catalog yet.' | translate }}">
                            {{ 'No hub' | translate }}
                          </span>
                        }
                      </span>
                    </label>
                  } @empty {
                    <p class="text-muted">{{ 'This tenant has no subtenants.' | translate }}</p>
                  }
                </div>
              }
            </div>
          </div>
          <div class="m-t-16">
            <button class="btn btn-default" type="button" (click)="draft.set(null)" [disabled]="saving()">{{ 'Cancel' | translate }}</button>
            <button class="btn btn-primary m-l-8" type="submit" [disabled]="!f.valid || saving() || (!d.offerAll && !d.tenants.size)"
              [class.btn-pending]="saving()">
              {{ (d.id ? 'Save' : 'Create catalog') | translate }}
            </button>
          </div>
        </form>
      </div>
    }

    <div class="card content-fullpage">
      <div class="card-header separator">
        <h4 class="card-title">{{ 'Catalogs of this tenant' | translate }}</h4>
      </div>
      @if (loading()) {
        <c8y-loading></c8y-loading>
      } @else if (!catalogs().length) {
        <c8y-ui-empty-state
          icon="book"
          [title]="'No catalogs yet' | translate"
          [subtitle]="'Create a catalog, then add packages from your software and firmware repositories to it.' | translate"
          [horizontal]="false"
        ></c8y-ui-empty-state>
      } @else {
        <table class="table table-striped hub-table">
          <thead>
            <tr>
              <th>{{ 'Catalog' | translate }}</th>
              <th>{{ 'Offered to' | translate }}</th>
              <th class="text-right">{{ 'Packages' | translate }}</th>
              <th>{{ 'Subscribed by' | translate }}</th>
              <th class="text-right" style="width: 1%">{{ 'Actions' | translate }}</th>
            </tr>
          </thead>
          <tbody>
            @for (c of catalogs(); track c.id) {
              <tr>
                <td>
                  <a [routerLink]="['/', root, 'my-catalogs', c.id]"><strong>{{ c.name }}</strong></a>
                  @if (c.description) {
                    <div class="text-muted small">{{ c.description }}</div>
                  }
                </td>
                <td>
                  @if (c.offeredTo === 'all') {
                    {{ (platformHost() ? 'All tenants' : 'All subtenants') | translate }}
                  } @else {
                    <span [title]="tenantNames(c.offeredTo)">{{ countText(c.offeredTo.length, 'tenant') }}</span>
                  }
                </td>
                <td class="text-right">{{ c.packageCount ?? 0 }}</td>
                <td>
                  @if (c.subscribers?.length) {
                    <span [title]="tenantNames(c.subscribers!)">{{ countText(c.subscribers!.length, 'tenant') }}</span>
                  } @else {
                    <span class="text-muted">{{ 'None' | translate }}</span>
                  }
                </td>
                <td class="text-right text-nowrap p-r-16">
                  <a class="btn btn-default btn-sm" [routerLink]="['/', root, 'my-catalogs', c.id]">{{ 'Packages' | translate }}</a>
                  <button class="btn btn-default btn-sm m-l-4" type="button" (click)="startEdit(c)" [disabled]="!!draft()">{{ 'Edit' | translate }}</button>
                  <button class="btn btn-danger btn-sm m-l-4" type="button" (click)="remove(c)">{{ 'Delete' | translate }}</button>
                </td>
              </tr>
            }
          </tbody>
        </table>
      }
    </div>
  `,
})
export class MyCatalogsComponent implements OnInit {
  private hub = inject(HubService);
  private alert = inject(AlertService);
  private modal = inject(ModalService);
  readonly root = HUB_ROOT;
  catalogs = signal<OwnedCatalog[]>([]);
  subtenants = signal<Subtenant[]>([]);
  /** The management tenant in platform mode: its catalogs can be offered to every tenant on the instance. */
  platformHost = signal(false);
  loading = signal(true);
  saving = signal(false);
  draft = signal<Draft | null>(null);
  private names = computed(() => new Map(this.subtenants().map((t) => [t.id, t.domain ?? t.id])));

  ngOnInit() {
    this.load();
  }

  async load() {
    try {
      const [catalogs, info] = await Promise.all([this.hub.ownedCatalogs(), this.hub.owner()]);
      this.catalogs.set(catalogs.sort((a, b) => a.name.localeCompare(b.name)));
      this.subtenants.set(info.subtenants ?? []);
      this.platformHost.set(info.mode === 'platform' && info.tenant === 'management');
    } catch (e) {
      this.alert.addServerFailure(e);
    } finally {
      this.loading.set(false);
    }
  }

  countText(n: number, noun: string) {
    return `${n} ${noun}${n === 1 ? '' : 's'}`;
  }

  tenantNames(ids: string[]) {
    return ids.map((id) => this.names().get(id) ?? id).join('\n');
  }

  startCreate() {
    this.draft.set({ name: '', description: '', offerAll: true, tenants: new Set() });
  }

  startEdit(c: OwnedCatalog) {
    this.draft.set({
      id: c.id,
      name: c.name,
      description: c.description ?? '',
      offerAll: c.offeredTo === 'all',
      tenants: new Set(c.offeredTo === 'all' ? [] : c.offeredTo),
    });
  }

  toggleTenant(id: string) {
    const d = this.draft()!;
    d.tenants.has(id) ? d.tenants.delete(id) : d.tenants.add(id);
  }

  async save() {
    const d = this.draft()!;
    const body = { name: d.name.trim(), description: d.description.trim(), offeredTo: d.offerAll ? ('all' as const) : [...d.tenants] };
    this.saving.set(true);
    try {
      if (d.id) await this.hub.updateCatalog(d.id, body);
      else await this.hub.createCatalog(body);
      this.alert.success(d.id ? `Saved ${body.name}.` : `Created ${body.name}. Add packages to it next.`);
      this.draft.set(null);
      await this.load();
    } catch (e) {
      this.alert.addServerFailure(e);
    } finally {
      this.saving.set(false);
    }
  }

  async remove(c: OwnedCatalog) {
    const subs = c.subscribers?.length ?? 0;
    const body =
      `Delete the catalog ${c.name}? Its ${c.packageCount ?? 0} packages stay in your repository.` +
      (subs ? ` ${this.countText(subs, 'tenant')} subscribed to it will no longer see it; packages they already imported stay with them.` : '');
    try {
      await this.modal.confirm('Delete catalog', body, Status.DANGER, { ok: 'Delete', cancel: 'Cancel' });
    } catch {
      return; // cancelled
    }
    try {
      await this.hub.deleteCatalog(c.id);
      this.alert.success(`Deleted ${c.name}.`);
      await this.load();
    } catch (e) {
      this.alert.addServerFailure(e);
    }
  }
}
