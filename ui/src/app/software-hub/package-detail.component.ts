import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AlertService, CoreModule, ModalService, Status } from '@c8y/ngx-components';
import { HubError, HubService, ImportInfo, PackageDetail } from './hub.service';
import { StatusBadgeComponent } from './status-badge.component';
import { HUB_ROOT } from './tabs.factory';
import { confirmRemoveImport } from './remove-import';
import { PIN_STATUS, syncMessage } from './text';

/** One package: pick versions and add it, or update or remove it when this tenant has it. */
@Component({
  selector: 'hub-package-detail',
  standalone: true,
  imports: [CoreModule, FormsModule, RouterLink, StatusBadgeComponent],
  template: `
    <c8y-title>{{ pkg()?.name || ('Package' | translate) }}</c8y-title>
    <!-- Breadcrumb items keep their first label, so re-create them per package. -->
    @for (p of pkg() ? [pkg()!] : []; track p.ownerTenant + p.sourceId) {
      <c8y-breadcrumb>
        <c8y-breadcrumb-item icon="cloud-download" [label]="(imp() ? 'In this tenant' : 'Add from hub') | translate" [path]="'/' + root + (imp() ? '/in-tenant' : '/add')"></c8y-breadcrumb-item>
        <c8y-breadcrumb-item [label]="p.name"></c8y-breadcrumb-item>
      </c8y-breadcrumb>
    }
    @if (loading()) {
      <c8y-loading></c8y-loading>
    } @else if (pkg(); as p) {
      <div class="card">
        <div class="card-header separator d-flex a-i-center gap-8">
          <h4 class="card-title">{{ p.name }}</h4>
          @if (!unavailable()) {
            <hub-status-badge [status]="p.status"></hub-status-badge>
          }
          @if (imp()?.merged) {
            <span class="tag tag--info">{{ 'Combined with own versions' | translate }}</span>
          }
        </div>
        <div class="card-block">
          @if (unavailable()) {
            <div class="alert alert-warning" role="status">
              @if (imp()?.deprecated) {
                {{ 'The owner withdrew or deleted this package. It stays in this tenant, but devices can no longer download it through the hub. You can keep it or remove it.' | translate }}
              } @else {
                {{ 'This tenant is not subscribed to a catalog with this package, so it gets no new versions.' | translate }}
                <a [routerLink]="['/', root, 'catalogs']">{{ 'Manage catalogs' | translate }}</a>
              }
            </div>
          }
          @if (p.description) {
            <p>{{ p.description }}</p>
          }
          <dl class="dl-horizontal hub-details">
            <dt>{{ 'Kind' | translate }}</dt><dd>{{ p.kind | translate }}</dd>
            @if (!unavailable()) {
              <dt>{{ 'Software type' | translate }}</dt><dd>{{ p.softwareType || '–' }}</dd>
              <dt>{{ 'Device type' | translate }}</dt><dd>{{ p.deviceType || ('Any' | translate) }}</dd>
              <dt>{{ 'Catalogs' | translate }}</dt><dd>{{ catalogNames() || '–' }}</dd>
            }
            <dt>{{ 'Owner' | translate }}</dt><dd>{{ p.ownerTenant }}</dd>
            @if (p.curated) {
              <dt>{{ 'Curated' | translate }}</dt><dd>{{ 'Selected by the owner from a management catalog' | translate }}</dd>
            }
            @if (imp(); as i) {
              <dt>{{ 'Local item' | translate }}</dt>
              <dd><a [routerLink]="['/', i.kind, i.localId]">{{ 'Open item' | translate }}</a></dd>
            }
          </dl>
        </div>
      </div>

      <div class="card">
        <div class="card-header separator"><h4 class="card-title">{{ 'Versions' | translate }}</h4></div>
        <table class="table hub-table">
          <thead>
            <tr>
              <th style="width: 40px">
                <label class="c8y-checkbox">
                  <input type="checkbox" [checked]="allSelected()" [disabled]="unavailable()" (change)="selectAll($any($event.target).checked)" [attr.aria-label]="'Select all versions' | translate" />
                  <span></span>
                </label>
              </th>
              <th>{{ 'Version' | translate }}</th>
              <th>{{ 'Binary' | translate }}</th>
              <th>{{ 'In this tenant' | translate }}</th>
            </tr>
          </thead>
          <tbody>
            @for (v of p.versions; track v.sourceId) {
              <tr>
                <td>
                  <label class="c8y-checkbox">
                    <input type="checkbox" [checked]="selected().has(v.sourceId)" [disabled]="unavailable()" (change)="select(v.sourceId, $any($event.target).checked)" [attr.aria-label]="('Select version' | translate) + ' ' + v.version" />
                    <span></span>
                  </label>
                </td>
                <td>
                  @if (v.patchOf) {
                    <span class="p-l-16 text-muted">↳</span> {{ v.version }}
                    <span class="text-muted small">{{ 'patch of' | translate }} {{ v.patchOf }}</span>
                  } @else {
                    {{ v.version }}
                  }
                </td>
                <td>{{ unavailable() ? '–' : (binaryLabel[v.binary] | translate) }}</td>
                <td>
                  @if (v.imported) {
                    <i c8yIcon="check" class="text-success"></i> {{ 'Added' | translate }}
                  } @else if (v.excluded) {
                    <span class="text-muted" [title]="'Removed from this tenant; automatic updates do not add it again.' | translate">{{ 'Removed' | translate }}</span>
                  } @else {
                    <span class="text-muted">–</span>
                  }
                </td>
              </tr>
            }
          </tbody>
        </table>
        <div class="card-footer separator d-flex a-i-center gap-16 flex-wrap">
          @if (!unavailable()) {
          <fieldset class="d-flex gap-16 m-0">
            <legend class="sr-only">{{ 'Pin status' | translate }}</legend>
            <label class="c8y-radio">
              <input type="radio" name="mode" value="pinned" [(ngModel)]="mode" />
              <span></span><span>{{ pinStatus.pinned + ': keep the selected versions' | translate }}</span>
            </label>
            <label class="c8y-radio">
              <input type="radio" name="mode" value="follow" [(ngModel)]="mode" />
              <span></span><span>{{ pinStatus.follow + ': add new versions automatically' | translate }}</span>
            </label>
          </fieldset>
          }
          <div class="m-l-auto d-flex gap-8">
            @if (imp(); as i) {
              @if (i.mode === 'follow' && !unavailable()) {
                <button class="btn btn-default" type="button" [disabled]="busy()" (click)="sync(i)">{{ 'Sync now' | translate }}</button>
              }
              <button class="btn btn-default" type="button" [disabled]="busy()" (click)="remove(i)">{{ 'Remove' | translate }}</button>
              @if (!unavailable()) {
                <button class="btn btn-primary" type="button" [disabled]="busy() || !changed()" (click)="save(i)">{{ 'Save changes' | translate }}</button>
              }
            } @else {
              <button class="btn btn-primary" type="button" [disabled]="busy() || !selected().size" (click)="importPackage()">
                {{ 'Add to this tenant' | translate }} ({{ selected().size }})
              </button>
            }
          </div>
        </div>
      </div>
    }
  `,
})
export class PackageDetailComponent implements OnInit {
  private hub = inject(HubService);
  private alert = inject(AlertService);
  private modal = inject(ModalService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  readonly root = HUB_ROOT;
  readonly pinStatus = PIN_STATUS;
  readonly binaryLabel = { hub: 'Served by the hub', external: 'External URL', provided: 'Provided by the device' } as const;

  pkg = signal<PackageDetail | null>(null);
  imp = signal<ImportInfo | null>(null);
  selected = signal(new Set<string>());
  loading = signal(true);
  busy = signal(false);
  /** The hub no longer shows the package to this tenant; the page then shows what was added. */
  unavailable = signal(false);
  mode: 'pinned' | 'follow' = 'pinned';

  catalogNames = computed(() => (this.pkg()?.catalogs ?? []).map((c) => c.name).join(', '));
  allSelected = computed(() => !!this.pkg()?.versions.length && this.pkg()!.versions.every((v) => this.selected().has(v.sourceId)));

  // The router reuses this component when only :owner/:sourceId change, so reload on every param change.
  private params = this.route.paramMap.pipe(takeUntilDestroyed());

  ngOnInit() {
    this.params.subscribe(() => this.load());
  }

  async load() {
    const { owner, sourceId } = this.route.snapshot.params;
    this.loading.set(true);
    try {
      const [found, imports] = await Promise.all([this.hub.package(owner, sourceId).catch((e) => e as unknown), this.hub.imports()]);
      const i = imports.find((x) => x.ownerTenant === owner && x.sourceId === sourceId) ?? null;
      // Withdrawn, or in no subscribed catalog: 404 at the hub, but the package is still in this tenant.
      const gone = found instanceof HubError && found.status === 404 && !!i;
      if (found instanceof Error && !gone) throw found;
      const p = gone ? packageFromImport(i!) : (found as PackageDetail);
      this.unavailable.set(gone);
      p.versions.sort((a, b) => b.version.localeCompare(a.version, undefined, { numeric: true }));
      this.pkg.set(p);
      this.imp.set(i);
      this.mode = i?.mode ?? 'pinned';
      // Imported package: the selection is what is imported. New package: preselect the latest version.
      const latest = [...p.versions].sort((a, b) => b.version.localeCompare(a.version, undefined, { numeric: true }))[0];
      this.selected.set(new Set(i ? p.versions.filter((v) => v.imported).map((v) => v.sourceId) : latest ? [latest.sourceId] : []));
    } catch (e) {
      this.alert.addServerFailure(e);
    } finally {
      this.loading.set(false);
    }
  }

  select(id: string, on: boolean) {
    const s = new Set(this.selected());
    on ? s.add(id) : s.delete(id);
    this.selected.set(s);
  }

  selectAll(on: boolean) {
    this.selected.set(new Set(on ? this.pkg()!.versions.map((v) => v.sourceId) : []));
  }

  changed() {
    const i = this.imp();
    if (!i) return false;
    const imported = new Set(i.versions.map((v) => v.sourceId));
    const sel = this.selected();
    return i.mode !== this.mode || sel.size !== imported.size || [...sel].some((id) => !imported.has(id));
  }

  async importPackage(merge = false) {
    const p = this.pkg()!;
    this.busy.set(true);
    try {
      const res = await this.hub.importPackage({
        ownerTenant: p.ownerTenant,
        sourceId: p.sourceId,
        catalogId: p.catalogs[0]?.id,
        mode: this.mode,
        versions: [...this.selected()],
        merge,
      });
      const skipped = res.skippedVersions?.length ? ` Skipped versions that already exist locally: ${res.skippedVersions.join(', ')}.` : '';
      this.alert.success(`Added ${p.name} to this tenant.${skipped}`);
      await this.load();
    } catch (e) {
      if (!merge && e instanceof HubError && e.status === 409 && e.message.includes('merge')) {
        await this.offerMerge(p);
      } else {
        this.alert.addServerFailure(e);
      }
    } finally {
      this.busy.set(false);
    }
  }

  private async offerMerge(p: PackageDetail) {
    try {
      await this.modal.confirm(
        'Package already exists',
        `This tenant already has a ${p.kind} item named "${p.name}". Add the selected versions to it? Its own versions stay as they are.`,
        Status.INFO,
        { ok: 'Add to existing item', cancel: 'Cancel' },
      );
    } catch {
      return; // cancelled
    }
    await this.importPackage(true);
  }

  async save(i: ImportInfo) {
    const imported = new Set(i.versions.map((v) => v.sourceId));
    const sel = this.selected();
    this.busy.set(true);
    try {
      await this.hub.updateImport(i.localId, {
        mode: this.mode,
        addVersions: [...sel].filter((id) => !imported.has(id)),
        removeVersions: [...imported].filter((id) => !sel.has(id)),
      });
      this.alert.success(`Updated ${i.name}.`);
      await this.load();
    } catch (e) {
      this.alert.addServerFailure(e);
    } finally {
      this.busy.set(false);
    }
  }

  async sync(i: ImportInfo) {
    this.busy.set(true);
    try {
      const r = await this.hub.syncImport(i.localId);
      const msg = syncMessage(i.name, r);
      this.alert[msg.type](msg.text);
      await this.load();
    } catch (e) {
      this.alert.addServerFailure(e);
    } finally {
      this.busy.set(false);
    }
  }

  async remove(i: ImportInfo) {
    if (!(await confirmRemoveImport(this.modal, i))) return;
    this.busy.set(true);
    try {
      await this.hub.removeImport(i.localId);
      this.alert.success(`Removed ${i.name}.`);
      await this.router.navigate(['/', this.root, 'in-tenant']);
    } catch (e) {
      this.alert.addServerFailure(e);
    } finally {
      this.busy.set(false);
    }
  }
}

/** What this tenant still knows about a package the hub no longer shows it. */
function packageFromImport(i: ImportInfo): PackageDetail {
  return {
    ownerTenant: i.ownerTenant,
    sourceId: i.sourceId,
    name: i.name,
    kind: i.kind,
    catalogs: [],
    status: 'imported',
    localId: i.localId,
    versions: i.versions.map((v) => ({ sourceId: v.sourceId, version: v.version, patchOf: v.patchOf, binary: 'hub', imported: true })),
  };
}
