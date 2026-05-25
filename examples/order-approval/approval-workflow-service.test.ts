import { assertEquals } from "@std/assert";
import { createApprovalWorkflowService } from "./approval-workflow-service.ts";
import { createInMemoryInventoryStore } from "./adapters/in-memory-inventory-store.ts";
import { createInMemoryOrderStore } from "./adapters/in-memory-store.ts";
import { createInMemoryPaymentStore } from "./adapters/in-memory-payment-store.ts";
import { createInMemoryWorkflowCaseStore } from "./adapters/in-memory-workflow-case-store.ts";
import type {
  ApprovalWorkflowCase,
  InventoryReservation,
  OrderApproval,
  PaymentAuthorization,
} from "./domain.ts";
import { createApprovalWorkflowCase } from "./domain.ts";
import {
  exampleInventory,
  exampleOrder,
  examplePayment,
  exampleWorkflowCase,
} from "./fixtures.ts";
import type { Clock } from "./ports/clock.ts";

const fixedClock: Clock = { nowIso: () => "2026-05-25T14:00:00.000Z" };

Deno.test("approval workflow completes across order, payment and inventory", async () => {
  const { service, stores } = freshApprovalWorkflow();

  const result = await service.approveCase({
    id: exampleWorkflowCase.id,
    idempotencyKey: "key-1",
  });

  assertEquals(result.tag, "completed");
  if (result.tag !== "completed") return;
  assertEquals(result.snapshot.caseState.status, "completed");
  assertEquals(result.snapshot.order.state.tag, "approved");
  assertEquals(result.snapshot.payment.state.tag, "authorized");
  assertEquals(result.snapshot.inventory.state.tag, "reserved");
  assertEquals(
    result.snapshot.caseState.steps.map((step) => step.status),
    ["succeeded", "succeeded", "succeeded"],
  );

  assertEquals(
    (await stores.orders.get(exampleOrder.id))?.state.tag,
    "approved",
  );
  assertEquals(
    (await stores.payments.get(examplePayment.id))?.state.tag,
    "authorized",
  );
  assertEquals(
    (await stores.inventory.get(exampleInventory.id))?.state.tag,
    "reserved",
  );
});

Deno.test("approval workflow rejects failed invariants before side effects", async () => {
  const inventory: InventoryReservation = {
    ...exampleInventory,
    availableQuantity: 0,
  };
  const { service, stores } = freshApprovalWorkflow({ inventory });

  const result = await service.approveCase({ id: exampleWorkflowCase.id });

  assertEquals(result.tag, "invariant-failed");
  assertEquals(
    (await stores.orders.get(exampleOrder.id))?.state.tag,
    "submitted",
  );
  assertEquals(
    (await stores.payments.get(examplePayment.id))?.state.tag,
    "pending",
  );
  assertEquals(
    (await stores.inventory.get(exampleInventory.id))?.state.tag,
    "pending",
  );
});

Deno.test("approval workflow compensates payment and inventory when final save fails", async () => {
  const { service, stores } = freshApprovalWorkflow({
    orderSave: () => Promise.reject(new Error("order store down")),
  });

  const result = await service.approveCase({ id: exampleWorkflowCase.id });

  assertEquals(result.tag, "compensated");
  if (result.tag !== "compensated") return;
  assertEquals(result.snapshot.caseState.status, "compensated");
  assertEquals(result.snapshot.order.state.tag, "submitted");
  assertEquals(result.snapshot.payment.state.tag, "voided");
  assertEquals(result.snapshot.inventory.state.tag, "released");
  assertEquals(
    result.snapshot.caseState.steps.map((step) => step.status),
    ["compensated", "compensated", "failed"],
  );
  assertEquals(
    (await stores.payments.get(examplePayment.id))?.state.tag,
    "voided",
  );
  assertEquals(
    (await stores.inventory.get(exampleInventory.id))?.state.tag,
    "released",
  );
});

Deno.test("approval workflow returns idempotent replay for a repeated key", async () => {
  const { service } = freshApprovalWorkflow();

  const first = await service.approveCase({
    id: exampleWorkflowCase.id,
    idempotencyKey: "key-1",
  });
  const second = await service.approveCase({
    id: exampleWorkflowCase.id,
    idempotencyKey: "key-1",
  });

  assertEquals(first.tag, "completed");
  assertEquals(second.tag, "idempotent-replay");
  if (second.tag !== "idempotent-replay") return;
  assertEquals(second.snapshot.caseState.status, "completed");
});

function freshApprovalWorkflow(
  overrides: {
    readonly order?: OrderApproval;
    readonly payment?: PaymentAuthorization;
    readonly inventory?: InventoryReservation;
    readonly caseState?: ApprovalWorkflowCase;
    readonly orderSave?: (order: OrderApproval) => Promise<void>;
  } = {},
) {
  const orders = createInMemoryOrderStore([overrides.order ?? exampleOrder]);
  const payments = createInMemoryPaymentStore([
    overrides.payment ?? examplePayment,
  ]);
  const inventory = createInMemoryInventoryStore([
    overrides.inventory ?? exampleInventory,
  ]);
  const workflowCases = createInMemoryWorkflowCaseStore([
    overrides.caseState ??
      createApprovalWorkflowCase(exampleWorkflowCase.id, {
        orderId: exampleOrder.id,
        paymentId: examplePayment.id,
        inventoryId: exampleInventory.id,
      }),
  ]);
  const orderStore = overrides.orderSave === undefined ? orders : {
    get: orders.get,
    save: overrides.orderSave,
  };

  return {
    service: createApprovalWorkflowService({
      clock: fixedClock,
      orders: orderStore,
      payments,
      inventory,
      workflowCases,
    }),
    stores: { orders, payments, inventory, workflowCases },
  };
}
