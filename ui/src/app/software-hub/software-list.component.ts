import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AlertService, CoreModule, ModalService, Status } from '@c8y/ngx-components';
import { RepositoryService, RepositoryType } from '@c8y/ngx-components/repository/shared';
import { AddSoftwareModalComponent } from '@c8y/ngx-components/repository/software';
import { BsModalService } from 'ngx-bootstrap/modal';
import { HubService } from './hub.service';
import { SoftwareFilter, SoftwareGroup, SoftwareItem, filterSoftware, groupSoftware, toSoftwareItem } from './repository-groups';
import { softwareListPrefs } from './software-list-prefs';

/** Pages fetched at most: 10 × 2000 items, far beyond a real repository. */
const MAX_PAGES = 10;

/**
 * Management > Software repository, grouped: items with the same name share one row, with one tag
 * per software type. Takes the place of Device Management's own list (see software-list-takeover.ts);
 * detail pages stay Device Management's.
 */
@Component({
  selector: 'hub-software-list',
  standalone: true,
  imports: [CoreModule, FormsModule, RouterLink],
  template: `
    <c8y-title>{{ 'Software repository' | translate }}</c8y-title>
    <c8y-breadcrumb>
      <c8y-breadcrumb-item icon="c8y-management" [label]="'Management' | translate"></c8y-breadcrumb-item>
      <c8y-breadcrumb-item icon="c8y-tools" [label]="'Software repository' | translate"></c8y-breadcrumb-item>
    </c8y-breadcrumb>

    <c8y-action-bar-item [placement]="'right'">
      <button class="btn btn-link" type="button" [title]="'Add software' | translate" (click)="addSoftware()">
        <i c8yIcon="plus-circle"></i> {{ 'Add software' | translate }}
      </button>
    </c8y-action-bar-item>
    <c8y-action-bar-item [placement]="'right'">
      <button class="btn btn-link" type="button" [title]="'Show the standard list, one row per item' | translate" (click)="classic()">
        <i c8yIcon="list"></i> {{ 'Standard list' | translate }}
      </button>
    </c8y-action-bar-item>

    <c8y-help src="/docs/device-management-application/managing-device-data/#managing-software"></c8y-help>

    <div class="card content-fullpage">
      <div class="card-header separator d-flex a-i-center gap-8 flex-wrap">
        <div class="input-group input-group-search" style="max-width: 280px">
          <input type="search" class="form-control" [placeholder]="'Search software' | translate" [(ngModel)]="q" [attr.aria-label]="'Search software' | translate" />
          <span class="input-group-addon"><i c8yIcon="search"></i></span>
        </div>
        <div class="c8y-select-wrapper" style="max-width: 180px">
          <select class="form-control" [(ngModel)]="softwareType" [attr.aria-label]="'Software type' | translate">
            <option value="">{{ 'All software types' | translate }}</option>
            @for (t of softwareTypes(); track t) {
              <option [value]="t">{{ t }}</option>
            }
          </select>
        </div>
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
        <c8y-ui-empty-state icon="c8y-tools" [title]="'No software to display.' | translate" [subtitle]="'Add a new software by clicking below.' | translate" [horizontal]="false">
          <p><button class="btn btn-primary" type="button" (click)="addSoftware()">{{ 'Add software' | translate }}</button></p>
        </c8y-ui-empty-state>
      } @else {
        <table class="table table-striped hub-table">
          <thead>
            <tr>
              <th>{{ 'Name' | translate }}</th>
              <th>{{ 'Device type' | translate }}</th>
              <th>{{ 'Software type' | translate }}</th>
              <th>{{ 'Versions' | translate }}</th>
              <th style="width: 90px"><span class="sr-only">{{ 'Actions' | translate }}</span></th>
            </tr>
          </thead>
          <tbody>
            @for (g of groups(); track g.key) {
              <tr>
                <td>
                  @if (g.members.length === 1) {
                    <a [routerLink]="['/software', g.members[0].id]">{{ g.name }}</a>
                    <ng-container *ngTemplateOutlet="hubMark; context: { $implicit: g.members[0] }"></ng-container>
                  } @else {
                    <button class="btn-clean" type="button" (click)="toggleExpanded(g)" [attr.aria-expanded]="expanded().has(g.key)"
                      [title]="(expanded().has(g.key) ? 'Hide software types' : 'Show software types') | translate">
                      <i [c8yIcon]="expanded().has(g.key) ? 'chevron-down' : 'chevron-right'" class="m-r-4"></i>{{ g.name }}
                    </button>
                    @if (hubCount(g); as n) {
                      <i c8yIcon="cloud-download" class="m-l-4 text-info" [title]="n + ' of ' + g.members.length + ' from software hub'"></i>
                    }
                  }
                  @if (g.description) {
                    <div style="max-width: 420px"><div class="text-muted small text-truncate" [title]="g.description">{{ g.description }}</div></div>
                  }
                </td>
                <td>{{ g.deviceTypes.join(', ') || '–' }}</td>
                <td>
                  @for (m of g.members; track m.id) {
                    <a class="tag tag--default m-r-4" [routerLink]="['/software', m.id]" [title]="(m.softwareType || '–') + ': ' + versionsText(m)">{{ m.softwareType || '–' }}</a>
                  }
                </td>
                <td>
                  @if (g.members.length === 1) {
                    <ng-container *ngTemplateOutlet="versions; context: { $implicit: g.members[0] }"></ng-container>
                  } @else {
                    <span class="text-muted">{{ totalVersions(g) }}</span>
                  }
                </td>
                <td class="text-right">
                  @if (g.members.length === 1) {
                    <ng-container *ngTemplateOutlet="actions; context: { $implicit: g.members[0] }"></ng-container>
                  } @else {
                    <button class="btn btn-dot btn-dot--danger" type="button" [disabled]="busy()" (click)="deleteGroup(g)" [title]="'Delete all software types of ' + g.name">
                      <i c8yIcon="minus-circle"></i>
                    </button>
                  }
                </td>
              </tr>
              @if (g.members.length > 1 && expanded().has(g.key)) {
                @for (m of g.members; track m.id) {
                  <tr>
                    <td class="p-l-32">
                      <a [routerLink]="['/software', m.id]">{{ g.name }}</a>
                      <ng-container *ngTemplateOutlet="hubMark; context: { $implicit: m }"></ng-container>
                    </td>
                    <td>{{ m.deviceType || '–' }}</td>
                    <td>{{ m.softwareType || '–' }}</td>
                    <td><ng-container *ngTemplateOutlet="versions; context: { $implicit: m }"></ng-container></td>
                    <td class="text-right"><ng-container *ngTemplateOutlet="actions; context: { $implicit: m }"></ng-container></td>
                  </tr>
                }
              }
            } @empty {
              <tr><td colspan="5" class="text-muted">{{ 'No results to display.' | translate }} {{ 'Refine your search terms or check your spelling.' | translate }}</td></tr>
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
      }
    </ng-template>

    <ng-template #hubMark let-m>
      @if (m.hub; as h) {
        <i c8yIcon="cloud-download" class="m-l-4" [class.text-info]="!h.deprecated" [class.text-danger]="h.deprecated" [title]="hubTitle(h)"></i>
      }
    </ng-template>

    <ng-template #actions let-m>
      <a class="btn btn-dot" [routerLink]="['/software', m.id]" [title]="'Edit' | translate"><i c8yIcon="pencil"></i></a>
      <button class="btn btn-dot btn-dot--danger" type="button" [disabled]="busy()" (click)="deleteItems([m])" [title]="'Delete' | translate">
        <i c8yIcon="minus-circle"></i>
      </button>
    </ng-template>
  `,
})
export class SoftwareListComponent implements OnInit {
  private repository = inject(RepositoryService);
  private bsModal = inject(BsModalService);
  private modal = inject(ModalService);
  private alert = inject(AlertService);
  private router = inject(Router);
  private hub = inject(HubService);

  items = signal<SoftwareItem[]>([]);
  loading = signal(true);
  busy = signal(false);
  expanded = signal(new Set<string>());
  private catalogNames = new Map<string, string>();
  private filter = signal<SoftwareFilter>({ q: '', softwareType: '', deviceType: '', origin: '' });

  get q() { return this.filter().q; }
  set q(q: string) { this.filter.update((f) => ({ ...f, q })); }
  get softwareType() { return this.filter().softwareType; }
  set softwareType(softwareType: string) { this.filter.update((f) => ({ ...f, softwareType })); }
  get deviceType() { return this.filter().deviceType; }
  set deviceType(deviceType: string) { this.filter.update((f) => ({ ...f, deviceType })); }
  get origin() { return this.filter().origin; }
  set origin(origin: SoftwareFilter['origin']) { this.filter.update((f) => ({ ...f, origin })); }

  softwareTypes = computed(() => [...new Set(this.items().map((i) => i.softwareType).filter(Boolean) as string[])].sort());
  deviceTypes = computed(() => [...new Set(this.items().map((i) => i.deviceType).filter(Boolean) as string[])].sort());
  private shownItems = computed(() => filterSoftware(this.items(), this.filter()));
  groups = computed(() => groupSoftware(this.shownItems()));
  countText = computed(() => {
    const n = this.shownItems().length;
    const g = this.groups().length;
    return `${n} ${n === 1 ? 'item' : 'items'} in ${g} ${g === 1 ? 'row' : 'rows'}`;
  });

  hubCount = (g: SoftwareGroup) => g.members.filter((m) => m.hub).length;
  totalVersions = (g: SoftwareGroup) => g.members.reduce((n, m) => n + (m.legacy ? 1 : m.versionCount), 0);
  versionsText = (m: SoftwareItem) => (m.legacy ? 'legacy' : `${m.versionCount} ${m.versionCount === 1 ? 'version' : 'versions'}`);
  hubTitle(h: NonNullable<SoftwareItem['hub']>) {
    const what = h.deprecated ? 'From software hub, withdrawn by its owner' : h.merged ? 'Includes software hub versions' : 'From software hub';
    const catalog = this.catalogNames.get(h.catalogId);
    return catalog ? `${what} · ${catalog}` : what;
  }

  async ngOnInit() {
    await this.load();
  }

  private async load() {
    try {
      const all: SoftwareItem[] = [];
      for (let page = 1; page <= MAX_PAGES; page++) {
        const res = await this.repository.listRepositoryEntries(RepositoryType.SOFTWARE, {
          params: { pageSize: 2000, currentPage: page, withTotalPages: false, withChildren: false, withChildrenCount: true },
        });
        all.push(...res.data.map(toSoftwareItem));
        if (res.data.length < 2000) break;
      }
      this.items.set(all);
      if (all.some((i) => i.hub) && !this.catalogNames.size) {
        const catalogs = await this.hub.offeredCatalogs().catch(() => null);
        this.catalogNames = new Map((catalogs ?? []).map((c) => [c.id, c.name] as [string, string]));
      }
    } catch (e) {
      this.alert.addServerFailure(e);
    } finally {
      this.loading.set(false);
    }
  }

  toggleExpanded(g: SoftwareGroup) {
    this.expanded.update((s) => {
      const next = new Set(s);
      if (!next.delete(g.key)) next.add(g.key);
      return next;
    });
  }

  addSoftware() {
    const ref = this.bsModal.show(AddSoftwareModalComponent, {
      class: 'modal-sm',
      ariaDescribedby: 'addSoftwareModalDescription',
      ariaLabelledBy: 'addSoftwareModalTitle',
      ignoreBackdropClick: true,
      keyboard: false,
    });
    ref.content?.saved.subscribe((saved: { id: string | number }) => this.router.navigate(['/software', saved.id]));
  }

  classic() {
    softwareListPrefs.set('classic');
  }

  deleteGroup(g: SoftwareGroup) {
    return this.deleteItems(g.members, g.name);
  }

  async deleteItems(list: SoftwareItem[], groupName?: string) {
    const name = groupName ?? list[0].name;
    const what = list.length === 1
      ? `software "${name}"${list[0].softwareType ? ` (${list[0].softwareType})` : ''} with all its versions`
      : `all ${list.length} software types of "${name}" (${list.map((m) => m.softwareType || '–').join(', ')}) with all their versions`;
    const fromHub = list.some((m) => m.hub) ? ' Items from the software hub can be imported again from Software hub.' : '';
    try {
      await this.modal.confirm(groupName ? 'Delete software types' : 'Delete software', `You are about to delete ${what}. This operation is irreversible.${fromHub} Do you want to proceed?`, Status.DANGER, { ok: 'Delete', cancel: 'Cancel' });
    } catch {
      return; // cancelled
    }
    this.busy.set(true);
    try {
      for (const m of list) await this.repository.delete({ id: m.id });
      this.alert.success(list.length === 1 ? 'Software deleted.' : `Deleted ${list.length} software items.`);
    } catch (e) {
      this.alert.addServerFailure(e);
    } finally {
      this.busy.set(false);
      await this.load();
    }
  }
}
