import { Component, OnInit, inject, signal } from '@angular/core';
import { AlertService, CoreModule } from '@c8y/ngx-components';
import { Catalog, HubService } from './hub.service';

/** Catalogs offered to this tenant, with a Subscribe switch each. */
@Component({
  selector: 'hub-catalogs',
  standalone: true,
  imports: [CoreModule],
  template: `
    <c8y-title>{{ 'Software hub' | translate }}</c8y-title>
    <div class="card content-fullpage">
      <div class="card-header separator">
        <h4 class="card-title">{{ 'Catalogs offered to this tenant' | translate }}</h4>
      </div>
      @if (loading()) {
        <c8y-loading></c8y-loading>
      } @else if (!catalogs().length) {
        <c8y-ui-empty-state
          icon="book"
          [title]="'No catalogs offered' | translate"
          [subtitle]="'Your enterprise tenant has not offered any catalogs to this tenant yet.' | translate"
          [horizontal]="false"
        ></c8y-ui-empty-state>
      } @else {
        <table class="table table-striped hub-table">
          <thead>
            <tr>
              <th>{{ 'Catalog' | translate }}</th>
              <th>{{ 'Owner' | translate }}</th>
              <th class="text-right">{{ 'Packages' | translate }}</th>
              <th>{{ 'Subscribed' | translate }}</th>
            </tr>
          </thead>
          <tbody>
            @for (c of catalogs(); track c.ownerTenant + c.id) {
              <tr>
                <td>
                  <strong>{{ c.name }}</strong>
                  @if (c.description) {
                    <div class="text-muted small">{{ c.description }}</div>
                  }
                </td>
                <td>{{ c.ownerTenant }}</td>
                <td class="text-right">{{ c.packageCount ?? 0 }}</td>
                <td>
                  <label class="c8y-switch">
                    <input
                      type="checkbox"
                      [checked]="c.subscribed"
                      [disabled]="busy() === c.id"
                      (change)="toggle(c)"
                      [attr.aria-label]="('Subscribe to' | translate) + ' ' + c.name"
                    />
                    <span></span>
                  </label>
                </td>
              </tr>
            }
          </tbody>
        </table>
      }
    </div>
  `,
})
export class CatalogsComponent implements OnInit {
  private hub = inject(HubService);
  private alert = inject(AlertService);
  catalogs = signal<Catalog[]>([]);
  loading = signal(true);
  busy = signal<string | null>(null);

  ngOnInit() {
    this.load();
  }

  async load() {
    try {
      this.catalogs.set(await this.hub.offeredCatalogs());
    } catch (e) {
      this.alert.addServerFailure(e);
    } finally {
      this.loading.set(false);
    }
  }

  async toggle(c: Catalog) {
    this.busy.set(c.id);
    try {
      if (c.subscribed && c.subscriptionId) {
        await this.hub.unsubscribe(c.subscriptionId);
        this.alert.success(`Unsubscribed from ${c.name}. Imported packages stay in the repository.`);
      } else {
        await this.hub.subscribe(c);
        this.alert.success(`Subscribed to ${c.name}.`);
      }
      await this.load();
    } catch (e) {
      this.alert.addServerFailure(e);
      await this.load();
    } finally {
      this.busy.set(null);
    }
  }
}
