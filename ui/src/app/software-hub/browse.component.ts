import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AlertService, CoreModule } from '@c8y/ngx-components';
import { HubService, PackageSummary } from './hub.service';
import { StatusBadgeComponent } from './status-badge.component';
import { HUB_ROOT } from './tabs.factory';

/** Packages from all subscribed catalogs, filtered on the client: one catalog holds tens, not thousands. */
@Component({
  selector: 'hub-browse',
  standalone: true,
  imports: [CoreModule, FormsModule, RouterLink, StatusBadgeComponent],
  template: `
    <c8y-title>{{ 'Software hub' | translate }}</c8y-title>
    <div class="card content-fullpage">
      <div class="card-header separator d-flex a-i-center gap-8 flex-wrap">
        <div class="input-group input-group-search" style="max-width: 280px">
          <input type="search" class="form-control" [placeholder]="'Search packages' | translate" [(ngModel)]="q" [attr.aria-label]="'Search packages' | translate" />
          <span class="input-group-addon"><i c8yIcon="search"></i></span>
        </div>
        <div class="c8y-select-wrapper" style="max-width: 220px">
          <select class="form-control" [(ngModel)]="catalog" [attr.aria-label]="'Catalog' | translate">
            <option value="">{{ 'All catalogs' | translate }}</option>
            @for (c of catalogOptions(); track c.id) {
              <option [value]="c.id">{{ c.name }}</option>
            }
          </select>
        </div>
        <div class="c8y-select-wrapper" style="max-width: 220px">
          <select class="form-control" [(ngModel)]="kind" [attr.aria-label]="'Kind' | translate">
            <option value="">{{ 'Software and firmware' | translate }}</option>
            <option value="software">{{ 'Software' | translate }}</option>
            <option value="firmware">{{ 'Firmware' | translate }}</option>
          </select>
        </div>
        <div class="c8y-select-wrapper" style="max-width: 180px">
          <select class="form-control" [(ngModel)]="softwareType" [attr.aria-label]="'Software type' | translate">
            <option value="">{{ 'All software types' | translate }}</option>
            @for (t of softwareTypes(); track t) {
              <option [value]="t">{{ t }}</option>
            }
          </select>
        </div>
      </div>
      @if (loading()) {
        <c8y-loading></c8y-loading>
      } @else if (!all().length) {
        <c8y-ui-empty-state
          icon="search"
          [title]="'No packages yet' | translate"
          [subtitle]="'Subscribe to a catalog on the Catalogs tab to see its packages here.' | translate"
          [horizontal]="false"
        ></c8y-ui-empty-state>
      } @else {
        <table class="table table-striped hub-table">
          <thead>
            <tr>
              <th>{{ 'Name' | translate }}</th>
              <th>{{ 'Catalog' | translate }}</th>
              <th>{{ 'Kind' | translate }}</th>
              <th>{{ 'Software type' | translate }}</th>
              <th>{{ 'Device type' | translate }}</th>
              <th>{{ 'Latest version' | translate }}</th>
              <th>{{ 'Status' | translate }}</th>
            </tr>
          </thead>
          <tbody>
            @for (p of shown(); track p.ownerTenant + p.sourceId) {
              <tr>
                <td>
                  <a [routerLink]="['/', root, 'packages', p.ownerTenant, p.sourceId]">{{ p.name }}</a>
                  @if (p.curated) {
                    <span class="tag tag--info m-l-4" [title]="'Selected by the owner from a management catalog' | translate">{{ 'Curated' | translate }}</span>
                  }
                  @if (p.description) {
                    <div class="text-muted small text-truncate" style="max-width: 360px" [title]="p.description">{{ p.description }}</div>
                  }
                </td>
                <td>{{ catalogNames(p) }}</td>
                <td>{{ p.kind | translate }}</td>
                <td>{{ p.softwareType || '–' }}</td>
                <td>{{ p.deviceType || '–' }}</td>
                <td>{{ p.latestVersion || '–' }} <span class="text-muted small">({{ p.versionCount }}@if (p.patchCount) { + {{ p.patchCount }} {{ 'patches' | translate }} })</span></td>
                <td><hub-status-badge [status]="p.status"></hub-status-badge></td>
              </tr>
            } @empty {
              <tr><td colspan="7" class="text-muted">{{ 'No package matches the filters.' | translate }}</td></tr>
            }
          </tbody>
        </table>
      }
    </div>
  `,
})
export class BrowseComponent implements OnInit {
  private hub = inject(HubService);
  private alert = inject(AlertService);
  readonly root = HUB_ROOT;
  all = signal<PackageSummary[]>([]);
  loading = signal(true);
  private filter = signal({ q: '', catalog: '', kind: '', softwareType: '' });

  get q() { return this.filter().q; }
  set q(q: string) { this.filter.update((f) => ({ ...f, q })); }
  get catalog() { return this.filter().catalog; }
  set catalog(catalog: string) { this.filter.update((f) => ({ ...f, catalog })); }
  get kind() { return this.filter().kind; }
  set kind(kind: string) { this.filter.update((f) => ({ ...f, kind })); }
  get softwareType() { return this.filter().softwareType; }
  set softwareType(softwareType: string) { this.filter.update((f) => ({ ...f, softwareType })); }

  catalogOptions = computed(() => {
    const m = new Map<string, string>();
    this.all().forEach((p) => p.catalogs.forEach((c) => m.set(c.id, c.name)));
    return [...m].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  });
  softwareTypes = computed(() => [...new Set(this.all().map((p) => p.softwareType).filter(Boolean) as string[])].sort());
  shown = computed(() => {
    const f = this.filter();
    const q = f.q.trim().toLowerCase();
    return this.all().filter(
      (p) =>
        (!q || p.name.toLowerCase().includes(q) || (p.description ?? '').toLowerCase().includes(q)) &&
        (!f.catalog || p.catalogs.some((c) => c.id === f.catalog)) &&
        (!f.kind || p.kind === f.kind) &&
        (!f.softwareType || p.softwareType === f.softwareType),
    );
  });

  catalogNames = (p: PackageSummary) => p.catalogs.map((c) => c.name).join(', ');

  async ngOnInit() {
    try {
      this.all.set((await this.hub.packages()).sort((a, b) => a.name.localeCompare(b.name)));
    } catch (e) {
      this.alert.addServerFailure(e);
    } finally {
      this.loading.set(false);
    }
  }
}
