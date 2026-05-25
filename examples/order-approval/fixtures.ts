import type { OrderApproval } from "./domain.ts";

export const exampleOrder: OrderApproval = {
  id: "ord_123",
  total: 48.5,
  currency: "USD",
  state: { tag: "submitted", submittedAt: "2026-05-25T13:00:00Z" },
};
