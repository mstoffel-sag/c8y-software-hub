import { Component, OnInit, inject, output, signal } from '@angular/core';
import { AlertService, CoreModule } from '@c8y/ngx-components';
import { Catalog, HubService } from './hub.service';

/** Catalogs offered to this tenant, with a Subscribe switch each. A panel above the list in Add from hub. */
@Component({
  selector: 'hub-catalogs',
  standalone: true,
  imports: [CoreModule],
  template: `
    <div class="card m-b-0">
      <div class="card-header separator d-flex a-i-center">
        <h4 class="card-title">{{ 'Catalogs' | translate }}</h4>
        <button class="btn btn-dot m-l-auto" type="button" [title]="'Close' | translate" (click)="closed.emit()"><i c8yIcon="times"></i></button>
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
        <ul class="list-group m-b-0">
          @for (c of catalogs(); track c.ownerTenant + c.id) {
            <li class="list-group-item d-flex a-i-center gap-16">
              <div style="min-width: 0">
                <strong>{{ c.name }}</strong>
                @if (c.description) {
                  <div class="text-muted small">{{ c.description }}</div>
                }
                <div class="text-muted small">
                  {{ c.packageCount ?? 0 }} {{ (c.packageCount === 1 ? 'package' : 'packages') | translate }} · {{ 'Owner' | translate }} {{ c.ownerTenant }}
                </div>
              </div>
              <label class="c8y-switch m-l-auto" [title]="(c.subscribed ? 'Subscribed' : 'Not subscribed') | translate">
                <input type="checkbox" [checked]="c.subscribed" [disabled]="busy() === c.id" (change)="toggle(c)" [attr.aria-label]="('Subscribe to' | translate) + ' ' + c.name" />
                <span></span>
              </label>
            </li>
          }
        </ul>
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
  /** A subscription was added or removed. */
  changed = output<void>();
  closed = output<void>();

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
        this.alert.success(`Unsubscribed from ${c.name}. Packages already added stay in this tenant.`);
      } else {
        await this.hub.subscribe(c);
        this.alert.success(`Subscribed to ${c.name}.`);
      }
      this.changed.emit();
      await this.load();
    } catch (e) {
      this.alert.addServerFailure(e);
      await this.load();
    } finally {
      this.busy.set(null);
    }
  }
}
