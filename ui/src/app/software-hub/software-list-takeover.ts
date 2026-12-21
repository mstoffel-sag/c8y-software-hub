import { Component, Injectable, Injector, Type, inject } from '@angular/core';
import { NavigationEnd, Route, Router, NavigationStart } from '@angular/router';
import { ActionBarFactory, ActionBarItem, CoreModule } from '@c8y/ngx-components';
import { Observable, filter, map, startWith } from 'rxjs';
import { SoftwareListComponent } from './software-list.component';
import { softwareListPrefs } from './software-list-prefs';

/*
 * Shows the grouped SoftwareListComponent at Management > Software repository.
 *
 * Device Management registers `software` with hookRoute, and its RouterService keeps the first
 * route per path, so a plugin cannot register its own. Instead this swaps the component on that
 * route object before each navigation. Detail pages (`software/:id`) are untouched. If a Device
 * Management update renames or restructures the route, nothing is found and the standard list
 * shows: the takeover fails safe.
 */
const LIST_URL = /^\/software\/?(?:[?#]|$)/;
/** An empty route of this plugin, passed through to make the router build the list again. */
export const SWITCH_PATH = 'software-hub/switch-list';
const SWITCH_URL = `/${SWITCH_PATH}`;

@Component({ selector: 'hub-switch-list', standalone: true, template: '' })
export class SwitchListComponent {}

@Injectable({ providedIn: 'root' })
export class SoftwareListTakeover {
  private router = inject(Router);
  private original?: Type<unknown>;
  private started = false;

  /** Called once; safe to call again. */
  start() {
    if (this.started) return;
    this.started = true;
    // The router reads route.component after NavigationStart, so patching here applies to that navigation.
    this.router.events.pipe(filter((e) => e instanceof NavigationStart)).subscribe(() => this.patch());
    softwareListPrefs.changed.subscribe(() => this.reshow());
    this.patch();
    // Plugins can load after the first navigation: if the list is already on screen, show it again.
    if (this.wantsGrouped() && LIST_URL.test(this.router.url)) this.reshow();
  }

  /** True when the route was found, so the grouped list can show. */
  get available() {
    return !!this.route();
  }

  private wantsGrouped() {
    return !softwareListPrefs.classic() && !!this.route();
  }

  private route(): Route | undefined {
    return this.router.config.find((r) => r.path === 'software' && !!r.component && !r.children?.length && !r.loadChildren);
  }

  private patch() {
    const r = this.route();
    if (!r) return;
    if (r.component !== SoftwareListComponent) this.original = r.component;
    const want = softwareListPrefs.classic() && this.original ? this.original : SoftwareListComponent;
    if (r.component !== want) r.component = want;
  }

  /** Swaps the list on screen by leaving and re-entering the route, without a history entry. */
  private reshow() {
    if (!LIST_URL.test(this.router.url)) return;
    const url = this.router.url;
    // Not via '/': Device Management redirects that to its first menu entry.
    this.router.navigateByUrl(SWITCH_URL, { skipLocationChange: true }).then(() => this.router.navigateByUrl(url, { replaceUrl: true }));
  }
}

/** "Grouped view" in the standard list's action bar, to switch back. */
@Component({
  selector: 'hub-grouped-view-button',
  standalone: true,
  imports: [CoreModule],
  template: `
    <button class="btn btn-link" type="button" [title]="'Show one row per software name, with its software types' | translate" (click)="grouped()">
      <i c8yIcon="th-list"></i> {{ 'Grouped view' | translate }}
    </button>
  `,
})
export class GroupedViewButtonComponent {
  grouped() {
    softwareListPrefs.set('grouped');
  }
}

@Injectable()
export class SoftwareListActionFactory implements ActionBarFactory {
  private router = inject(Router);
  private injector = inject(Injector);
  private takeover = inject(SoftwareListTakeover);

  constructor() {
    // Action bar factories are created on app start, so this is where the takeover starts.
    this.takeover.start();
  }

  get(): Observable<ActionBarItem[]> {
    return this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      startWith(null),
      map(() =>
        LIST_URL.test(this.router.url) && softwareListPrefs.classic() && this.takeover.available
          ? [{ placement: 'right', priority: 10, component: GroupedViewButtonComponent, injector: this.injector } as ActionBarItem]
          : [],
      ),
    );
  }
}
