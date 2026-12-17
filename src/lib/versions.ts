export function isValidVersion(version: string): boolean {
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(version)) {
    return false;
  }

  try {
    Bun.semver.order(version, version);
    return true;
  } catch {
    return false;
  }
}

export function compareVersions(a: string, b: string): number {
  return Bun.semver.order(a, b);
}

export interface ParsedVersion {
  major: number;
  minor: number;
  patch: number;
}

export function parseVersion(version: string): ParsedVersion | undefined {
  if (!isValidVersion(version)) return undefined;
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(version);
  if (!match) return undefined;

  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
  };
}

export function maxVersion(versions: Iterable<string>): string | undefined {
  let max: string | undefined;

  for (const version of versions) {
    if (!isValidVersion(version)) continue;
    if (max === undefined || compareVersions(version, max) > 0) {
      max = version;
    }
  }

  return max;
}

export function isStableVersion(version: string): boolean {
  return Bun.semver.satisfies(version, "*");
}
