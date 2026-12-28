import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/sdk-client", () => ({}));

const mockListPackages = vi.fn();
const mockGetPackage = vi.fn();
const mockGetPackageVersions = vi.fn();

vi.mock("@artifact-keeper/sdk", () => ({
  listPackages: (...args: unknown[]) => mockListPackages(...args),
  getPackage: (...args: unknown[]) => mockGetPackage(...args),
  getPackageVersions: (...args: unknown[]) => mockGetPackageVersions(...args),
}));

describe("packagesApi", () => {
  beforeEach(() => vi.clearAllMocks());

  it("list returns paginated packages", async () => {
    const data = { items: [{ id: "p1" }], pagination: { total: 1 } };
    mockListPackages.mockResolvedValue({ data, error: undefined });
    const { packagesApi } = await import("../packages");
    expect(await packagesApi.list()).toEqual(data);
  });

  it("list throws on error", async () => {
    mockListPackages.mockResolvedValue({ data: undefined, error: "fail" });
    const { packagesApi } = await import("../packages");
    await expect(packagesApi.list()).rejects.toBe("fail");
  });

  it("get returns a single package", async () => {
    const pkg = { id: "p1", name: "lodash" };
    mockGetPackage.mockResolvedValue({ data: pkg, error: undefined });
    const { packagesApi } = await import("../packages");
    expect(await packagesApi.get("p1")).toEqual(pkg);
  });

  it("get throws on error", async () => {
    mockGetPackage.mockResolvedValue({ data: undefined, error: "not found" });
    const { packagesApi } = await import("../packages");
    await expect(packagesApi.get("p1")).rejects.toBe("not found");
  });

  it("keeps an untracked download count apart from a real zero", async () => {
    mockListPackages.mockResolvedValue({
      data: {
        items: [
          { id: "p1", download_count: null },
          { id: "p2", download_count: 0 },
        ],
        pagination: { total: 2 },
      },
      error: undefined,
    });
    const { packagesApi } = await import("../packages");
    const { items } = await packagesApi.list();
    expect(items.map((p) => p.download_count)).toEqual([null, 0]);
  });

  it("getVersions returns versions array", async () => {
    const versions = [{ version: "1.0.0" }];
    mockGetPackageVersions.mockResolvedValue({
      data: { versions },
      error: undefined,
    });
    const { packagesApi } = await import("../packages");
    expect(await packagesApi.getVersions("p1")).toEqual(versions);
  });

  it("getVersions throws on error", async () => {
    mockGetPackageVersions.mockResolvedValue({ data: undefined, error: "fail" });
    const { packagesApi } = await import("../packages");
    await expect(packagesApi.getVersions("p1")).rejects.toBe("fail");
  });
});

// Virtual repositories aggregate their members, and the aggregated listing
// reports the virtual key. The detail lookup only agrees with it when the
// virtual key travels along as `?repository_key=` (artifact-keeper#3532).
describe("packagesApi.get virtual-repo context", () => {
  beforeEach(() => vi.clearAllMocks());

  it("passes repository_key as a query param", async () => {
    const pkg = { id: "p1", name: "lodash", repository_key: "npm-virtual" };
    mockGetPackage.mockResolvedValue({ data: pkg, error: undefined });
    const { packagesApi } = await import("../packages");

    const result = await packagesApi.get("p1", { repository_key: "npm-virtual" });

    expect(mockGetPackage).toHaveBeenCalledWith({
      path: { id: "p1" },
      query: { repository_key: "npm-virtual" },
    });
    expect(result.repository_key).toBe("npm-virtual");
  });

  it("encodes a repository key that needs escaping", async () => {
    // The real generated operation, so the URL that reaches the wire is checked.
    const sdk = await vi.importActual<typeof import("@artifact-keeper/sdk")>(
      "@artifact-keeper/sdk",
    );
    const { client } = await vi.importActual<
      typeof import("@artifact-keeper/sdk/client")
    >("@artifact-keeper/sdk/client");
    const urls: string[] = [];
    client.setConfig({
      baseUrl: "http://localhost",
      fetch: async (input: RequestInfo | URL) => {
        urls.push(input instanceof Request ? input.url : String(input));
        return Response.json({ id: "p 1", name: "lodash" });
      },
    });
    mockGetPackage.mockImplementation(sdk.getPackage);
    const { packagesApi } = await import("../packages");

    await packagesApi.get("p 1", { repository_key: "npm virtual/eu" });

    expect(urls).toHaveLength(1);
    const url = new URL(urls[0]);
    expect(url.pathname).toBe("/api/v1/packages/p%201");
    expect([...url.searchParams]).toEqual([["repository_key", "npm virtual/eu"]]);
  });

  it("sends no query when no repository_key is given", async () => {
    mockGetPackage.mockResolvedValue({
      data: { id: "p1", name: "lodash" },
      error: undefined,
    });
    const { packagesApi } = await import("../packages");

    await packagesApi.get("p1", {});

    expect(mockGetPackage).toHaveBeenCalledWith({ path: { id: "p1" } });
  });
});
