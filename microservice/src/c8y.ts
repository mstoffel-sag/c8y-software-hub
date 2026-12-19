// Minimal Cumulocity REST client on top of Node's fetch.

export class HttpError extends Error {
  constructor(public status: number, message: string, public details?: unknown) {
    super(message);
  }
}

export type Headers = Record<string, string>;

export interface ManagedObject {
  id: string;
  type?: string;
  name?: string;
  [fragment: string]: any;
}

const MO_CONTENT_TYPE = "application/vnd.com.nsn.cumulocity.managedObject+json";

export class C8yClient {
  constructor(
    readonly baseUrl: string,
    private readonly headers: Headers,
    /** Public URL to retry against when the internal call is rejected (see callerClient). */
    private readonly fallbackBaseUrl?: string,
  ) {}

  async request<T = any>(method: string, path: string, body?: unknown, contentType = "application/json"): Promise<T> {
    const res = await this.fetchRaw(method, path, body, contentType);
    if (res.status === 204) return undefined as T;
    const text = await res.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  /** Raw fetch, throws HttpError on non-2xx. Retries once against the fallback URL on 401. */
  async fetchRaw(method: string, path: string, body?: unknown, contentType = "application/json"): Promise<Response> {
    let res = await this.send(this.baseUrl, method, path, body, contentType);
    if (res.status === 401 && this.fallbackBaseUrl) {
      res = await this.send(this.fallbackBaseUrl, method, path, body, contentType);
    }
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      let details: unknown = text;
      try {
        details = JSON.parse(text);
      } catch {
        /* keep text */
      }
      const msg = (details as any)?.message ?? `${method} ${path} failed with ${res.status}`;
      throw new HttpError(res.status, msg, details);
    }
    return res;
  }

  private send(base: string, method: string, path: string, body: unknown, contentType: string) {
    const headers: Headers = { Accept: "application/json", ...this.headers };
    if (body !== undefined) headers["Content-Type"] = contentType;
    return fetch(base.replace(/\/$/, "") + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  get<T = any>(path: string) {
    return this.request<T>("GET", path);
  }

  getMo(id: string) {
    return this.get<ManagedObject>(`/inventory/managedObjects/${encodeURIComponent(id)}?withParents=false`);
  }

  createMo(body: Omit<ManagedObject, "id">) {
    return this.request<ManagedObject>("POST", "/inventory/managedObjects", body, MO_CONTENT_TYPE);
  }

  /** Creates a managed object and links it as child addition of the parent in one call. */
  createChildAddition(parentId: string, body: Omit<ManagedObject, "id">) {
    return this.request<ManagedObject>(
      "POST",
      `/inventory/managedObjects/${encodeURIComponent(parentId)}/childAdditions`,
      body,
      MO_CONTENT_TYPE,
    );
  }

  updateMo(id: string, body: Partial<ManagedObject>) {
    return this.request<ManagedObject>("PUT", `/inventory/managedObjects/${encodeURIComponent(id)}`, body, MO_CONTENT_TYPE);
  }

  deleteMo(id: string) {
    return this.request<void>("DELETE", `/inventory/managedObjects/${encodeURIComponent(id)}`);
  }

  /** Lists all managed objects matching the query parameters, following pages. */
  async listMos(params: Record<string, string>): Promise<ManagedObject[]> {
    const out: ManagedObject[] = [];
    const pageSize = 2000;
    for (let page = 1; page < 100; page++) {
      const qs = new URLSearchParams({ ...params, pageSize: String(pageSize), currentPage: String(page), withParents: "false" });
      const res = await this.get<{ managedObjects: ManagedObject[] }>(`/inventory/managedObjects?${qs}`);
      out.push(...res.managedObjects);
      if (res.managedObjects.length < pageSize) break;
    }
    return out;
  }

  /** Full managed objects of all child additions (references only carry id and name, so fetch by ids). */
  async childAdditions(parentId: string): Promise<ManagedObject[]> {
    const ids: string[] = [];
    const pageSize = 2000;
    for (let page = 1; page < 100; page++) {
      const res = await this.get<{ references: { managedObject: ManagedObject }[] }>(
        `/inventory/managedObjects/${encodeURIComponent(parentId)}/childAdditions?pageSize=${pageSize}&currentPage=${page}&withChildren=false`,
      );
      ids.push(...res.references.map((r) => r.managedObject.id));
      if (res.references.length < pageSize) break;
    }
    const out: ManagedObject[] = [];
    for (let i = 0; i < ids.length; i += 100) {
      out.push(...(await this.listMos({ ids: ids.slice(i, i + 100).join(",") })));
    }
    return out;
  }
}

export function basicAuth(user: string, password: string) {
  return "Basic " + Buffer.from(`${user}:${password}`).toString("base64");
}
