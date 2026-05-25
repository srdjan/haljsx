import { assertEquals } from "@std/assert";
import { createInMemoryOrderStore } from "./adapters/in-memory-store.ts";
import { exampleOrder } from "./fixtures.ts";
import type { Clock } from "./ports/clock.ts";
import { createOrderWorkflowService } from "./service.ts";

const fixedClock: Clock = { nowIso: () => "2026-05-25T14:00:00.000Z" };

Deno.test("service transitions and persists an order without HTTP", async () => {
  const service = createOrderWorkflowService({
    clock: fixedClock,
    store: createInMemoryOrderStore([exampleOrder]),
  });

  const result = await service.transitionOrder({
    id: exampleOrder.id,
    name: "approve",
  });

  assertEquals(result.tag, "transitioned");
  if (result.tag !== "transitioned") return;
  assertEquals(result.order.state.tag, "approved");
  if (result.order.state.tag !== "approved") return;
  assertEquals(result.order.state.approvedAt, "2026-05-25T14:00:00.000Z");

  const saved = await service.getOrder(exampleOrder.id);
  assertEquals(saved.tag, "found");
  if (saved.tag === "found") {
    assertEquals(saved.order.state.tag, "approved");
  }
});

Deno.test("service reports not found and persistence failures explicitly", async () => {
  const missing = createOrderWorkflowService({
    clock: fixedClock,
    store: createInMemoryOrderStore([]),
  });
  assertEquals(
    await missing.transitionOrder({ id: "missing", name: "approve" }),
    { tag: "order-not-found", id: "missing" },
  );

  const failing = createOrderWorkflowService({
    clock: fixedClock,
    store: {
      get: () => Promise.resolve(exampleOrder),
      save: () => Promise.reject(new Error("disk full")),
    },
  });
  const result = await failing.transitionOrder({
    id: exampleOrder.id,
    name: "approve",
  });
  assertEquals(result, {
    tag: "persistence-failure",
    id: exampleOrder.id,
    detail: "disk full",
  });
});
