import { exampleOrder } from "../src/order-workflow.tsx";
import { createHandler, createInMemoryOrderStore, type Clock } from "./server.ts";

Deno.test("serves and advances the order workflow", async () => {
  const clock: Clock = { nowIso: () => "2026-05-25T14:00:00.000Z" };
  const handler = createHandler({
    clock,
    store: createInMemoryOrderStore([exampleOrder]),
  });

  const initial = await handler(new Request("http://localhost/orders/ord_123"));
  assertEquals(initial.status, 200);
  assertEquals(initial.headers.get("content-type"), "application/hal+json; charset=utf-8");

  const initialBody = await initial.json();
  assertEquals(initialBody.state, "submitted");
  assert(initialBody._links["workflow:approve"] !== undefined);

  const approved = await handler(new Request("http://localhost/orders/ord_123/approve", { method: "POST" }));
  assertEquals(approved.status, 200);

  const approvedBody = await approved.json();
  assertEquals(approvedBody.state, "approved");
  assertEquals(approvedBody.stateData.approvedAt, "2026-05-25T14:00:00.000Z");
  assertEquals(approvedBody._links["workflow:approve"], undefined);

  const invalid = await handler(new Request("http://localhost/orders/ord_123/reject", { method: "POST" }));
  assertEquals(invalid.status, 409);
});

function assert(condition: boolean, message = "Assertion failed"): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function assertEquals<T>(actual: T, expected: T): void {
  if (!Object.is(actual, expected)) {
    throw new Error(`Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}.`);
  }
}
