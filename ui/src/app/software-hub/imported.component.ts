import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AlertService, CoreModule, ModalService, Status } from '@c8y/ngx-components';
import { HubService, ImportInfo } from './hub.service';
import { HUB_ROOT } from './tabs.factory';
import { versionsText } from './text';

/** Local packages that came from the hub. */
@Component({
  selector: 'hub-imported',
  standalone: true,
  imports: [CoreModule, RouterLink, DatePipe],
  template: `
    <c8y-title>{{ 'Software hub' | translate }}</c8y-title>
    <div class="card content-fullpage">
      <div class="card-header separator">
        <h4 class="card-title">{{ 'Packages imported from the hub' | translate }}</h4>
      </div>
      @if (loading()) {
        <c8y-loading></c8y-loading>
      } @else if (!imports().length) {
        <c8y-ui-empty-state
          icon="download"
          [title]="'Nothing imported yet' | translate"
          [subtitle]="'Pick a package on the Browse tab to import it into this tenant.' | translate"
          [horizontal]="false"
        ></c8y-ui-empty-state>
      } @else {
        <table class="table table-striped hub-table">
          <thead>
            <tr>
              <th>{{ 'Name' | translate }}</th>
              <th>{{ 'Versions' | translate }}</th>
              <th>{{ 'Mode' | translate }}</th>
              <th>{{ 'Updates' | translate }}</th>
              <th>{{ 'Last sync' | translate }}</th>
              <th class="text-right" style="width: 1%">{{ 'Actions' | translate }}</th>
            </tr>
          </thead>
          <tbody>
            @for (i of imports(); track i.localId) {
              <tr>
                <td>
                  <a [routerLink]="['/', root, 'packages', i.ownerTenant, i.sourceId]">{{ i.name }}</a>
                  <div class="text-muted small">
                    {{ i.kind | translate }}
                    @if (i.merged) { · {{ 'merged into local item' | translate }} }
                  </div>
                  @if (i.deprecated) {
                    <span class="tag tag--danger" [title]="'The owner withdrew or deleted this package. Devices can no longer download it through the hub.' | translate">
                      {{ 'Withdrawn by owner' | translate }}
                    </span>
                  }
                </td>
                <td>{{ versionList(i) }}</td>
                <td>{{ (i.mode === 'follow' ? 'Follow' : 'Pinned') | translate }}</td>
                <td>
                  @if (i.updatesAvailable) {
                    <span class="tag tag--warning">{{ i.updatesAvailable }} {{ 'new' | translate }}</span>
                  } @else if (i.updatesAvailable === 0) {
                    <span class="text-muted">{{ 'Up to date' | translate }}</span>
                  } @else {
                    <span class="text-muted" [title]="'The package is no longer available at its owner.' | translate">{{ 'Unknown' | translate }}</span>
                  }
                </td>
                <td>{{ i.lastSync | date: 'medium' }}</td>
                <td class="text-right text-nowrap p-r-16">
                  @if (i.mode === 'follow' && !i.deprecated) {
                    <button class="btn btn-default btn-sm m-r-4" type="button" [disabled]="busy() === i.localId" (click)="sync(i)">{{ 'Sync now' | translate }}</button>
                  }
                  <a class="btn btn-default btn-sm" [routerLink]="['/', i.kind, i.localId]">{{ 'Open in repository' | translate }}</a>
                  <button class="btn btn-danger btn-sm m-l-4" type="button" [disabled]="busy() === i.localId" (click)="remove(i)">{{ 'Remove' | translate }}</button>
                </td>
              </tr>
            }
          </tbody>
        </table>
      }
    </div>
  `,
})
export class ImportedComponent implements OnInit {
  private hub = inject(HubService);
  private alert = inject(AlertService);
  private modal = inject(ModalService);
  readonly root = HUB_ROOT;
  imports = signal<ImportInfo[]>([]);
  loading = signal(true);
  busy = signal<string | null>(null);

  ngOnInit() {
    this.load();
  }

  async load() {
    try {
      this.imports.set((await this.hub.imports()).sort((a, b) => a.name.localeCompare(b.name)));
    } catch (e) {
      this.alert.addServerFailure(e);
    } finally {
      this.loading.set(false);
    }
  }

  versionList(i: ImportInfo) {
    return i.versions
      .map((v) => v.version)
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
      .join(', ');
  }

  async sync(i: ImportInfo) {
    this.busy.set(i.localId);
    try {
      const r = await this.hub.syncImport(i.localId);
      this.alert.success(r.added.length ? `${i.name}: added ${r.added.join(', ')}.` : `${i.name} is up to date.`);
      await this.load();
    } catch (e) {
      this.alert.addServerFailure(e);
    } finally {
      this.busy.set(null);
    }
  }

  async remove(i: ImportInfo) {
    const what = i.merged
      ? `This removes ${versionsText(i.versions.length, 'hub version')} from "${i.name}". The item and its own versions stay.`
      : `This deletes "${i.name}" and ${versionsText(i.versions.length, 'version')} from this tenant's repository. Devices can no longer install them.`;
    try {
      await this.modal.confirm('Remove import', what, Status.DANGER, { ok: 'Remove', cancel: 'Cancel' });
    } catch {
      return;
    }
    this.busy.set(i.localId);
    try {
      await this.hub.removeImport(i.localId);
      this.alert.success(`Removed ${i.name}.`);
      await this.load();
    } catch (e) {
      this.alert.addServerFailure(e);
    } finally {
      this.busy.set(null);
    }
  }
}
