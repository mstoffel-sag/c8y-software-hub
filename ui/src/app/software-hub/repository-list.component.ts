import { Component, OnInit, Type, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { InventoryService } from '@c8y/client';
import { AlertService, CoreModule, ModalService, Status } from '@c8y/ngx-components';
import { AddFirmwareModalComponent, AddFirmwarePatchModalComponent } from '@c8y/ngx-components/repository/firmware';
import { RepositoryService, RepositoryType } from '@c8y/ngx-components/repository/shared';
import { AddSoftwareModalComponent } from '@c8y/ngx-components/repository/software';
import { BsModalService } from 'ngx-bootstrap/modal';
import { Observable } from 'rxjs';
import { HubService, ImportInfo } from './hub.service';
import { confirmRemoveImport } from './remove-import';
import { syncMessage } from './text';
import { HUB_ROOT } from './tabs.factory';
import {
  RepositoryFilter,
  RepositoryGroup,
  RepositoryItem,
  RepositoryKind,
  filterItems,
  groupItems,
  hubSummary,
  splitPatches,
  toRepositoryItem,
} from './repository-groups';

/** Pages fetched at most: 10 × 2000 items, far beyond a real repository. */
const MAX_PAGES = 10;

const TEXT = {
  software: {
    icon: 'c8y-tools',
    add: 'Add software',
    search: 'Search software',
    empty: 'No software to display.',
    emptyHint: 'Add a new software by clicking below.',
    help: '/docs/device-management-application/managing-device-data/#managing-software',
  },
  firmware: {
    icon: 'c8y-firmware',
    add: 'Add firmware',
    search: 'Search firmware',
    empty: 'No firmware to display.',
    emptyHint: 'Add a new firmware by clicking below.',
    help: '/docs/device-management-application/managing-device-data/#managing-firmware',
  },
} as const;

/**
 * The tenant's software or firmware items on a tab of the Software hub, grouped: items with the same
 * name share one row, with one tag per software type (firmware: per device type) and their hub status.
 * Reads the same items as Device Management's repository pages, which stay as they are; names link there.
 */
@Component({
  selector: 'hub-repository-list',
  standalone: true,
  imports: [CoreModule, FormsModule, RouterLink],
  template: `
    <c8y-title>{{ 'Software hub' | translate }}</c8y-title>
    <c8y-action-bar-item [placement]="'right'">
      <button class="btn btn-link" type="button" [title]="text().add | translate" (click)="add()">
        <i c8yIcon="plus-circle"></i> {{ text().add | translate }}
      </button>
    </c8y-action-bar-item>
    @if (canAddPatch()) {
      <c8y-action-bar-item [placement]="'right'">
        <button class="btn btn-link" type="button" [title]="'Add firmware patch' | translate" (click)="addPatch()">
          <i c8yIcon="plus-circle"></i> {{ 'Add firmware patch' | translate }}
        </button>
      </c8y-action-bar-item>
    }

    <c8y-help [src]="text().help"></c8y-help>

    <div class="card content-fullpage">
      <div class="card-header separator d-flex a-i-center gap-8 flex-wrap">
        <div class="input-group input-group-search" style="max-width: 280px">
          <input type="search" class="form-control" [placeholder]="text().search | translate" [(ngModel)]="q" [attr.aria-label]="text().search | translate" />
          <span class="input-group-addon"><i c8yIcon="search"></i></span>
        </div>
        @if (kind() === 'software') {
        <div class="c8y-select-wrapper" style="max-width: 180px">
          <select class="form-control" [(ngModel)]="softwareType" [attr.aria-label]="'Software type' | translate">
            <option value="">{{ 'All software types' | translate }}</option>
            @for (t of softwareTypes(); track t) {
              <option [value]="t">{{ t }}</option>
            }
          </select>
        </div>
        }
        <div class="c8y-select-wrapper" style="max-width: 200px">
          <select class="form-control" [(ngModel)]="deviceType" [attr.aria-label]="'Device type' | translate">
            <option value="">{{ 'All device types' | translate }}</option>
            @for (t of deviceTypes(); track t) {
              <option [value]="t">{{ t }}</option>
            }
          </select>
        </div>
        <div class="c8y-select-wrapper" style="max-width: 200px">
          <select class="form-control" [(ngModel)]="origin" [attr.aria-label]="'Origin' | translate">
            <option value="">{{ 'Local and software hub' | translate }}</option>
            <option value="local">{{ 'Local only' | translate }}</option>
            <option value="hub">{{ 'From software hub' | translate }}</option>
          </select>
        </div>
        <span class="text-muted small m-l-auto">{{ countText() }}</span>
      </div>

      @if (loading()) {
        <c8y-loading></c8y-loading>
      } @else if (!items().length) {
        <c8y-ui-empty-state [icon]="text().icon" [title]="text().empty | translate" [subtitle]="text().emptyHint | translate" [horizontal]="false">
          <p><button class="btn btn-primary" type="button" (click)="add()">{{ text().add | translate }}</button></p>
        </c8y-ui-empty-state>
      } @else {
        <table class="table table-striped hub-table">
          <thead>
            <tr>
              <th>{{ 'Name' | translate }}</th>
              <th>{{ 'Device type' | translate }}</th>
              @if (kind() === 'software') {
                <th>{{ 'Software type' | translate }}</th>
              }
              <th>{{ 'Versions' | translate }}</th>
              <th>{{ 'Software hub' | translate }}</th>
              <th style="width: 150px"><span class="sr-only">{{ 'Actions' | translate }}</span></th>
            </tr>
          </thead>
          <tbody>
            @for (g of groups(); track g.key) {
              <tr>
                <td>
                  @if (g.members.length === 1) {
                    <a [routerLink]="['/', kind(), g.members[0].id]">{{ g.name }}</a>
                    <ng-container *ngTemplateOutlet="hubMark; context: { $implicit: g.members[0] }"></ng-container>
                  } @else {
                    <button class="btn-clean" type="button" (click)="toggleExpanded(g)" [attr.aria-expanded]="expanded().has(g.key)"
                      [title]="(expanded().has(g.key) ? 'Hide items' : 'Show items') | translate">
                      <i [c8yIcon]="expanded().has(g.key) ? 'chevron-down' : 'chevron-right'" class="m-r-4"></i>{{ g.name }}
                    </button>
                    @if (hubCount(g); as n) {
                      <i c8yIcon="cloud-download" class="m-l-4 text-info" [title]="n + ' of ' + g.members.length + ' from software hub'"></i>
                    }
                  }
                  @if (g.description) {
                    <div style="max-width: 320px"><div class="text-muted small text-truncate" [title]="g.description">{{ g.description }}</div></div>
                  }
                </td>
                @if (kind() === 'software') {
                  <td>{{ g.deviceTypes.join(', ') || '–' }}</td>
                }
                <td>
                  @if (kind() === 'firmware' && g.members.length === 1) {
                    {{ g.members[0].deviceType || '–' }}
                  } @else {
                    @for (m of g.members; track m.id) {
                      <a class="tag tag--default m-r-4" [routerLink]="['/', kind(), m.id]" [title]="typeOf(m) + ': ' + versionsText(m)">{{ typeOf(m) }}</a>
                    }
                  }
                </td>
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
                    <button class="btn btn-dot btn-dot--danger" type="button" [disabled]="busy()" (click)="deleteGroup(g)" [title]="'Delete all items named ' + g.name">
                      <i c8yIcon="minus-circle"></i>
                    </button>
                  }
                </td>
              </tr>
              @if (g.members.length > 1 && expanded().has(g.key)) {
                @for (m of g.members; track m.id) {
                  <tr>
                    <td class="p-l-32">
                      <a [routerLink]="['/', kind(), m.id]">{{ g.name }}</a>
                      <ng-container *ngTemplateOutlet="hubMark; context: { $implicit: m }"></ng-container>
                    </td>
                    <td>{{ m.deviceType || '–' }}</td>
                    @if (kind() === 'software') {
                      <td>{{ m.softwareType || '–' }}</td>
                    }
                    <td><ng-container *ngTemplateOutlet="versions; context: { $implicit: m }"></ng-container></td>
                    <td><ng-container *ngTemplateOutlet="hubStatus; context: { $implicit: [m] }"></ng-container></td>
                    <td class="text-right text-nowrap"><ng-container *ngTemplateOutlet="actions; context: { $implicit: m }"></ng-container></td>
                  </tr>
                }
              }
            } @empty {
              <tr><td colspan="6" class="text-muted">{{ 'No results to display.' | translate }} {{ 'Refine your search terms or check your spelling.' | translate }}</td></tr>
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
          <span class="tag tag--warning m-r-4" [title]="'New versions at the owner that are not in this repository yet' | translate">{{ h.updates }} {{ 'new' | translate }}</span>
        }
        @if (h.mode; as mode) {
          @if (members.length === 1 && !h.withdrawn && imports().get(members[0].id); as i) {
            <a [routerLink]="['/', root, 'packages', i.ownerTenant, i.sourceId]" [title]="'Manage versions and updates' | translate">{{ modeLabel[mode] | translate }}</a>
          } @else {
            <span class="text-muted">{{ modeLabel[mode] | translate }}</span>
          }
        }
      } @else {
        <span class="text-muted">–</span>
      }
    </ng-template>

    <ng-template #hubMark let-m>
      @if (m.hub; as h) {
        <i c8yIcon="cloud-download" class="m-l-4" [class.text-info]="!h.deprecated" [class.text-danger]="h.deprecated" [title]="hubTitle(h)"></i>
      }
    </ng-template>

    <ng-template #actions let-m>
      @if (canSync(m)) {
        <button class="btn btn-dot" type="button" [disabled]="busy()" (click)="sync(m)" [title]="'Sync with software hub now' | translate"><i c8yIcon="refresh"></i></button>
      }
      @if (m.hub?.merged && imports().get(m.id); as i) {
        <button class="btn btn-dot" type="button" [disabled]="busy()" (click)="removeHubVersions(i)" [title]="'Remove software hub versions' | translate"><i c8yIcon="unlink"></i></button>
      }
      <a class="btn btn-dot" [routerLink]="['/', kind(), m.id]" [title]="'Edit' | translate"><i c8yIcon="pencil"></i></a>
      <button class="btn btn-dot btn-dot--danger" type="button" [disabled]="busy()" (click)="deleteItems([m])" [title]="'Delete' | translate">
        <i c8yIcon="minus-circle"></i>
      </button>
    </ng-template>
  `,
})
export class RepositoryListComponent implements OnInit {
  readonly kind = input.required<RepositoryKind>();
  readonly root = HUB_ROOT;
  readonly text = computed(() => TEXT[this.kind()]);
  readonly modeLabel = { follow: 'Follow', pinned: 'Pinned', mixed: 'Follow and pinned' } as const;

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
  private catalogNames = new Map<string, string>();
  private filter = signal<RepositoryFilter>({ q: '', softwareType: '', deviceType: '', origin: '' });

  get q() { return this.filter().q; }
  set q(q: string) { this.filter.update((f) => ({ ...f, q })); }
  get softwareType() { return this.filter().softwareType; }
  set softwareType(softwareType: string) { this.filter.update((f) => ({ ...f, softwareType })); }
  get deviceType() { return this.filter().deviceType; }
  set deviceType(deviceType: string) { this.filter.update((f) => ({ ...f, deviceType })); }
  get origin() { return this.filter().origin; }
  set origin(origin: RepositoryFilter['origin']) { this.filter.update((f) => ({ ...f, origin })); }

  softwareTypes = computed(() => [...new Set(this.items().map((i) => i.softwareType).filter(Boolean) as string[])].sort());
  deviceTypes = computed(() => [...new Set(this.items().map((i) => i.deviceType).filter(Boolean) as string[])].sort());
  private shownItems = computed(() => filterItems(this.items(), this.filter()));
  groups = computed(() => groupItems(this.shownItems()));
  countText = computed(() => {
    const n = this.shownItems().length;
    const g = this.groups().length;
    return `${n} ${n === 1 ? 'item' : 'items'} in ${g} ${g === 1 ? 'row' : 'rows'}`;
  });

  canAddPatch = computed(() => this.kind() === 'firmware' && this.items().some((i) => !i.legacy));

  summary = (members: RepositoryItem[]) => hubSummary(members, this.imports());
  typeOf = (m: RepositoryItem) => (this.kind() === 'software' ? m.softwareType : m.deviceType) || '–';
  canSync(m: RepositoryItem) {
    const i = this.imports().get(m.id);
    return i?.mode === 'follow' && !i.deprecated;
  }
  hubCount = (g: RepositoryGroup) => g.members.filter((m) => m.hub).length;
  totalVersions = (g: RepositoryGroup) => g.members.reduce((n, m) => n + (m.legacy ? 1 : m.versionCount), 0);
  versionsText = (m: RepositoryItem) => (m.legacy ? 'legacy' : `${m.versionCount} ${m.versionCount === 1 ? 'version' : 'versions'}`);
  hubTitle(h: NonNullable<RepositoryItem['hub']>) {
    const what = h.deprecated ? 'From software hub, withdrawn by its owner' : h.merged ? 'Includes software hub versions' : 'From software hub';
    const catalog = this.catalogNames.get(h.catalogId);
    return catalog ? `${what} · ${catalog}` : what;
  }

  async ngOnInit() {
    await this.load();
  }

  private async load() {
    try {
      const all: RepositoryItem[] = [];
      for (let page = 1; page <= MAX_PAGES; page++) {
        const res = await this.repository.listRepositoryEntries(this.kind() === 'software' ? RepositoryType.SOFTWARE : RepositoryType.FIRMWARE, {
          params: { pageSize: 2000, currentPage: page, withTotalPages: false, withChildren: false, withChildrenCount: true },
        });
        all.push(...res.data.map(toRepositoryItem));
        if (res.data.length < 2000) break;
      }
      this.items.set(this.kind() === 'firmware' ? splitPatches(all, await this.patches()) : all);
    } catch (e) {
      this.alert.addServerFailure(e);
    } finally {
      this.loading.set(false);
    }
    await this.loadHub();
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

  add() {
    this.kind() === 'software' ? this.openAdd(AddSoftwareModalComponent, 'addSoftwareModal') : this.openAdd(AddFirmwareModalComponent, 'addFirmwareModal');
  }

  addPatch() {
    this.openAdd(AddFirmwarePatchModalComponent, 'addFirmwarePatchModal');
  }

  /** Opens one of Device Management's own dialogs, then the saved item. */
  private openAdd(dialog: Type<{ saved: Observable<unknown> }>, id: string) {
    const ref = this.bsModal.show(dialog, {
      class: 'modal-sm',
      ariaDescribedby: `${id}Description`,
      ariaLabelledBy: `${id}Title`,
      ignoreBackdropClick: true,
      keyboard: false,
    });
    ref.content?.saved.subscribe((saved) => this.router.navigate(['/', this.kind(), (saved as { id: string | number }).id]));
  }

  async sync(m: RepositoryItem) {
    await this.run(async () => {
      const r = await this.hub.syncImport(m.id);
      const msg = syncMessage(m.name, r);
      this.alert[msg.type](msg.text);
    });
  }

  async removeHubVersions(i: ImportInfo) {
    if (!(await confirmRemoveImport(this.modal, i))) return;
    await this.run(async () => {
      await this.hub.removeImport(i.localId);
      this.alert.success(`Removed the software hub versions of ${i.name}.`);
    });
  }

  private async run(action: () => Promise<void>) {
    this.busy.set(true);
    try {
      await action();
    } catch (e) {
      this.alert.addServerFailure(e);
    } finally {
      this.busy.set(false);
      await this.load();
    }
  }

  deleteGroup(g: RepositoryGroup) {
    return this.deleteItems(g.members, g.name);
  }

  async deleteItems(list: RepositoryItem[], groupName?: string) {
    const name = groupName ?? list[0].name;
    const kind = this.kind();
    const type = (m: RepositoryItem) => (kind === 'software' ? m.softwareType : m.deviceType);
    const all = kind === 'software' ? 'all its versions' : 'all its versions and patches';
    const what = list.length === 1
      ? `${kind} "${name}"${type(list[0]) ? ` (${type(list[0])})` : ''} with ${all}`
      : `all ${list.length} ${kind} items named "${name}" (${list.map((m) => type(m) || '–').join(', ')}) with ${all}`;
    const fromHub = list.some((m) => m.hub) ? ' Items from the software hub can be imported again from Software hub.' : '';
    try {
      await this.modal.confirm(`Delete ${kind}`, `You are about to delete ${what}. This operation is irreversible.${fromHub} Do you want to proceed?`, Status.DANGER, { ok: 'Delete', cancel: 'Cancel' });
    } catch {
      return; // cancelled
    }
    await this.run(async () => {
      for (const m of list) await this.repository.delete({ id: m.id });
      this.alert.success(list.length === 1 ? `Deleted ${name}.` : `Deleted ${list.length} ${kind} items.`);
    });
  }
}

@Component({
  selector: 'hub-software-tab',
  standalone: true,
  imports: [RepositoryListComponent],
  template: `<hub-repository-list kind="software"></hub-repository-list>`,
})
export class SoftwareTabComponent {}

@Component({
  selector: 'hub-firmware-tab',
  standalone: true,
  imports: [RepositoryListComponent],
  template: `<hub-repository-list kind="firmware"></hub-repository-list>`,
})
export class FirmwareTabComponent {}
