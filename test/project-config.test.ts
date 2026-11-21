import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const readProjectFile = (name: string): string =>
  readFileSync(new URL(`../${name}`, import.meta.url), "utf8");

const EXACT_VERSION = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;

describe("npm configuration", () => {
  it("saves exact versions when installing dependencies (.npmrc)", () => {
    const settings = readProjectFile(".npmrc")
      .split("\n")
      .map((line) => line.trim());

    expect(settings).toContain("save-exact=true");
  });

  it("pins every dependency in package.json to an exact version (no ^ or ~)", () => {
    const manifest = JSON.parse(readProjectFile("package.json")) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const notExact = Object.entries({
      ...manifest.dependencies,
      ...manifest.devDependencies,
    }).filter(([, version]) => !EXACT_VERSION.test(version));

    expect(notExact).toEqual([]);
  });
});

describe("Node version", () => {
  it("pins in .nvmrc the exact Node version the project runs on", () => {
    expect(readProjectFile(".nvmrc").trim()).toBe(process.versions.node);
  });
});
