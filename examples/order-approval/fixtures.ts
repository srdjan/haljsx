import type {
  InventoryReservation,
  OrderApproval,
  PaymentAuthorization,
} from "./domain.ts";
import { createApprovalWorkflowCase } from "./domain.ts";

export const exampleOrder: OrderApproval = {
  id: "ord_123",
  total: 48.5,
  currency: "USD",
  state: { tag: "submitted", submittedAt: "2026-05-25T13:00:00Z" },
};

export const examplePayment: PaymentAuthorization = {
  id: "pay_ord_123",
  orderId: exampleOrder.id,
  amount: exampleOrder.total,
  currency: exampleOrder.currency,
  state: { tag: "pending" },
};

export const exampleInventory: InventoryReservation = {
  id: "inv_ord_123",
  orderId: exampleOrder.id,
  sku: "sku-approval-kit",
  quantity: 1,
  availableQuantity: 3,
  state: { tag: "pending" },
};

export const exampleWorkflowCase = createApprovalWorkflowCase(exampleOrder.id, {
  orderId: exampleOrder.id,
  paymentId: examplePayment.id,
  inventoryId: exampleInventory.id,
});
