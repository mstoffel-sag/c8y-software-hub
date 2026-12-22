import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AlertService, CoreModule, ModalService, Status } from '@c8y/ngx-components';
import { PackageGroup, groupPackages, importCatalog, importable, packageKey, runLimited } from './browse-groups';
import { bulkErrorText, isSignedOut } from './bulk-errors';
import { CatalogsComponent } from './catalogs.component';
import { HubError, HubService, PackageSummary } from './hub.service';
import { StatusBadgeComponent } from './status-badge.component';
import { onLinkParams } from './link-params';
import { HUB_ROOT } from './tabs.factory';

/** How many imports run at once; each one writes an item and its versions. */
const CONCURRENCY = 4;

/**
 * What this tenant can still get: packages from all subscribed catalogs, without the ones it has unless
 * the user asks for all. Filtered on the client: one catalog holds tens, not thousands.
 * Adding is all this tab does; updates and removal are on In this tenant.
 * Packages with the same owner, kind and name are one row, with one entry per software type.
 */
@Component({
  selector: 'hub-add-from-hub',
  standalone: true,
  imports: [CoreModule, FormsModule, RouterLink, StatusBadgeComponent, CatalogsComponent],
  template: `
    <c8y-title>{{ 'Software hub' | translate }}</c8y-title>
    @if (catalogsOpen()) {
      <hub-catalogs class="d-block m-b-16" (changed)="reload()" (closed)="catalogsOpen.set(false)"></hub-catalogs>
    }
    <div class="card content-fullpage">
      <div class="card-header separator d-flex a-i-center gap-8 flex-wrap">
        <div class="input-group input-group-search" style="max-width: 280px">
          <input type="search" class="form-control" [placeholder]="'Search packages' | translate" [(ngModel)]="q" [attr.aria-label]="'Search packages' | translate" />
          <span class="input-group-addon"><i c8yIcon="search"></i></span>
        </div>
        <div class="btn-group" role="group" [attr.aria-label]="'Show' | translate">
          <button class="btn btn-default" type="button" [class.active]="show === 'new'" [attr.aria-pressed]="show === 'new'" (click)="show = 'new'">{{ 'Not added yet' | translate }}</button>
          <button class="btn btn-default" type="button" [class.active]="show === 'all'" [attr.aria-pressed]="show === 'all'" (click)="show = 'all'">{{ 'All' | translate }}</button>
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
        <div class="d-flex a-i-center gap-16 m-l-auto">
          <button class="btn btn-default" type="button" [class.active]="catalogsOpen()" [attr.aria-expanded]="catalogsOpen()" (click)="catalogsOpen.set(!catalogsOpen())">
            {{ 'Manage catalogs' | translate }}
          </button>
          <label class="c8y-checkbox m-b-0" [title]="'New versions from the owner are added to this tenant without asking' | translate">
            <input type="checkbox" [(ngModel)]="follow" [disabled]="!!working()" />
            <span></span><span>{{ 'Keep up to date automatically' | translate }}</span>
          </label>
          <button class="btn btn-primary" type="button" [disabled]="!!working() || !selectedPackages().length" (click)="addSelected()">
            @if (working(); as w) {
              {{ 'Adding' | translate }} {{ w.done }}/{{ w.total }}
            } @else {
              {{ 'Add to this tenant' | translate }} ({{ selectedPackages().length }})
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
          [subtitle]="'Subscribe to a catalog to see its packages here.' | translate"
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
                    [disabled]="!!working() || !canSelectAny()"
                    (change)="toggleAll($any($event.target).checked)"
                    [attr.aria-label]="'Select all shown packages' | translate"
                  />
                  <span></span>
                </label>
              </th>
              <th>{{ 'Name' | translate }}</th>
              <th>{{ 'Catalog' | translate }}</th>
              <th>{{ 'Type' | translate }}</th>
              <th>{{ 'Device type' | translate }}</th>
              <th>{{ 'Latest version' | translate }}</th>
              @if (show === 'all') {
                <th>{{ 'Status' | translate }}</th>
              }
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
                      [disabled]="!!working() || !groupCanAdd(g)"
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
                <td>
                  {{ (g.kind === 'software' ? 'Software' : 'Firmware') | translate }}
                  @for (m of g.members; track m.sourceId) {
                    @if (m.softwareType) {
                      <a class="m-l-4" [class]="typeTagClass(m)" [routerLink]="detailLink(m)" [title]="typeTitle(m)">{{ m.softwareType }}</a>
                    }
                  }
                </td>
                <td class="text-nowrap">{{ g.deviceTypes.join(', ') || '–' }}</td>
                <td>
                  @if (g.members.length === 1) {
                    {{ g.members[0].latestVersion || '–' }} <span class="text-muted small">({{ versionCounts(g.members[0]) }})</span>
                  } @else {
                    {{ latestVersions(g) }}
                  }
                </td>
                @if (show === 'all') {
                  <td><hub-status-badge [status]="g.status"></hub-status-badge></td>
                }
              </tr>
              @if (g.members.length > 1 && expanded().has(g.key)) {
                @for (m of g.members; track m.sourceId) {
                  <tr class="hub-member-row">
                    <td></td>
                    <td colspan="2" class="p-l-24">
                      <label class="c8y-checkbox d-inline-flex a-i-center gap-8">
                        <input
                          type="checkbox"
                          [checked]="selected().has(key(m))"
                          [disabled]="!!working() || !canAdd(m)"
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
                    @if (show === 'all') {
                      <td><hub-status-badge [status]="m.status"></hub-status-badge></td>
                    }
                  </tr>
                }
              }
            } @empty {
              <tr><td colspan="7" class="text-muted">{{ (nothingNew() ? 'This tenant already has every package from its catalogs.' : 'No package matches the filters.') | translate }}</td></tr>
            }
          </tbody>
        </table>
      }
    </div>
  `,
})
export class AddFromHubComponent implements OnInit {
  private hub = inject(HubService);
  private alert = inject(AlertService);
  private modal = inject(ModalService);
  private router = inject(Router);
  private loaded = false;
  readonly root = HUB_ROOT;
  all = signal<PackageSummary[]>([]);
  loading = signal(true);
  /** Package keys (owner|sourceId) picked to add. */
  selected = signal(new Set<string>());
  expanded = signal(new Set<string>());
  working = signal<{ done: number; total: number } | null>(null);
  /** Keep the added packages up to date automatically. */
  follow = false;
  catalogsOpen = signal(false);
  private filter = signal({ q: '', show: 'new' as 'new' | 'all', catalog: '', kind: '', softwareType: '' });

  get q() { return this.filter().q; }
  set q(q: string) { this.filter.update((f) => ({ ...f, q })); }
  get show() { return this.filter().show; }
  set show(show: 'new' | 'all') { this.filter.update((f) => ({ ...f, show })); }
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
        (f.show === 'all' || importable(p)) &&
        (!q || p.name.toLowerCase().includes(q) || (p.description ?? '').toLowerCase().includes(q)) &&
        (!f.catalog || p.catalogs.some((c) => c.id === f.catalog)) &&
        (!f.kind || p.kind === f.kind) &&
        (!f.softwareType || p.softwareType === f.softwareType),
    );
  });
  shown = computed(() => groupPackages(this.shownPackages()));
  private shownImportable = computed(() => this.shownPackages().filter(importable));
  /** Selected packages that are still shown: a filter change hides, never acts on, the rest. */
  selectedPackages = computed(() => this.shownImportable().filter((p) => this.selected().has(packageKey(p))));
  allShownSelected = computed(() => !!this.shownImportable().length && this.selectedPackages().length === this.shownImportable().length);
  nothingNew = computed(() => this.show === 'new' && !this.all().some(importable));
  canSelectAny = computed(() => this.shownImportable().length > 0);
  someShownSelected = computed(() => this.selectedPackages().length > 0);

  readonly key = packageKey;
  readonly canAdd = importable;
  groupCanAdd = (g: PackageGroup) => g.members.some(importable);
  names = (list: { name: string }[]) => list.map((c) => c.name).join(', ');
  detailLink = (p: PackageSummary) => ['/', this.root, 'packages', p.ownerTenant, p.sourceId];
  versionCounts = (p: PackageSummary) => `${p.versionCount}${p.patchCount ? ` + ${p.patchCount} patches` : ''}`;
  latestVersions = (g: PackageGroup) => [...new Set(g.members.map((m) => m.latestVersion || '–'))].join(', ');
  typeTagClass = (p: PackageSummary) =>
    'tag m-l-4 ' + ({ imported: 'tag--success', update_available: 'tag--warning', not_imported: 'tag--default' } as const)[p.status];
  typeTitle = (p: PackageSummary) =>
    `${p.softwareType ?? ''} ${p.latestVersion ?? ''}: ${({ imported: 'in this tenant', update_available: 'in this tenant, new versions available', not_imported: 'not added yet' } as const)[p.status]}`;

  groupSelected(g: PackageGroup): 'all' | 'some' | 'none' {
    const members = g.members.filter(importable);
    const n = members.filter((m) => this.selected().has(packageKey(m))).length;
    return !n ? 'none' : n === members.length ? 'all' : 'some';
  }

  toggle(p: PackageSummary, on: boolean) {
    this.setSelected([p], on);
  }

  toggleGroup(g: PackageGroup, on: boolean) {
    this.setSelected(g.members.filter(importable), on);
  }

  toggleAll(on: boolean) {
    this.setSelected(this.shownImportable(), on);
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

  private readLink = onLinkParams((params) => {
    if (params.has('catalogs')) this.catalogsOpen.set(true);
  });

  async ngOnInit() {
    this.readLink();
    await this.load();
    // Nothing to add without a subscription, so start with the catalogs.
    if (this.loaded && !this.all().length) this.catalogsOpen.set(true);
  }

  /** Subscriptions changed in the panel. */
  reload() {
    return this.load();
  }

  private async load() {
    try {
      this.all.set((await this.hub.packages()).sort((a, b) => a.name.localeCompare(b.name)));
      this.loaded = true;
    } catch (e) {
      this.alert.addServerFailure(e);
    } finally {
      this.loading.set(false);
    }
  }

  async addSelected() {
    const list = this.selectedPackages();
    if (!list.length) return;
    const how = this.follow ? 'New versions are added automatically.' : 'They stay at the versions they have now until you update them.';
    try {
      await this.modal.confirm(
        'Add to this tenant',
        `Add ${list.length === 1 ? '1 package' : `${list.length} packages`} with all versions? ${how} Packages this tenant already has under the same name are skipped; open them here to combine them with the hub versions.`,
        Status.INFO,
        { ok: 'Add', cancel: 'Cancel' },
      );
    } catch {
      return; // cancelled
    }

    const catalog = this.catalog;
    const mode = this.follow ? 'follow' : 'pinned';
    this.working.set({ done: 0, total: list.length });
    let signedOut: unknown;
    const results = await runLimited(list, CONCURRENCY, async (p) => {
      let outcome: 'imported' | 'exists' | 'failed';
      let error: unknown = null;
      let localId = '';
      if (signedOut) return { p, outcome: 'failed' as const, error: signedOut, localId };
      try {
        const added = await this.hub.importPackage({ ownerTenant: p.ownerTenant, sourceId: p.sourceId, catalogId: importCatalog(p, catalog), mode, versions: 'all' });
        localId = added.localId;
        outcome = 'imported';
      } catch (e) {
        outcome = e instanceof HubError && e.status === 409 ? 'exists' : 'failed';
        error = e;
        if (isSignedOut(e)) signedOut = e;
      }
      this.working.update((s) => s && { ...s, done: s.done + 1 });
      return { p, outcome, error, localId };
    });
    this.working.set(null);

    const label = this.label;
    const done = results.filter((r) => r.outcome === 'imported');
    const exists = results.filter((r) => r.outcome === 'exists');
    const failed = results.filter((r) => r.outcome === 'failed');
    this.setSelected(done.map((r) => r.p), false);
    if (done.length) this.alert.success(`Added ${done.length === 1 ? '1 package' : `${done.length} packages`}.`);
    if (exists.length) {
      this.alert.warning(`Skipped ${exists.length === 1 ? '1 package that already exists' : `${exists.length} packages that already exist`} in this tenant under the same name: ${exists.map((r) => label(r.p)).join(', ')}. Open a package here to combine it with the hub versions.`);
    }
    if (failed.length) {
      this.alert.danger(bulkErrorText('add', failed.map((r) => ({ label: label(r.p), error: r.error }))));
    }
    this.hub.justAdded.set(done.map((r) => r.localId));
    // Stay here when something needs a look; the added packages still show as Just added over there.
    if (done.length === results.length) await this.router.navigate(['/', this.root, 'in-tenant']);
    else if (!signedOut) await this.load();
  }

  private label = (p: PackageSummary) => `${p.name}${p.softwareType ? ` (${p.softwareType})` : ''}`;
}
