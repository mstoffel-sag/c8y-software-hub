import { describe, expect, it } from "vitest";
import {
  classifyUrl,
  compareVersions,
  copyItemFields,
  isBaseVersion,
  isOffered,
  latestVersion,
  localUrl,
  addSubscribers,
  parseOfferedTo,
  selectSubtenants,
  isEnterpriseOwner,
  modeOf,
  platformOfferable,
  platformOwnersFor,
  type TenantInfo,
  isOfferedVersion,
  patchOf,
  withPatchBases,
  type SourceVersion,
  excludedVersions,
  missing,
} from "../src/model.js";

describe("classifyUrl", () => {
  it("detects binaries uploaded to the owner tenant", () => {
    expect(classifyUrl("https://owner.eu-latest.cumulocity.com/inventory/binaries/4711")).toEqual({ kind: "platform", binaryId: "4711" });
    expect(classifyUrl("/inventory/binaries/12")).toEqual({ kind: "platform", binaryId: "12" });
  });
  it("keeps external URLs", () => {
    expect(classifyUrl("https://repo.example.com/pkg_1.0.deb")).toEqual({ kind: "external", url: "https://repo.example.com/pkg_1.0.deb" });
    expect(classifyUrl("https://example.com/inventory/binaries/abc")).toEqual({
      kind: "external",
      url: "https://example.com/inventory/binaries/abc",
    });
  });
  it("treats empty or missing URLs as provided", () => {
    expect(classifyUrl("")).toEqual({ kind: "provided" });
    expect(classifyUrl(undefined)).toEqual({ kind: "provided" });
  });
});

describe("localUrl", () => {
  it("points uploaded binaries at the hub in the subscriber's domain", () => {
    expect(localUrl("https://o.example/inventory/binaries/9", "sub.eu-latest.cumulocity.com", "88231")).toBe(
      "https://sub.eu-latest.cumulocity.com/service/software-hub/binaries/88231",
    );
  });
  it("copies external URLs and empty ones as is", () => {
    expect(localUrl("https://repo.example.com/a.deb", "sub", "1")).toBe("https://repo.example.com/a.deb");
    expect(localUrl("", "sub", "1")).toBe("");
  });
});

describe("offers", () => {
  it("parses offeredTo", () => {
    expect(parseOfferedTo(undefined)).toBe("all");
    expect(parseOfferedTo(["t1", "t2", "t1"])).toEqual(["t1", "t2"]);
    expect(() => parseOfferedTo("t1")).toThrow();
    expect(() => parseOfferedTo(["t1; drop"])).toThrow();
  });
  it("checks whether a tenant may subscribe", () => {
    expect(isOffered("all", "t9")).toBe(true);
    expect(isOffered(["t1"], "t1")).toBe(true);
    expect(isOffered(["t1"], "t2")).toBe(false);
  });
});

describe("versions", () => {
  it("orders naturally", () => {
    expect(compareVersions("1.2.10", "1.2.9")).toBeGreaterThan(0);
    expect(latestVersion(["1.0.0", "1.10.0", "1.9.3"])).toBe("1.10.0");
    expect(latestVersion([])).toBeUndefined();
  });
  it("skips firmware patches", () => {
    expect(isBaseVersion({ id: "1", type: "c8y_FirmwareBinary" }, "firmware")).toBe(true);
    expect(isBaseVersion({ id: "2", type: "c8y_FirmwareBinary", c8y_Patch: { dependency: "1.0" } }, "firmware")).toBe(false);
    expect(isBaseVersion({ id: "3", type: "c8y_SoftwareBinary" }, "firmware")).toBe(false);
  });
});

describe("copyItemFields", () => {
  it("copies what Device Management needs and nothing hub-specific", () => {
    const out = copyItemFields({
      id: "1",
      type: "c8y_Software",
      name: "nginx",
      softwareType: "apt",
      c8y_Filter: { type: "thin-edge.io" },
      c8y_SoftwareHubPublished: { catalogs: ["5"] },
    });
    expect(out).toEqual({
      type: "c8y_Software",
      name: "nginx",
      description: "",
      c8y_Global: {},
      softwareType: "apt",
      c8y_Filter: { type: "thin-edge.io" },
    });
  });
});

describe("normalizeIds", () => {
  it("turns numeric ids into strings and leaves the rest alone", async () => {
    const { normalizeIds } = await import("../src/model.js");
    expect(normalizeIds({ catalogId: 322475435, versions: [1, "2"], mode: "pinned" })).toEqual({
      catalogId: "322475435",
      versions: ["1", "2"],
      mode: "pinned",
    });
    expect(normalizeIds({ versions: "all" })).toEqual({ versions: "all" });
    expect(normalizeIds(undefined)).toBeUndefined();
  });
});

describe("selectSubtenants", () => {
  const tenants = [
    { id: "t1", domain: "owner.example.com" },
    { id: "t3", domain: "zeta.example.com", parent: "t1" },
    { id: "t2", domain: "alpha.example.com", parent: "t1" },
    { id: "t9", domain: "other.example.com", parent: "t8" },
    { id: "t4" },
  ];
  it("lists the owner's subtenants sorted by domain, without the owner itself", () => {
    expect(selectSubtenants(tenants, "t1", []).map((t) => t.id)).toEqual(["t2", "t4", "t3"]);
  });
  it("leaves out tenants under another parent", () => {
    expect(selectSubtenants(tenants, "t1", []).some((t) => t.id === "t9")).toBe(false);
  });
  it("marks tenants the hub runs in", () => {
    const out = selectSubtenants(tenants, "t1", ["t1", "t3"]);
    expect(out.find((t) => t.id === "t3")?.hubSubscribed).toBe(true);
    expect(out.find((t) => t.id === "t2")?.hubSubscribed).toBe(false);
  });
  it("returns an empty list when there are no subtenants", () => {
    expect(selectSubtenants([{ id: "t1" }], "t1", ["t1"])).toEqual([]);
  });
});

describe("addSubscribers", () => {
  const sub = (ownerTenant: string, catalogId: unknown) => ({ id: "1", c8y_SoftwareHubSubscription: { ownerTenant, catalogId } });
  it("collects tenants per catalog across subtenants", () => {
    const map = new Map<string, string[]>();
    addSubscribers(map, "t2", [sub("t1", "100"), sub("t1", "200")], "t1");
    addSubscribers(map, "t3", [sub("t1", "100")], "t1");
    expect(Object.fromEntries(map)).toEqual({ "100": ["t2", "t3"], "200": ["t2"] });
  });
  it("ignores subscriptions to another owner and malformed ones", () => {
    const map = addSubscribers(new Map(), "t2", [sub("t7", "100"), sub("t1", undefined), sub("t1", "abc"), { id: "2" }], "t1");
    expect(map.size).toBe(0);
  });
  it("accepts numeric catalog ids and counts a tenant once per catalog", () => {
    const map = addSubscribers(new Map(), "t2", [sub("t1", 100), sub("t1", "100")], "t1");
    expect(Object.fromEntries(map)).toEqual({ "100": ["t2"] });
  });
});

describe("platform mode hierarchy", () => {
  // management ─┬─ entA (enterprise) ─┬─ a1
  //             │                     └─ a2
  //             ├─ entB (enterprise) ── b1
  //             ├─ basic (no parent listed: directly under management)
  //             └─ noEnt (may not create tenants) ── n1
  const tenants: TenantInfo[] = [
    { id: "entA", parent: "management", allowCreateTenants: true },
    { id: "a1", parent: "entA" },
    { id: "a2", parent: "entA" },
    { id: "entB", parent: "management", allowCreateTenants: true },
    { id: "b1", parent: "entB" },
    { id: "basic" },
    { id: "noEnt", parent: "management", allowCreateTenants: false },
    { id: "n1", parent: "noEnt" },
  ];
  const table = new Map(tenants.map((t) => [t.id, t]));

  it("detects the mode from the hosting tenant", () => {
    expect(modeOf("management")).toBe("platform");
    expect(modeOf("t12345")).toBe("enterprise");
  });
  it("treats tenants under management that may create tenants as enterprise owners", () => {
    expect(isEnterpriseOwner(table, "entA", "management")).toBe(true);
    expect(isEnterpriseOwner(table, "noEnt", "management")).toBe(false);
    expect(isEnterpriseOwner(table, "a1", "management")).toBe(false);
    expect(isEnterpriseOwner(table, "management", "management")).toBe(false);
  });
  it("shows management and the own enterprise, never another enterprise", () => {
    expect(platformOwnersFor(table, "a1", "management")).toEqual(["management", "entA"]);
    expect(platformOwnersFor(table, "b1", "management")).toEqual(["management", "entB"]);
    expect(platformOwnersFor(table, "entA", "management")).toEqual(["management"]);
    expect(platformOwnersFor(table, "basic", "management")).toEqual(["management"]);
    expect(platformOwnersFor(table, "n1", "management")).toEqual(["management"]);
    expect(platformOwnersFor(table, "management", "management")).toEqual([]);
    expect(platformOwnersFor(table, "unknown", "management")).toEqual([]);
  });
  it("lets management offer to every tenant and an enterprise only to its subtenants", () => {
    expect(platformOfferable(table, "management", "management").map((t) => t.id)).toEqual(tenants.map((t) => t.id));
    expect(platformOfferable(table, "entA", "management").map((t) => t.id)).toEqual(["a1", "a2"]);
    expect(platformOfferable(table, "a1", "management")).toEqual([]);
  });
});

describe("curated packages (hub URLs)", () => {
  it("recognizes a version behind an owner's own hub endpoint", () => {
    expect(classifyUrl("https://enta.eu-latest.cumulocity.com/service/software-hub/binaries/88231")).toEqual({
      kind: "hub",
      sourceVersionId: "88231",
    });
  });
  it("points a curated version at the subscriber's hub, keyed by the owner's version id", () => {
    expect(localUrl("https://enta.example/service/software-hub/binaries/88231", "a1.example", "99001")).toBe(
      "https://a1.example/service/software-hub/binaries/99001",
    );
  });
  it("keeps other service URLs external", () => {
    expect(classifyUrl("https://x.example/service/other/binaries/1").kind).toBe("external");
  });
});

describe("firmware patches", () => {
  const base = { id: "1", type: "c8y_FirmwareBinary", c8y_Firmware: { version: "1.0" } };
  const patch = { id: "2", type: "c8y_FirmwareBinary", c8y_Firmware: { version: "1.0.1" }, c8y_Patch: { dependency: "1.0" } };
  const swPatch = { id: "3", type: "c8y_SoftwareBinary", c8y_Patch: { dependency: "1.0" } };

  it("offers firmware patches but not software ones", () => {
    expect(isOfferedVersion(base, "firmware")).toBe(true);
    expect(isOfferedVersion(patch, "firmware")).toBe(true);
    expect(isOfferedVersion(swPatch, "software")).toBe(false);
  });
  it("reads the base version a patch depends on", () => {
    expect(patchOf(patch)).toBe("1.0");
    expect(patchOf(base)).toBeUndefined();
  });

  const available: SourceVersion[] = [
    { id: "1", version: "1.0", url: "" },
    { id: "2", version: "1.0.1", url: "", patchOf: "1.0" },
    { id: "3", version: "2.0", url: "" },
  ];
  it("adds the base version of a chosen patch", () => {
    expect(withPatchBases(["2"], available, new Set()).sort()).toEqual(["1", "2"]);
  });
  it("doesn't add the base when the tenant already has it", () => {
    expect(withPatchBases(["2"], available, new Set(["1.0"]))).toEqual(["2"]);
  });
  it("leaves base-only choices alone", () => {
    expect(withPatchBases(["3"], available, new Set())).toEqual(["3"]);
  });
});

describe("follow diff", () => {
  it("lists versions neither imported nor removed on purpose", () => {
    expect(missing(["1", "2", "3", "4"], new Set(["1"]), new Set(["3"]))).toEqual(["2", "4"]);
  });
  it("reads excluded ids as strings", () => {
    expect(excludedVersions({ id: "9", c8y_SoftwareHubSource: { excluded: [12, "13"] } })).toEqual(new Set(["12", "13"]));
    expect(excludedVersions({ id: "9" })).toEqual(new Set());
  });
});
