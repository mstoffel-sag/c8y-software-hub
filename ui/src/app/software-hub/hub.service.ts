import { Injectable, inject } from '@angular/core';
import { FetchClient } from '@c8y/client';

const BASE = '/service/software-hub';

export interface Catalog {
  id: string;
  name: string;
  description?: string;
  ownerTenant: string;
  packageCount?: number;
  subscribed?: boolean;
  subscriptionId?: string;
}

export interface PackageSummary {
  ownerTenant: string;
  sourceId: string;
  name: string;
  description?: string;
  kind: 'software' | 'firmware';
  softwareType?: string;
  deviceType?: string;
  catalogs: { id: string; name: string }[];
  latestVersion?: string;
  versionCount: number;
  status: 'not_imported' | 'imported' | 'update_available';
  localId?: string;
}

export interface PackageVersion {
  sourceId: string;
  version: string;
  binary: 'hub' | 'external' | 'provided';
  imported: boolean;
}

export interface PackageDetail extends Omit<PackageSummary, 'latestVersion' | 'versionCount'> {
  versions: PackageVersion[];
}

export interface ImportInfo {
  localId: string;
  name: string;
  kind: 'software' | 'firmware';
  ownerTenant: string;
  catalogId: string;
  sourceId: string;
  mode: 'pinned' | 'follow';
  importedAt: string;
  lastSync: string;
  merged?: boolean;
  versions: { localId: string; sourceId: string; version: string }[];
  updatesAvailable?: number;
}

export type OfferedTo = 'all' | string[];

export interface OwnedCatalog extends Catalog {
  offeredTo: OfferedTo;
  subscribers?: string[];
}

export interface Subtenant {
  id: string;
  domain?: string;
  company?: string;
  hubSubscribed: boolean;
}

export interface OwnerInfo {
  owner: boolean;
  /** Catalogs of some owner are visible to this tenant. In platform mode an enterprise is owner and subscriber. */
  subscriber?: boolean;
  tenant: string;
  mode?: 'platform' | 'enterprise';
  subtenants?: Subtenant[];
}

export class HubError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Client for the software-hub microservice. Calls run as the logged-in user. */
@Injectable({ providedIn: 'root' })
export class HubService {
  private fetchClient = inject(FetchClient);
  private ownerInfo?: Promise<OwnerInfo>;

  /** Whether this tenant owns catalogs. Cached; a failure (hub not reachable) counts as "not an owner". */
  owner(refresh = false): Promise<OwnerInfo> {
    if (refresh || !this.ownerInfo) {
      this.ownerInfo = this.call<OwnerInfo>('GET', '/owner').catch(() => ({ owner: false, tenant: '' }));
    }
    return this.ownerInfo;
  }

  ownedCatalogs() {
    return this.call<OwnedCatalog[]>('GET', '/catalogs?scope=owned');
  }

  createCatalog(body: { name: string; description: string; offeredTo: OfferedTo }) {
    return this.call<OwnedCatalog>('POST', '/catalogs', body);
  }

  updateCatalog(id: string, body: { name?: string; description?: string; offeredTo?: OfferedTo }) {
    return this.call<OwnedCatalog>('PATCH', `/catalogs/${id}`, body);
  }

  deleteCatalog(id: string) {
    return this.call('DELETE', `/catalogs/${id}`);
  }

  /** Publish a repository item into a catalog, or withdraw it. */
  setPublished(catalogId: string, itemId: string, published: boolean) {
    return this.call(published ? 'PUT' : 'DELETE', `/catalogs/${catalogId}/packages/${itemId}`);
  }

  offeredCatalogs() {
    return this.call<Catalog[]>('GET', '/catalogs?scope=offered');
  }

  subscribe(catalog: Pick<Catalog, 'id' | 'ownerTenant'>) {
    return this.call('POST', '/subscriptions', { catalogId: catalog.id, ownerTenant: catalog.ownerTenant });
  }

  unsubscribe(subscriptionId: string) {
    return this.call('DELETE', `/subscriptions/${subscriptionId}`);
  }

  packages(filter: { catalog?: string; kind?: string; q?: string } = {}) {
    const params = new URLSearchParams(Object.entries(filter).filter(([, v]) => !!v) as [string, string][]);
    const qs = params.toString();
    return this.call<PackageSummary[]>('GET', `/packages${qs ? `?${qs}` : ''}`);
  }

  package(ownerTenant: string, sourceId: string) {
    return this.call<PackageDetail>('GET', `/packages/${encodeURIComponent(ownerTenant)}/${encodeURIComponent(sourceId)}`);
  }

  imports() {
    return this.call<ImportInfo[]>('GET', '/imports');
  }

  importPackage(body: { ownerTenant: string; sourceId: string; catalogId?: string; mode: string; versions: string[] | 'all'; merge?: boolean }) {
    return this.call<ImportInfo & { skippedVersions?: string[] }>('POST', '/imports', body);
  }

  updateImport(localId: string, body: { mode?: string; addVersions?: string[]; removeVersions?: string[] }) {
    return this.call<ImportInfo>('PATCH', `/imports/${localId}`, body);
  }

  removeImport(localId: string) {
    return this.call('DELETE', `/imports/${localId}`);
  }

  /** The hub answers lists as JSON arrays, single objects as objects, and 204 with no body. */
  private async call<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await this.fetchClient.fetch(BASE + path, {
      method,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    const data = text ? JSON.parse(text) : undefined;
    if (!res.ok) throw new HubError(res.status, data?.error ?? `${res.status} ${res.statusText}`);
    return data as T;
  }
}
