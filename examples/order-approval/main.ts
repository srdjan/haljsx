import { createKeyedLock } from "../../src/workflow/mod.ts";
import { createApprovalWorkflowService } from "./approval-workflow-service.ts";
import { createHandler } from "./server.tsx";
import { createInMemoryInventoryStore } from "./adapters/in-memory-inventory-store.ts";
import { createInMemoryOrderStore } from "./adapters/in-memory-store.ts";
import { createInMemoryPaymentStore } from "./adapters/in-memory-payment-store.ts";
import { createInMemoryWorkflowCaseStore } from "./adapters/in-memory-workflow-case-store.ts";
import { systemClock } from "./adapters/system-clock.ts";
import {
  exampleInventory,
  exampleOrder,
  examplePayment,
  exampleWorkflowCase,
} from "./fixtures.ts";
import { createOrderWorkflowService } from "./service.ts";

if (import.meta.main) {
  const port = parsePort(Deno.env.get("PORT"));
  const orderStore = createInMemoryOrderStore([exampleOrder]);
  const paymentStore = createInMemoryPaymentStore([examplePayment]);
  const inventoryStore = createInMemoryInventoryStore([exampleInventory]);
  const workflowCaseStore = createInMemoryWorkflowCaseStore([
    exampleWorkflowCase,
  ]);
  const orderLock = createKeyedLock();
  const service = createOrderWorkflowService({
    clock: systemClock,
    store: orderStore,
    orderLock,
  });
  const approvalService = createApprovalWorkflowService({
    clock: systemClock,
    orders: orderStore,
    payments: paymentStore,
    inventory: inventoryStore,
    workflowCases: workflowCaseStore,
    orderLock,
  });

  Deno.serve(
    { port },
    createHandler({ service, approvalService }),
  );
}

export function parsePort(raw: string | undefined): number {
  if (raw === undefined || raw.trim().length === 0) {
    return 8000;
  }
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 65535) {
    throw new Error(
      `Invalid PORT '${raw}': must be an integer between 0 and 65535.`,
    );
  }
  return parsed;
}
