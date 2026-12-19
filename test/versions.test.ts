import { describe, expect, test } from "bun:test";
import {
  compareVersionOrder,
  compareVersions,
  isStableVersion,
  isValidVersion,
  maxVersion,
  parseVersion,
} from "../src/lib/versions.ts";

describe("isValidVersion", () => {
  test.each(["1.0.0", "0.0.1", "10.20.30", "1.2.3-beta.1", "1.2.3+build.5", "1.2.3-rc.1+sha.abc"])(
    "accepts %s",
    (version) => {
      expect(isValidVersion(version)).toBe(true);
    },
  );

  test.each(["", "1", "1.2", "v1.2.3", "1.2.3.4", "latest", "1.2.x", "1.2.3-"])(
    "rejects %s",
    (version) => {
      expect(isValidVersion(version)).toBe(false);
    },
  );
});

describe("compareVersions", () => {
  test("orders by major, minor and patch", () => {
    expect(compareVersions("1.0.0", "2.0.0")).toBeLessThan(0);
    expect(compareVersions("1.10.0", "1.9.0")).toBeGreaterThan(0);
    expect(compareVersions("1.0.1", "1.0.0")).toBeGreaterThan(0);
    expect(compareVersions("1.2.3", "1.2.3")).toBe(0);
  });

  test("treats prereleases as older than the release", () => {
    expect(compareVersions("1.0.0-rc.1", "1.0.0")).toBeLessThan(0);
  });
});

describe("compareVersionOrder", () => {
  test("orders by semver precedence for normal versions", () => {
    expect(compareVersionOrder("1.0.0", "2.0.0")).toBeLessThan(0);
    expect(compareVersionOrder("1.10.0", "1.9.0")).toBeGreaterThan(0);
    expect(compareVersionOrder("1.0.0-rc.1", "1.0.0")).toBeLessThan(0);
  });

  test("breaks build-metadata ties deterministically", () => {
    expect(compareVersionOrder("1.0.0+a", "1.0.0+b")).toBeLessThan(0);
    expect(compareVersionOrder("1.0.0+b", "1.0.0+a")).toBeGreaterThan(0);
    expect(compareVersionOrder("1.0.0+a", "1.0.0+a")).toBe(0);
  });
});

describe("parseVersion", () => {
  test("parses major, minor, and patch components", () => {
    expect(parseVersion("13.7.2")).toEqual({ major: 13, minor: 7, patch: 2 });
    expect(parseVersion("1.2.3-beta.1")).toEqual({
      major: 1,
      minor: 2,
      patch: 3,
    });
  });

  test("returns undefined for invalid versions", () => {
    expect(parseVersion("1.2")).toBeUndefined();
    expect(parseVersion("latest")).toBeUndefined();
  });
});

describe("maxVersion", () => {
  test("returns the highest version", () => {
    expect(maxVersion(["1.0.0", "1.10.0", "1.9.9"])).toBe("1.10.0");
  });

  test("ignores invalid versions", () => {
    expect(maxVersion(["1.0.0", "not-a-version", "2.0"])).toBe("1.0.0");
  });

  test("returns undefined when nothing is valid", () => {
    expect(maxVersion([])).toBeUndefined();
    expect(maxVersion(["latest", ""])).toBeUndefined();
  });

  test("accepts any iterable", () => {
    expect(maxVersion(new Set(["0.9.0", "0.10.0"]))).toBe("0.10.0");
  });

  test("returns the same result for build-metadata variants regardless of input order", () => {
    expect(maxVersion(["1.0.0+a", "1.0.0+b"])).toBe("1.0.0+b");
    expect(maxVersion(["1.0.0+b", "1.0.0+a"])).toBe("1.0.0+b");
  });
});

describe("isStableVersion", () => {
  test("accepts releases", () => {
    expect(isStableVersion("1.2.3")).toBe(true);
    expect(isStableVersion("1.2.3+build.7")).toBe(true);
  });

  test("rejects prereleases", () => {
    expect(isStableVersion("1.2.3-beta.1")).toBe(false);
    expect(isStableVersion("2.0.0-rc.1")).toBe(false);
  });
});
