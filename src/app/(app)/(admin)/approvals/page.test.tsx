// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiError } from "@/lib/api/fetch";

const { api, getArtifact, toastError } = vi.hoisted(() => ({
  getArtifact: vi.fn(),
  toastError: vi.fn(),
  api: { listPending: vi.fn(), listHistory: vi.fn(), approve: vi.fn(), reject: vi.fn() },
}));
vi.mock("@/lib/api/approvals", () => ({ approvalsApi: api }));
vi.mock("@/lib/api/artifacts", () => ({ artifactsApi: { getById: getArtifact } }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ user: { is_admin: true } }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: toastError } }));

import ApprovalsPage from "./page";

const SHA = "ab".repeat(32);

type Params = { page?: number; per_page?: number; status?: string };

/** Requests a1..aN, served in pages like the backend does. */
function served(count: number, { page = 1, per_page = 20 }: Params) {
  const ids = Array.from({ length: count }, (_, i) => `a${i + 1}`);
  return {
    items: ids.slice((page - 1) * per_page, page * per_page).map((id) => ({
      id,
      artifact_id: `artifact-${id}`,
      source_repository: "stg",
      target_repository: "rel",
      status: "pending",
      requested_by: "u1",
      requested_at: "2026-01-01T00:00:00Z",
    })),
    pagination: { page, per_page, total: count, total_pages: Math.ceil(count / per_page) },
  };
}

let pendingCount = 0;

function pending(extra: Record<string, unknown>) {
  api.listPending.mockResolvedValue({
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

beforeEach(() => {
  vi.clearAllMocks();
  pendingCount = 0;
  getArtifact.mockRejectedValue(new Error("gone"));
  api.listPending.mockImplementation(async (params: Params) => served(pendingCount, params));
  api.listHistory.mockImplementation(async (params: Params) => served(0, params));
  api.reject.mockImplementation(async () => {
    pendingCount -= 1;
  });
});
afterEach(cleanup);

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ApprovalsPage />
    </QueryClientProvider>,
  );
}

async function openDialog(action: "Approve" | "Reject") {
  renderPage();
  fireEvent.click(await screen.findByRole("button", { name: action }));
  return within(await screen.findByRole("dialog"));
}

// artifact-keeper#7452: a promotion approval is bound to the reviewed content.
describe("ApprovalsPage content binding", () => {
  it("shows the checksum and sends it with the approval", async () => {
    pending({ artifact_checksum_sha256: SHA });
    api.approve.mockResolvedValue({});
    const dialog = await openDialog("Approve");
    expect(dialog.getByText(SHA)).toBeInTheDocument();
    fireEvent.click(dialog.getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(api.approve).toHaveBeenCalledWith("r1", undefined, SHA));
  });

  it("still approves on a backend that does not report a checksum", async () => {
    pending({});
    api.approve.mockResolvedValue({});
    const dialog = await openDialog("Approve");
    fireEvent.click(dialog.getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(api.approve).toHaveBeenCalledWith("r1", undefined, undefined));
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
    api.approve.mockRejectedValue(new ApiError(409, "content changed"));
    const dialog = await openDialog("Approve");
    fireEvent.click(dialog.getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(toastError).toHaveBeenCalled();
    await waitFor(() => expect(api.listPending).toHaveBeenCalledTimes(2));
  });
});

describe("ApprovalsPage", () => {
  it("goes back to the last page that has requests (#1418)", async () => {
    pendingCount = 21;
    renderPage();
    await screen.findByText("artifact-a1");
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    await screen.findByText("artifact-a21");
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    const confirm = (await screen.findAllByRole("button", { name: "Reject" })).at(-1)!;
    fireEvent.click(confirm);

    await waitFor(() => expect(api.reject).toHaveBeenCalled());
    expect(await screen.findByText("artifact-a1")).toBeInTheDocument();
    expect(screen.queryByText("No pending approvals")).not.toBeInTheDocument();
  });

  it("counts all approved and rejected requests before History is opened (#1507)", async () => {
    api.listHistory.mockImplementation(async (params: Params) =>
      served(params.status === "approved" ? 31 : 24, params),
    );
    renderPage();
    expect(await screen.findByText("31")).toBeInTheDocument();
    expect(await screen.findByText("24")).toBeInTheDocument();
  });

  it("names the artifact and the people in the table and the dialog (#1419)", async () => {
    getArtifact.mockResolvedValue({ name: "billing-api", version: "2.4.1", path: "billing-api/2.4.1/app.tgz" });
    api.listPending.mockImplementation(async (params: Params) => {
      const answer = served(1, params);
      return { ...answer, items: answer.items.map((r) => ({ ...r, requested_by_username: "casey" })) };
    });
    renderPage();
    expect(await screen.findByText("billing-api 2.4.1")).toBeInTheDocument();
    expect(screen.getByText("casey")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    await screen.findByRole("dialog");
    expect(screen.getAllByText("billing-api 2.4.1")).toHaveLength(2);
    expect(screen.getAllByText("casey")).toHaveLength(2);
    expect(screen.queryByText("artifact-a1")).not.toBeInTheDocument();
  });
});
