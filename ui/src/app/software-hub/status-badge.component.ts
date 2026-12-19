import { Component, input } from '@angular/core';
import { CoreModule } from '@c8y/ngx-components';
import { PackageSummary } from './hub.service';

const LABELS: Record<PackageSummary['status'], [string, string]> = {
  not_imported: ['Not imported', 'tag--default'],
  imported: ['Imported', 'tag--success'],
  update_available: ['Update available', 'tag--warning'],
};

@Component({
  selector: 'hub-status-badge',
  standalone: true,
  imports: [CoreModule],
  template: `<span class="tag" [class]="cls()">{{ label() | translate }}</span>`,
})
export class StatusBadgeComponent {
  status = input.required<PackageSummary['status']>();
  label = () => LABELS[this.status()][0];
  cls = () => 'tag ' + LABELS[this.status()][1];
}
