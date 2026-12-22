import { Component, input } from '@angular/core';
import { CoreModule } from '@c8y/ngx-components';
import { GroupStatus } from './browse-groups';

const LABELS: Record<GroupStatus, [string, string]> = {
  not_imported: ['Not added', 'tag--default'],
  imported: ['In this tenant', 'tag--success'],
  partly_imported: ['Partly in this tenant', 'tag--info'],
  update_available: ['New versions', 'tag--warning'],
};

@Component({
  selector: 'hub-status-badge',
  standalone: true,
  imports: [CoreModule],
  template: `<span class="tag" [class]="cls()">{{ label() | translate }}</span>`,
})
export class StatusBadgeComponent {
  status = input.required<GroupStatus>();
  label = () => LABELS[this.status()][0];
  cls = () => 'tag ' + LABELS[this.status()][1];
}
