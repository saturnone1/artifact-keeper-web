// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiError } from "@/lib/api/fetch";

const mocks = vi.hoisted(() => ({
  listPending: vi.fn(),
  listHistory: vi.fn(),
  approve: vi.fn(),
  reject: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}));

vi.mock("@/lib/api/approvals", () => ({ approvalsApi: mocks }));
vi.mock("@/providers/auth-provider", () => ({
  useAuth: () => ({ user: { is_admin: true } }),
}));
vi.mock("sonner", () => ({
  toast: { error: mocks.toastError, success: mocks.toastSuccess },
}));

import ApprovalsPage from "./page";

const SHA = "ab".repeat(32);

function pending(extra: Record<string, unknown>) {
  mocks.listPending.mockResolvedValue({
    items: [
      {
        id: "r1",
        artifact_id: "a1",
        source_repository: "staging",
        target_repository: "release",
        status: "pending",
        requested_by: "u1",
        requested_at: "2026-12-01T00:00:00Z",
        ...extra,
      },
    ],
    pagination: { page: 1, per_page: 20, total: 1, total_pages: 1 },
  });
}

async function openDialog(action: "Approve" | "Reject") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ApprovalsPage />
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: action }));
  return within(await screen.findByRole("dialog"));
}

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

// artifact-keeper#7452: a promotion approval is bound to the reviewed content.
describe("ApprovalsPage content binding", () => {
  it("shows the checksum and sends it with the approval", async () => {
    pending({ artifact_checksum_sha256: SHA });
    mocks.approve.mockResolvedValue({});
    const dialog = await openDialog("Approve");
    expect(dialog.getByText(SHA)).toBeInTheDocument();
    fireEvent.click(dialog.getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(mocks.approve).toHaveBeenCalledWith("r1", undefined, SHA));
  });

  it("still approves on a backend that does not report a checksum", async () => {
    pending({});
    mocks.approve.mockResolvedValue({});
    const dialog = await openDialog("Approve");
    fireEvent.click(dialog.getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(mocks.approve).toHaveBeenCalledWith("r1", undefined, undefined));
  });

  it("blocks approving, but not rejecting, a request filed before the binding", async () => {
    pending({ artifact_checksum_sha256: null });
    const approve = await openDialog("Approve");
    expect(approve.getByText("This request can no longer be approved")).toBeInTheDocument();
    expect(approve.getByRole("button", { name: "Approve" })).toBeDisabled();
    cleanup();

    const reject = await openDialog("Reject");
    expect(reject.getByRole("button", { name: "Reject" })).toBeEnabled();
  });

  it("reloads the queue and closes the dialog on a 409", async () => {
    pending({ artifact_checksum_sha256: SHA });
    mocks.approve.mockRejectedValue(new ApiError(409, "content changed"));
    const dialog = await openDialog("Approve");
    fireEvent.click(dialog.getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(mocks.toastError).toHaveBeenCalled();
    await waitFor(() => expect(mocks.listPending).toHaveBeenCalledTimes(2));
  });
});
