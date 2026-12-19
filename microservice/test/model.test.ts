import { describe, expect, it } from "vitest";
import {
  classifyUrl,
  compareVersions,
  copyItemFields,
  isBaseVersion,
  isOffered,
  latestVersion,
  localUrl,
  parseOfferedTo,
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
