import { beforeEach, describe, expect, it, vi } from "vitest";

const mockApiFetch = vi.fn();
vi.mock("@/lib/api/fetch", () => ({
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
}));

import { approvalsApi } from "../approvals";

const SHA = "ab".repeat(32);

// artifact-keeper#7452: an approval names the content the reviewer saw.
describe("approvalsApi.approve", () => {
  beforeEach(() => {
    mockApiFetch.mockReset().mockResolvedValue({});
  });

  it("sends the reviewed checksum", async () => {
    await approvalsApi.approve("r1", "ok", SHA);
    expect(mockApiFetch).toHaveBeenCalledWith("/api/v1/approval/r1/approve", {
      method: "POST",
      body: JSON.stringify({ notes: "ok", expected_checksum_sha256: SHA }),
    });
  });

  it.each([undefined, null])("leaves the field out when the checksum is %s", async (checksum) => {
    await approvalsApi.approve("r1", "ok", checksum);
    expect(mockApiFetch.mock.calls[0][1].body).toBe(JSON.stringify({ notes: "ok" }));
  });
});
