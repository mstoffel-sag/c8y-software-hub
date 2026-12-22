import { Component, OnInit, Type, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { InventoryService } from '@c8y/client';
import { AlertService, CoreModule, ModalService, Status } from '@c8y/ngx-components';
import { AddFirmwareModalComponent, AddFirmwarePatchModalComponent } from '@c8y/ngx-components/repository/firmware';
import { RepositoryService, RepositoryType } from '@c8y/ngx-components/repository/shared';
import { AddSoftwareModalComponent } from '@c8y/ngx-components/repository/software';
import { BsDropdownModule } from 'ngx-bootstrap/dropdown';
import { BsModalService } from 'ngx-bootstrap/modal';
import { Observable } from 'rxjs';
import { runLimited } from './browse-groups';
import { bulkErrorText, isSignedOut } from './bulk-errors';
import { HubService, ImportInfo } from './hub.service';
import { onLinkParams } from './link-params';
import { confirmRemoval, itemLabel } from './remove-items';
import {
  RepositoryFilter,
  RepositoryGroup,
  RepositoryItem,
  RepositoryKind,
  canSwitchTo,
  filterItems,
  groupItems,
  hubSummary,
  needsAttention,
  splitPatches,
  toRepositoryItem,
} from './repository-groups';
import { HUB_ROOT } from './tabs.factory';
import { PIN_STATUS, syncMessage } from './text';

/** Pages fetched at most: 10 × 2000 items, far beyond a real repository. */
const MAX_PAGES = 10;
/** How many removals or pin changes run at once; a removal deletes an item and its versions. */
const CONCURRENCY = 4;

/**
 * What this tenant has: its software and firmware, local and from the hub, in one list. Items of the
 * same kind and name share a row. This is where packages are updated and removed; adding from the hub
 * is the other tab. Device Management's own repository pages stay as they are; names link there.
 */
@Component({
  selector: 'hub-in-tenant',
  standalone: true,
  imports: [CoreModule, FormsModule, RouterLink, BsDropdownModule],
  template: `
    <c8y-title>{{ 'Software hub' | translate }}</c8y-title>
    <c8y-action-bar-item [placement]="'right'">
      <div class="dropdown" dropdown placement="bottom right">
        <button class="btn btn-link dropdown-toggle" type="button" dropdownToggle>
          <i c8yIcon="plus-circle"></i> {{ 'Add local package' | translate }} <i c8yIcon="caret-down"></i>
        </button>
        <ul *dropdownMenu class="dropdown-menu dropdown-menu-right">
          <li><button type="button" (click)="addSoftware()">{{ 'Software' | translate }}</button></li>
          <li><button type="button" (click)="addFirmware()">{{ 'Firmware' | translate }}</button></li>
          @if (canAddPatch()) {
            <li><button type="button" (click)="addPatch()">{{ 'Firmware patch' | translate }}</button></li>
          }
        </ul>
      </div>
    </c8y-action-bar-item>

    <div class="card content-fullpage">
      <div class="card-header separator d-flex a-i-center gap-8 flex-wrap">
        <div class="input-group input-group-search" style="max-width: 240px">
          <input type="search" class="form-control" [placeholder]="'Search packages' | translate" [(ngModel)]="q" [attr.aria-label]="'Search packages' | translate" />
          <span class="input-group-addon"><i c8yIcon="search"></i></span>
        </div>
        <div class="btn-group" role="group" [attr.aria-label]="'Show' | translate">
          <button class="btn btn-default" type="button" [class.active]="!status()" [attr.aria-pressed]="!status()" (click)="status.set('')">{{ 'All' | translate }}</button>
          <button class="btn btn-default" type="button" [class.active]="status() === 'attention'" [attr.aria-pressed]="status() === 'attention'" (click)="status.set('attention')"
            [title]="'New versions at the owner, or withdrawn by the owner' | translate">
            {{ 'Needs attention' | translate }} ({{ attentionCount() }})
          </button>
          @if (added().size) {
            <button class="btn btn-default" type="button" [class.active]="status() === 'added'" [attr.aria-pressed]="status() === 'added'" (click)="status.set('added')">
              {{ 'Just added' | translate }} ({{ added().size }})
            </button>
          }
        </div>
        <div class="c8y-select-wrapper" style="max-width: 190px">
          <select class="form-control" [(ngModel)]="kind" [attr.aria-label]="'Kind' | translate">
            <option value="">{{ 'Software and firmware' | translate }}</option>
            <option value="software">{{ 'Software' | translate }}</option>
            <option value="firmware">{{ 'Firmware' | translate }}</option>
          </select>
        </div>
        <div class="c8y-select-wrapper" style="max-width: 170px">
          <select class="form-control" [(ngModel)]="origin" [attr.aria-label]="'Origin' | translate">
            <option value="">{{ 'Local and hub' | translate }}</option>
            <option value="hub">{{ 'From hub' | translate }}</option>
            <option value="local">{{ 'Local only' | translate }}</option>
          </select>
        </div>
        @if (kind !== 'firmware') {
          <div class="c8y-select-wrapper" style="max-width: 170px">
            <select class="form-control" [(ngModel)]="softwareType" [attr.aria-label]="'Software type' | translate">
              <option value="">{{ 'All software types' | translate }}</option>
              @for (t of softwareTypes(); track t) {
                <option [value]="t">{{ t }}</option>
              }
            </select>
          </div>
        }
        <div class="c8y-select-wrapper" style="max-width: 170px">
          <select class="form-control" [(ngModel)]="deviceType" [attr.aria-label]="'Device type' | translate">
            <option value="">{{ 'All device types' | translate }}</option>
            @for (t of deviceTypes(); track t) {
              <option [value]="t">{{ t }}</option>
            }
          </select>
        </div>
        <div class="d-flex a-i-center gap-8 m-l-auto">
          <span class="text-muted small text-nowrap">{{ countText() }}</span>
          @if (toPin().length) {
            <button class="btn btn-default" type="button" [disabled]="busy()" (click)="setMode('pinned', toPin())" [title]="'Keep the versions they have now' | translate">
              {{ 'Pin' | translate }} ({{ toPin().length }})
            </button>
          }
          @if (toUnpin().length) {
            <button class="btn btn-default" type="button" [disabled]="busy()" (click)="setMode('follow', toUnpin())" [title]="'Add new versions from the owner automatically' | translate">
              {{ 'Unpin' | translate }} ({{ toUnpin().length }})
            </button>
          }
          @if (selectedItems().length) {
            <button class="btn btn-danger" type="button" [disabled]="busy()" (click)="remove(selectedItems())">
              {{ 'Remove selected' | translate }} ({{ selectedItems().length }})
            </button>
          }
        </div>
      </div>

      @if (loading()) {
        <c8y-loading></c8y-loading>
      } @else if (!items().length) {
        <c8y-ui-empty-state icon="c8y-tools" [title]="'No software or firmware yet' | translate" [subtitle]="'Add packages from the hub, or add your own.' | translate" [horizontal]="false">
          <p><a class="btn btn-primary" [routerLink]="['/', root, 'add']">{{ 'Add from hub' | translate }}</a></p>
        </c8y-ui-empty-state>
      } @else {
        <table class="table table-striped hub-table">
          <thead>
            <tr>
              <th style="width: 40px">
                <label class="c8y-checkbox" [title]="'Select all shown packages' | translate">
                  <input type="checkbox" [checked]="allSelected()" [indeterminate]="!!selectedItems().length && !allSelected()" [disabled]="busy() || !shownItems().length"
                    (change)="select(shownItems(), $any($event.target).checked)" [attr.aria-label]="'Select all shown packages' | translate" />
                  <span></span>
                </label>
              </th>
              <th>{{ 'Name' | translate }}</th>
              <th>{{ 'Type' | translate }}</th>
              <th>{{ 'Device type' | translate }}</th>
              <th>{{ 'Versions' | translate }}</th>
              <th>{{ 'Hub status' | translate }}</th>
              <th style="width: 190px"><span class="sr-only">{{ 'Actions' | translate }}</span></th>
            </tr>
          </thead>
          <tbody>
            @for (g of groups(); track g.key) {
              <tr>
                <td>
                  <label class="c8y-checkbox">
                    <input type="checkbox" [checked]="selectedIn(g) === g.members.length" [indeterminate]="selectedIn(g) > 0 && selectedIn(g) < g.members.length" [disabled]="busy()"
                      (change)="select(g.members, $any($event.target).checked)" [attr.aria-label]="g.name" />
                    <span></span>
                  </label>
                </td>
                <td>
                  @if (g.members.length === 1) {
                    <a [routerLink]="['/', g.kind, g.members[0].id]">{{ g.name }}</a>
                  } @else {
                    <button class="btn-clean" type="button" (click)="toggleExpanded(g)" [attr.aria-expanded]="expanded().has(g.key)"
                      [title]="(expanded().has(g.key) ? 'Hide items' : 'Show items') | translate">
                      <i [c8yIcon]="expanded().has(g.key) ? 'chevron-down' : 'chevron-right'" class="m-r-4"></i>{{ g.name }}
                    </button>
                  }
                  @if (g.description) {
                    <div style="max-width: 320px"><div class="text-muted small text-truncate" [title]="g.description">{{ g.description }}</div></div>
                  }
                </td>
                <td>
                  {{ kindLabel[g.kind] | translate }}
                  @if (g.kind === 'software') {
                    @for (m of g.members; track m.id) {
                      @if (m.softwareType) {
                        <a class="tag tag--default m-l-4" [routerLink]="['/', g.kind, m.id]" [title]="m.softwareType + ': ' + versionsText(m)">{{ m.softwareType }}</a>
                      }
                    }
                  }
                </td>
                <td class="text-nowrap">{{ g.deviceTypes.join(', ') || '–' }}</td>
                <td>
                  @if (g.members.length === 1) {
                    <ng-container *ngTemplateOutlet="versions; context: { $implicit: g.members[0] }"></ng-container>
                  } @else {
                    <span class="text-muted">{{ totalVersions(g) }}</span>
                  }
                </td>
                <td><ng-container *ngTemplateOutlet="hubStatus; context: { $implicit: g.members }"></ng-container></td>
                <td class="text-right text-nowrap">
                  @if (g.members.length === 1) {
                    <ng-container *ngTemplateOutlet="actions; context: { $implicit: g.members[0] }"></ng-container>
                  } @else {
                    @if (groupNeedsAttention(g) && !expanded().has(g.key)) {
                      <button class="btn btn-default btn-sm m-r-4" type="button" (click)="toggleExpanded(g)">{{ 'Review' | translate }}</button>
                    }
                    <button class="btn btn-dot btn-dot--danger" type="button" [disabled]="busy()" (click)="remove(g.members)" [title]="'Remove all shown items named ' + g.name">
                      <i c8yIcon="minus-circle"></i>
                    </button>
                  }
                </td>
              </tr>
              @if (g.members.length > 1 && expanded().has(g.key)) {
                @for (m of g.members; track m.id) {
                  <tr>
                    <td></td>
                    <td class="p-l-24">
                      <label class="c8y-checkbox d-inline-flex a-i-center gap-8">
                        <input type="checkbox" [checked]="selected().has(m.id)" [disabled]="busy()" (change)="select([m], $any($event.target).checked)" [attr.aria-label]="label(m)" />
                        <span></span>
                        <a [routerLink]="['/', m.kind, m.id]">{{ m.name }}</a>
                      </label>
                    </td>
                    <td>{{ m.softwareType || (kindLabel[m.kind] | translate) }}</td>
                    <td class="text-nowrap">{{ m.deviceType || '–' }}</td>
                    <td><ng-container *ngTemplateOutlet="versions; context: { $implicit: m }"></ng-container></td>
                    <td><ng-container *ngTemplateOutlet="hubStatus; context: { $implicit: [m] }"></ng-container></td>
                    <td class="text-right text-nowrap"><ng-container *ngTemplateOutlet="actions; context: { $implicit: m }"></ng-container></td>
                  </tr>
                }
              }
            } @empty {
              <tr>
                <td colspan="7" class="text-muted">
                  {{ (status() === 'attention' && !attentionCount() ? 'Nothing needs attention.' : 'No package matches the filters.') | translate }}
                </td>
              </tr>
            }
          </tbody>
        </table>
      }
    </div>

    <ng-template #versions let-m>
      @if (m.legacy) {
        <span class="label label-warning">{{ 'Legacy' | translate }}</span>
      } @else {
        <span class="badge badge-info">{{ m.versionCount }}</span>
        @if (m.patchCount) {
          <span class="text-muted small m-l-4">+ {{ m.patchCount }} {{ (m.patchCount === 1 ? 'patch' : 'patches') | translate }}</span>
        }
      }
    </ng-template>

    <ng-template #hubStatus let-members>
      @if (summary(members); as h) {
        @if (h.withdrawn) {
          <span class="tag tag--danger m-r-4" [title]="'The owner withdrew or deleted this package. Devices can no longer download it through the hub.' | translate">{{ 'Withdrawn by owner' | translate }}</span>
        }
        @if (h.updates) {
          <span class="tag tag--warning m-r-4" [title]="'New versions at the owner that are not in this tenant yet' | translate">{{ h.updates }} {{ (h.updates === 1 ? 'new version' : 'new versions') | translate }}</span>
        }
        @if (members.length === 1 && importOf(members[0]); as i) {
          <a [routerLink]="packageLink(i)" [title]="hubTitle(members[0])">{{ pinStatus[i.mode] | translate }}</a>
        } @else {
          <span class="text-muted" [title]="members.length === 1 ? hubTitle(members[0]) : ''">{{ (h.mode ? pinStatus[h.mode] : 'From hub') | translate }}</span>
        }
      } @else {
        <span class="text-muted">{{ 'Local' | translate }}</span>
      }
    </ng-template>

    <ng-template #actions let-m>
      @if (importOf(m); as i) {
        @if (attention(m)) {
          <a class="btn btn-default btn-sm m-r-4" [routerLink]="packageLink(i)">{{ 'Review' | translate }}</a>
        }
        @if (i.mode === 'follow' && !i.deprecated) {
          <button class="btn btn-dot" type="button" [disabled]="busy()" (click)="sync(m)" [title]="'Sync now' | translate"><i c8yIcon="refresh"></i></button>
        }
      }
      <a class="btn btn-dot" [routerLink]="['/', m.kind, m.id]" [title]="'Edit' | translate"><i c8yIcon="pencil"></i></a>
      <button class="btn btn-dot btn-dot--danger" type="button" [disabled]="busy()" (click)="remove([m])" [title]="'Remove' | translate">
        <i c8yIcon="minus-circle"></i>
      </button>
    </ng-template>
  `,
})
export class InTenantComponent implements OnInit {
  readonly root = HUB_ROOT;
  readonly kindLabel = { software: 'Software', firmware: 'Firmware' } as const;
  readonly pinStatus = PIN_STATUS;
  readonly label = itemLabel;

  private repository = inject(RepositoryService);
  private inventory = inject(InventoryService);
  private bsModal = inject(BsModalService);
  private modal = inject(ModalService);
  private alert = inject(AlertService);
  private router = inject(Router);
  private hub = inject(HubService);

  items = signal<RepositoryItem[]>([]);
  /** Imports by local item id; filled after the list shows, because the hub asks each owner. */
  imports = signal(new Map<string, ImportInfo>());
  loading = signal(true);
  busy = signal(false);
  expanded = signal(new Set<string>());
  selected = signal(new Set<string>());
  added = signal(new Set<string>());
  status = signal<'' | 'attention' | 'added'>('');
  private catalogNames = new Map<string, string>();
  private filter = signal<RepositoryFilter>({ q: '', kind: '', softwareType: '', deviceType: '', origin: '' });

  get q() { return this.filter().q; }
  set q(q: string) { this.filter.update((f) => ({ ...f, q })); }
  get kind() { return this.filter().kind; }
  // Firmware has no software type, so that filter would hide all of it.
  set kind(kind: RepositoryFilter['kind']) { this.filter.update((f) => ({ ...f, kind, softwareType: kind === 'firmware' ? '' : f.softwareType })); }
  get softwareType() { return this.filter().softwareType; }
  set softwareType(softwareType: string) { this.filter.update((f) => ({ ...f, softwareType })); }
  get deviceType() { return this.filter().deviceType; }
  set deviceType(deviceType: string) { this.filter.update((f) => ({ ...f, deviceType })); }
  get origin() { return this.filter().origin; }
  set origin(origin: RepositoryFilter['origin']) { this.filter.update((f) => ({ ...f, origin })); }

  softwareTypes = computed(() => [...new Set(this.items().map((i) => i.softwareType).filter(Boolean) as string[])].sort());
  deviceTypes = computed(() => [...new Set(this.items().map((i) => i.deviceType).filter(Boolean) as string[])].sort());
  attentionCount = computed(() => this.items().filter((i) => needsAttention(i, this.imports())).length);
  shownItems = computed(() => {
    const status = this.status();
    return filterItems(this.items(), this.filter()).filter(
      (i) => !status || (status === 'attention' ? needsAttention(i, this.imports()) : this.added().has(i.id)),
    );
  });
  groups = computed(() => groupItems(this.shownItems()));
  /** Selected items that are still shown: a filter change hides, never acts on, the rest. */
  selectedItems = computed(() => this.shownItems().filter((i) => this.selected().has(i.id)));
  allSelected = computed(() => !!this.shownItems().length && this.selectedItems().length === this.shownItems().length);
  /** Selected packages each button would change; local, withdrawn and already matching ones are left out. */
  toPin = computed(() => canSwitchTo('pinned', this.selectedItems(), this.imports()));
  toUnpin = computed(() => canSwitchTo('follow', this.selectedItems(), this.imports()));
  countText = computed(() => {
    const n = this.shownItems().length;
    const g = this.groups().length;
    return `${n} ${n === 1 ? 'item' : 'items'} in ${g} ${g === 1 ? 'row' : 'rows'}`;
  });
  canAddPatch = computed(() => this.items().some((i) => i.kind === 'firmware' && !i.legacy));

  summary = (members: RepositoryItem[]) => hubSummary(members, this.imports());
  attention = (m: RepositoryItem) => needsAttention(m, this.imports());
  groupNeedsAttention = (g: RepositoryGroup) => g.members.some(this.attention);
  importOf = (m: RepositoryItem) => this.imports().get(m.id);
  packageLink = (i: ImportInfo) => ['/', this.root, 'packages', i.ownerTenant, i.sourceId];
  selectedIn = (g: RepositoryGroup) => g.members.filter((m) => this.selected().has(m.id)).length;
  totalVersions = (g: RepositoryGroup) => g.members.reduce((n, m) => n + (m.legacy ? 1 : m.versionCount), 0);
  versionsText = (m: RepositoryItem) => (m.legacy ? 'legacy' : `${m.versionCount} ${m.versionCount === 1 ? 'version' : 'versions'}`);
  hubTitle(m: RepositoryItem) {
    const catalog = this.catalogNames.get(m.hub?.catalogId ?? '');
    return (m.hub?.merged ? 'Own item with added hub versions' : 'From software hub') + (catalog ? ` · ${catalog}` : '');
  }

  /** A link states its whole filter, so one that isn't named is cleared. */
  private readLink = onLinkParams((params) => {
    const kind = params.get('kind');
    const origin = params.get('origin');
    this.kind = kind === 'software' || kind === 'firmware' ? kind : '';
    this.origin = origin === 'hub' || origin === 'local' ? origin : '';
  });

  async ngOnInit() {
    this.readLink();
    const added = this.hub.justAdded();
    if (added.length) {
      this.added.set(new Set(added));
      this.status.set('added');
      this.hub.justAdded.set([]);
    }
    await this.load();
  }

  private async load() {
    try {
      const [software, firmware, patches] = await Promise.all([this.entries(RepositoryType.SOFTWARE), this.entries(RepositoryType.FIRMWARE), this.patches()]);
      this.items.set([...software, ...splitPatches(firmware, patches)].sort((a, b) => a.name.localeCompare(b.name)));
    } catch (e) {
      this.alert.addServerFailure(e);
    } finally {
      this.loading.set(false);
    }
    await this.loadHub();
  }

  private async entries(type: RepositoryType) {
    const all: RepositoryItem[] = [];
    const kind: RepositoryKind = type === RepositoryType.SOFTWARE ? 'software' : 'firmware';
    for (let page = 1; page <= MAX_PAGES; page++) {
      const res = await this.repository.listRepositoryEntries(type, {
        params: { pageSize: 2000, currentPage: page, withTotalPages: false, withChildren: false, withChildrenCount: true },
      });
      all.push(...res.data.map((mo) => ({ ...toRepositoryItem(mo), kind })));
      if (res.data.length < 2000) break;
    }
    return all;
  }

  private async patches() {
    const all = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const { data } = await this.inventory.list({
        query: "$filter=(type eq 'c8y_FirmwareBinary' and has(c8y_Patch))",
        pageSize: 2000,
        currentPage: page,
        withParents: true,
        withChildren: false,
      });
      all.push(...data);
      if (data.length < 2000) break;
    }
    return all;
  }

  /** Update status and catalog names. The list works without them when the hub isn't reachable. */
  private async loadHub() {
    if (!this.items().some((i) => i.hub)) {
      this.imports.set(new Map());
      return;
    }
    const [imports, catalogs] = await Promise.all([
      this.hub.imports().catch(() => null),
      this.catalogNames.size ? null : this.hub.offeredCatalogs().catch(() => null),
    ]);
    if (catalogs) this.catalogNames = new Map(catalogs.map((c) => [c.id, c.name] as [string, string]));
    if (imports) this.imports.set(new Map(imports.map((i) => [i.localId, i])));
  }

  toggleExpanded(g: RepositoryGroup) {
    this.expanded.update((s) => {
      const next = new Set(s);
      if (!next.delete(g.key)) next.add(g.key);
      return next;
    });
  }

  select(list: RepositoryItem[], on: boolean) {
    this.selected.update((s) => {
      const next = new Set(s);
      list.forEach((i) => (on ? next.add(i.id) : next.delete(i.id)));
      return next;
    });
  }

  addSoftware() {
    this.openAdd(AddSoftwareModalComponent, 'addSoftwareModal', 'software');
  }

  addFirmware() {
    this.openAdd(AddFirmwareModalComponent, 'addFirmwareModal', 'firmware');
  }

  addPatch() {
    this.openAdd(AddFirmwarePatchModalComponent, 'addFirmwarePatchModal', 'firmware');
  }

  /** Opens one of Device Management's own dialogs, then the saved item. */
  private openAdd(dialog: Type<{ saved: Observable<unknown> }>, id: string, kind: RepositoryKind) {
    const ref = this.bsModal.show(dialog, {
      class: 'modal-sm',
      ariaDescribedby: `${id}Description`,
      ariaLabelledBy: `${id}Title`,
      ignoreBackdropClick: true,
      keyboard: false,
    });
    ref.content?.saved.subscribe((saved) => this.router.navigate(['/', kind, (saved as { id: string | number }).id]));
  }

  async sync(m: RepositoryItem) {
    this.busy.set(true);
    try {
      const msg = syncMessage(m.name, await this.hub.syncImport(m.id));
      this.alert[msg.type](msg.text);
    } catch (e) {
      this.alert.addServerFailure(e);
    } finally {
      this.busy.set(false);
      await this.load();
    }
  }

  /** Pins or unpins packages. Unpinning asks first, because it adds versions to the tenant. */
  async setMode(mode: ImportInfo['mode'], items: RepositoryItem[]) {
    const pin = mode === 'pinned';
    const n = items.length === 1 ? '1 package' : `${items.length} packages`;
    if (!pin) {
      try {
        await this.modal.confirm(
          'Unpin',
          `Unpin ${n}? All versions the owner has and this tenant doesn't, older ones included, are added within a few minutes, and new ones from then on. Versions you removed from a package stay removed.`,
          Status.INFO,
          { ok: 'Unpin', cancel: 'Cancel' },
        );
      } catch {
        return; // cancelled
      }
    }
    this.busy.set(true);
    let signedOut: unknown;
    const results = await runLimited(items, CONCURRENCY, async (item) => {
      if (signedOut) return { item, error: signedOut };
      try {
        await this.hub.updateImport(item.id, { mode });
        return { item, error: null };
      } catch (e) {
        if (isSignedOut(e)) signedOut = e;
        return { item, error: e ?? new Error('unknown error') };
      }
    });
    this.busy.set(false);
    const done = results.filter((r) => !r.error);
    const failed = results.filter((r) => r.error);
    // What failed stays selected, for another try.
    this.select(done.map((r) => r.item), false);
    if (done.length) this.alert.success(`${pin ? 'Pinned' : 'Unpinned'} ${done.length === 1 ? itemLabel(done[0].item) : `${done.length} packages`}.`);
    if (failed.length) this.alert.danger(bulkErrorText(pin ? 'pin' : 'unpin', failed.map((r) => ({ label: itemLabel(r.item), error: r.error }))));
    if (!signedOut) await this.load();
  }

  async remove(items: RepositoryItem[]) {
    const plan = await confirmRemoval(this.modal, items);
    if (!plan) return;
    this.busy.set(true);
    const unlink = new Set(plan.unlink);
    let signedOut: unknown;
    const results = await runLimited([...plan.remove, ...plan.unlink], CONCURRENCY, async (item) => {
      if (signedOut) return { item, error: signedOut };
      try {
        if (unlink.has(item)) await this.hub.removeImport(item.id);
        else await this.repository.delete({ id: item.id });
        return { item, error: null };
      } catch (e) {
        if (isSignedOut(e)) signedOut = e;
        return { item, error: e ?? new Error('unknown error') };
      }
    });
    this.busy.set(false);
    const done = results.filter((r) => !r.error);
    const failed = results.filter((r) => r.error);
    this.select(done.map((r) => r.item), false);
    if (done.length) this.alert.success(done.length === 1 ? `Removed ${unlink.has(done[0].item) ? 'the hub versions of ' : ''}${itemLabel(done[0].item)}.` : `Removed ${done.length} packages.`);
    if (failed.length) this.alert.danger(bulkErrorText('remove', failed.map((r) => ({ label: itemLabel(r.item), error: r.error }))));
    // Signed out, a reload would only add a second error.
    if (!signedOut) await this.load();
  }
}
