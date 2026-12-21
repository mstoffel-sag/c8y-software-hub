import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AlertService, CoreModule, ModalService, Status } from '@c8y/ngx-components';
import { PackageGroup, groupPackages, importCatalog, importable, packageKey, removable, runLimited } from './browse-groups';
import { HubError, HubService, PackageSummary } from './hub.service';
import { StatusBadgeComponent } from './status-badge.component';
import { HUB_ROOT } from './tabs.factory';

/** How many imports or removals run at once; each one writes or deletes an item and its versions. */
const CONCURRENCY = 4;

/**
 * Packages from all subscribed catalogs, filtered on the client: one catalog holds tens, not thousands.
 * Packages with the same owner, kind and name are one row, with one entry per software type.
 */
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
        <div class="d-flex a-i-center gap-8 m-l-auto">
          <div class="c8y-select-wrapper" style="max-width: 160px">
            <select class="form-control" [(ngModel)]="mode" [disabled]="!!working()" [attr.aria-label]="'Import mode' | translate">
              <option value="pinned">{{ 'Pin versions' | translate }}</option>
              <option value="follow">{{ 'Follow new versions' | translate }}</option>
            </select>
          </div>
          <button class="btn btn-default" type="button" [disabled]="!!working() || !selectedRemovable().length" (click)="removeSelected()">
            @if (working()?.action === 'remove') {
              {{ 'Removing' | translate }} {{ working()!.done }}/{{ working()!.total }}
            } @else {
              {{ 'Remove selected' | translate }} ({{ selectedRemovable().length }})
            }
          </button>
          <button class="btn btn-primary" type="button" [disabled]="!!working() || !selectedImportable().length" (click)="importSelected()">
            @if (working()?.action === 'import') {
              {{ 'Importing' | translate }} {{ working()!.done }}/{{ working()!.total }}
            } @else {
              {{ 'Import selected' | translate }} ({{ selectedImportable().length }})
            }
          </button>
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
              <th style="width: 40px">
                <label class="c8y-checkbox" [title]="'Select all shown packages' | translate">
                  <input
                    type="checkbox"
                    [checked]="allShownSelected()"
                    [indeterminate]="someShownSelected() && !allShownSelected()"
                    [disabled]="!!working() || !shownPackages().length"
                    (change)="toggleAll($any($event.target).checked)"
                    [attr.aria-label]="'Select all shown packages' | translate"
                  />
                  <span></span>
                </label>
              </th>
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
            @for (g of shown(); track g.key) {
              <tr>
                <td>
                  <label class="c8y-checkbox">
                    <input
                      type="checkbox"
                      [checked]="groupSelected(g) === 'all'"
                      [indeterminate]="groupSelected(g) === 'some'"
                      [disabled]="!!working()"
                      (change)="toggleGroup(g, $any($event.target).checked)"
                      [attr.aria-label]="g.name"
                    />
                    <span></span>
                  </label>
                </td>
                <td>
                  @if (g.members.length === 1) {
                    <a [routerLink]="detailLink(g.members[0])">{{ g.name }}</a>
                  } @else {
                    <button
                      class="btn-clean"
                      type="button"
                      (click)="toggleExpanded(g)"
                      [attr.aria-expanded]="expanded().has(g.key)"
                      [title]="(expanded().has(g.key) ? 'Hide software types' : 'Show software types') | translate"
                    >
                      <i [c8yIcon]="expanded().has(g.key) ? 'chevron-down' : 'chevron-right'" class="m-r-4"></i>{{ g.name }}
                    </button>
                  }
                  @if (g.curated) {
                    <span class="tag tag--info m-l-4" [title]="'Selected by the owner from a management catalog' | translate">{{ 'Curated' | translate }}</span>
                  }
                  @if (g.description) {
                    <div style="max-width: 360px"><div class="text-muted small text-truncate" [title]="g.description">{{ g.description }}</div></div>
                  }
                </td>
                <td>{{ names(g.catalogs) }}</td>
                <td>{{ g.kind | translate }}</td>
                <td>
                  @for (m of g.members; track m.sourceId) {
                    <a class="tag m-r-4" [class]="typeTagClass(m)" [routerLink]="detailLink(m)" [title]="typeTitle(m)">{{ m.softwareType || '–' }}</a>
                  }
                </td>
                <td>{{ g.deviceTypes.join(', ') || '–' }}</td>
                <td>
                  @if (g.members.length === 1) {
                    {{ g.members[0].latestVersion || '–' }} <span class="text-muted small">({{ versionCounts(g.members[0]) }})</span>
                  } @else {
                    {{ latestVersions(g) }}
                  }
                </td>
                <td><hub-status-badge [status]="g.status"></hub-status-badge></td>
              </tr>
              @if (g.members.length > 1 && expanded().has(g.key)) {
                @for (m of g.members; track m.sourceId) {
                  <tr class="hub-member-row">
                    <td></td>
                    <td colspan="3" class="p-l-24">
                      <label class="c8y-checkbox d-inline-flex a-i-center gap-8">
                        <input
                          type="checkbox"
                          [checked]="selected().has(key(m))"
                          [disabled]="!!working()"
                          (change)="toggle(m, $any($event.target).checked)"
                          [attr.aria-label]="g.name + ' ' + (m.softwareType ?? '')"
                        />
                        <span></span>
                        <a [routerLink]="detailLink(m)">{{ g.name }}</a>
                      </label>
                    </td>
                    <td>{{ m.softwareType || '–' }}</td>
                    <td>{{ m.deviceType || '–' }}</td>
                    <td>{{ m.latestVersion || '–' }} <span class="text-muted small">({{ versionCounts(m) }})</span></td>
                    <td><hub-status-badge [status]="m.status"></hub-status-badge></td>
                  </tr>
                }
              }
            } @empty {
              <tr><td colspan="8" class="text-muted">{{ 'No package matches the filters.' | translate }}</td></tr>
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
  private modal = inject(ModalService);
  readonly root = HUB_ROOT;
  all = signal<PackageSummary[]>([]);
  loading = signal(true);
  /** Package keys (owner|sourceId) picked for a bulk import or removal. */
  selected = signal(new Set<string>());
  expanded = signal(new Set<string>());
  working = signal<{ action: 'import' | 'remove'; done: number; total: number } | null>(null);
  mode: 'pinned' | 'follow' = 'pinned';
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

  /** Filters apply to single packages, so a software type filter leaves only that type in each row. */
  shownPackages = computed(() => {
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
  shown = computed(() => groupPackages(this.shownPackages()));
  /** Selected packages that are still shown: a filter change hides, never acts on, the rest. */
  selectedPackages = computed(() => this.shownPackages().filter((p) => this.selected().has(packageKey(p))));
  selectedImportable = computed(() => this.selectedPackages().filter(importable));
  selectedRemovable = computed(() => this.selectedPackages().filter(removable));
  allShownSelected = computed(() => !!this.shownPackages().length && this.selectedPackages().length === this.shownPackages().length);
  someShownSelected = computed(() => this.selectedPackages().length > 0);

  readonly key = packageKey;
  names = (list: { name: string }[]) => list.map((c) => c.name).join(', ');
  detailLink = (p: PackageSummary) => ['/', this.root, 'packages', p.ownerTenant, p.sourceId];
  versionCounts = (p: PackageSummary) => `${p.versionCount}${p.patchCount ? ` + ${p.patchCount} patches` : ''}`;
  latestVersions = (g: PackageGroup) => [...new Set(g.members.map((m) => m.latestVersion || '–'))].join(', ');
  typeTagClass = (p: PackageSummary) =>
    'tag ' + ({ imported: 'tag--success', update_available: 'tag--warning', not_imported: 'tag--default' } as const)[p.status];
  typeTitle = (p: PackageSummary) =>
    `${p.softwareType ?? ''} ${p.latestVersion ?? ''}: ${({ imported: 'imported', update_available: 'update available', not_imported: 'not imported' } as const)[p.status]}`;

  groupSelected(g: PackageGroup): 'all' | 'some' | 'none' {
    const n = g.members.filter((m) => this.selected().has(packageKey(m))).length;
    return !n ? 'none' : n === g.members.length ? 'all' : 'some';
  }

  toggle(p: PackageSummary, on: boolean) {
    this.setSelected([p], on);
  }

  toggleGroup(g: PackageGroup, on: boolean) {
    this.setSelected(g.members, on);
  }

  toggleAll(on: boolean) {
    this.setSelected(this.shownPackages(), on);
  }

  toggleExpanded(g: PackageGroup) {
    this.expanded.update((s) => {
      const next = new Set(s);
      if (!next.delete(g.key)) next.add(g.key);
      return next;
    });
  }

  private setSelected(list: PackageSummary[], on: boolean) {
    this.selected.update((s) => {
      const next = new Set(s);
      list.forEach((p) => (on ? next.add(packageKey(p)) : next.delete(packageKey(p))));
      return next;
    });
  }

  async ngOnInit() {
    await this.load();
  }

  private async load() {
    try {
      this.all.set((await this.hub.packages()).sort((a, b) => a.name.localeCompare(b.name)));
    } catch (e) {
      this.alert.addServerFailure(e);
    } finally {
      this.loading.set(false);
    }
  }

  async importSelected() {
    const list = this.selectedImportable();
    if (!list.length) return;
    const how = this.mode === 'follow' ? 'and follow their new versions' : 'pinned to the versions they have now';
    try {
      await this.modal.confirm(
        'Import packages',
        `Import ${list.length === 1 ? '1 package' : `${list.length} packages`} with all their versions, ${how}? Packages that already exist in this tenant's repository under the same name are skipped; open them to add the hub versions.`,
        Status.INFO,
        { ok: 'Import', cancel: 'Cancel' },
      );
    } catch {
      return; // cancelled
    }

    const catalog = this.catalog;
    const mode = this.mode;
    this.working.set({ action: 'import', done: 0, total: list.length });
    const results = await runLimited(list, CONCURRENCY, async (p) => {
      let outcome: 'imported' | 'exists' | 'failed';
      let error = '';
      try {
        await this.hub.importPackage({ ownerTenant: p.ownerTenant, sourceId: p.sourceId, catalogId: importCatalog(p, catalog), mode, versions: 'all' });
        outcome = 'imported';
      } catch (e) {
        outcome = e instanceof HubError && e.status === 409 ? 'exists' : 'failed';
        error = e instanceof Error ? e.message : String(e);
      }
      this.working.update((s) => s && { ...s, done: s.done + 1 });
      return { p, outcome, error };
    });
    this.working.set(null);

    const label = this.label;
    const done = results.filter((r) => r.outcome === 'imported');
    const exists = results.filter((r) => r.outcome === 'exists');
    const failed = results.filter((r) => r.outcome === 'failed');
    this.setSelected(done.map((r) => r.p), false);
    if (done.length) this.alert.success(`Imported ${done.length === 1 ? '1 package' : `${done.length} packages`}.`);
    if (exists.length) {
      this.alert.warning(`Skipped ${exists.length === 1 ? '1 package that already exists' : `${exists.length} packages that already exist`} in this tenant: ${exists.map((r) => label(r.p)).join(', ')}. Open a package to add the hub versions to the existing item.`);
    }
    if (failed.length) {
      this.alert.danger(`Could not import ${failed.length === 1 ? '1 package' : `${failed.length} packages`}: ${failed.map((r) => `${label(r.p)}: ${r.error}`).join('; ')}`);
    }
    await this.load();
  }

  private label = (p: PackageSummary) => `${p.name}${p.softwareType ? ` (${p.softwareType})` : ''}`;

  /** Removes the imports of the selected packages, like Remove on the Imported tab. */
  async removeSelected() {
    const list = this.selectedRemovable();
    if (!list.length) return;
    const n = list.length === 1 ? '1 imported package' : `${list.length} imported packages`;
    try {
      await this.modal.confirm(
        'Remove imports',
        `Remove ${n} and their hub versions from this tenant's repository? Devices can no longer install them. Items that existed before the import keep their own versions.`,
        Status.DANGER,
        { ok: 'Remove', cancel: 'Cancel' },
      );
    } catch {
      return; // cancelled
    }

    this.working.set({ action: 'remove', done: 0, total: list.length });
    const results = await runLimited(list, CONCURRENCY, async (p) => {
      let error = '';
      try {
        await this.hub.removeImport(p.localId!);
      } catch (e) {
        error = e instanceof Error ? e.message : String(e);
      }
      this.working.update((s) => s && { ...s, done: s.done + 1 });
      return { p, error };
    });
    this.working.set(null);

    const done = results.filter((r) => !r.error);
    const failed = results.filter((r) => r.error);
    this.setSelected(done.map((r) => r.p), false);
    if (done.length) this.alert.success(`Removed ${done.length === 1 ? '1 package' : `${done.length} packages`}.`);
    if (failed.length) {
      this.alert.danger(`Could not remove ${failed.length === 1 ? '1 package' : `${failed.length} packages`}: ${failed.map((r) => `${this.label(r.p)}: ${r.error}`).join('; ')}`);
    }
    await this.load();
  }
}
