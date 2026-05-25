import { assert, assertEquals, assertThrows } from "@std/assert";
import { createApprovalWorkflowService } from "./approval-workflow-service.ts";
import type { OrderApproval } from "./domain.ts";
import {
  exampleInventory,
  exampleOrder,
  examplePayment,
  exampleWorkflowCase,
} from "./fixtures.ts";
import type { Clock } from "./ports/clock.ts";
import { createInMemoryInventoryStore } from "./adapters/in-memory-inventory-store.ts";
import { createInMemoryOrderStore } from "./adapters/in-memory-store.ts";
import { createInMemoryPaymentStore } from "./adapters/in-memory-payment-store.ts";
import { createInMemoryWorkflowCaseStore } from "./adapters/in-memory-workflow-case-store.ts";
import { parsePort } from "./main.ts";
import { createHandler } from "./server.tsx";
import { createOrderWorkflowService } from "./service.ts";

const fixedClock: Clock = { nowIso: () => "2026-05-25T14:00:00.000Z" };

function freshHandler(seed: readonly OrderApproval[] = [exampleOrder]) {
  return createHandler({
    service: createOrderWorkflowService({
      clock: fixedClock,
      store: createInMemoryOrderStore(seed),
    }),
  });
}

function freshWorkflowHandler() {
  const orders = createInMemoryOrderStore([exampleOrder]);
  const payments = createInMemoryPaymentStore([examplePayment]);
  const inventory = createInMemoryInventoryStore([exampleInventory]);
  const workflowCases = createInMemoryWorkflowCaseStore([exampleWorkflowCase]);
  return createHandler({
    service: createOrderWorkflowService({
      clock: fixedClock,
      store: orders,
    }),
    approvalService: createApprovalWorkflowService({
      clock: fixedClock,
      orders,
      payments,
      inventory,
      workflowCases,
    }),
  });
}

Deno.test("approves a submitted order", async () => {
  const handler = freshHandler();

  const initial = await handler(new Request("http://localhost/orders/ord_123"));
  assertEquals(initial.status, 200);
  assertEquals(
    initial.headers.get("content-type"),
    "application/hal+json; charset=utf-8",
  );

  const initialBody = await initial.json();
  assertEquals(initialBody.state, "submitted");
  assert(initialBody._links["workflow:approve"] !== undefined);

  const approved = await handler(
    new Request("http://localhost/orders/ord_123/approve", { method: "POST" }),
  );
  assertEquals(approved.status, 200);

  const approvedBody = await approved.json();
  assertEquals(approvedBody.state, "approved");
  assertEquals(approvedBody.stateData.approvedAt, "2026-05-25T14:00:00.000Z");
  assertEquals(approvedBody._links["workflow:approve"], undefined);
});

Deno.test("rejects double-transition with 409", async () => {
  const handler = freshHandler([
    {
      ...exampleOrder,
      state: { tag: "approved", approvedAt: "2026-05-25T13:00:00Z" },
    },
  ]);

  const response = await handler(
    new Request("http://localhost/orders/ord_123/reject", { method: "POST" }),
  );
  assertEquals(response.status, 409);
  const body = await response.json();
  assertEquals(body.title, "Invalid workflow transition");
  assertEquals(body.currentState, "approved");
});

Deno.test("submits a draft order", async () => {
  const draft: OrderApproval = {
    id: "ord_d",
    total: 1,
    currency: "USD",
    state: { tag: "draft" },
  };
  const handler = freshHandler([draft]);

  const response = await handler(
    new Request("http://localhost/orders/ord_d/submit", { method: "POST" }),
  );
  assertEquals(response.status, 200);
  const body = await response.json();
  assertEquals(body.state, "submitted");
  assertEquals(body.stateData.submittedAt, "2026-05-25T14:00:00.000Z");
});

Deno.test("rejects with reason via JSON body", async () => {
  const handler = freshHandler();
  const response = await handler(
    new Request("http://localhost/orders/ord_123/reject", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ reason: "missing approval" }),
    }),
  );
  assertEquals(response.status, 200);
  const body = await response.json();
  assertEquals(body.state, "rejected");
  assertEquals(body.stateData.reason, "missing approval");
});

Deno.test("reject without body uses default reason", async () => {
  const handler = freshHandler();
  const response = await handler(
    new Request("http://localhost/orders/ord_123/reject", { method: "POST" }),
  );
  assertEquals(response.status, 200);
  const body = await response.json();
  assertEquals(body.stateData.reason, "No reason provided");
});

Deno.test("415 on non-json content-type for reject", async () => {
  const handler = freshHandler();
  const response = await handler(
    new Request("http://localhost/orders/ord_123/reject", {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: "not json",
    }),
  );
  assertEquals(response.status, 415);
});

Deno.test("400 on non-object JSON body", async () => {
  const handler = freshHandler();
  const response = await handler(
    new Request("http://localhost/orders/ord_123/reject", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "[1,2,3]",
    }),
  );
  assertEquals(response.status, 400);
});

Deno.test("400 on malformed JSON", async () => {
  const handler = freshHandler();
  const response = await handler(
    new Request("http://localhost/orders/ord_123/reject", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{not json",
    }),
  );
  assertEquals(response.status, 400);
});

Deno.test("404 on unknown order", async () => {
  const handler = freshHandler();
  const response = await handler(
    new Request("http://localhost/orders/ord_missing"),
  );
  assertEquals(response.status, 404);
});

Deno.test("404 on unknown route", async () => {
  const handler = freshHandler();
  const response = await handler(new Request("http://localhost/nope"));
  assertEquals(response.status, 404);
});

Deno.test("api root renders via JSX engine", async () => {
  const handler = freshHandler();
  const response = await handler(new Request("http://localhost/"));
  assertEquals(response.status, 200);
  const body = await response.json();
  assertEquals(body.service, "hal-json-jsx-prototype");
  assert(body._links.self !== undefined);
  assert(body._links["describes"] !== undefined);
  assert(body._links["workflow:case"] !== undefined);
});

Deno.test("workflow case route exposes cross-resource state", async () => {
  const handler = freshWorkflowHandler();
  const response = await handler(
    new Request("http://localhost/workflows/order-approval/cases/ord_123"),
  );

  assertEquals(response.status, 200);
  const body = await response.json();
  assertEquals(body.id, "ord_123");
  assertEquals(body.status, "running");
  assertEquals(body._links["workflow:approve"].targetState, "completed");
  assertEquals(body._embedded["workflow:subjects"].length, 3);
  assertEquals(body._embedded["workflow:saga-steps"].length, 3);
});

Deno.test("workflow approval route completes the cross-resource saga", async () => {
  const handler = freshWorkflowHandler();
  const response = await handler(
    new Request(
      "http://localhost/workflows/order-approval/cases/ord_123/approve",
      {
        method: "POST",
        headers: { "idempotency-key": "server-key-1" },
      },
    ),
  );

  assertEquals(response.status, 200);
  const body = await response.json();
  assertEquals(body.status, "completed");
  assertEquals(body._links["workflow:approve"], undefined);
  assertEquals(
    body._embedded["workflow:saga-steps"].map((
      step: { readonly status: string },
    ) => step.status),
    ["succeeded", "succeeded", "succeeded"],
  );
});

Deno.test("approval POST with non-JSON content-type returns 415", async () => {
  const handler = freshWorkflowHandler();
  const response = await handler(
    new Request(
      "http://localhost/workflows/order-approval/cases/ord_123/approve",
      {
        method: "POST",
        headers: { "content-type": "text/plain" },
        body: "irrelevant",
      },
    ),
  );
  assertEquals(response.status, 415);
});

Deno.test("approval POST treats an empty idempotency-key header as missing", async () => {
  const handler = freshWorkflowHandler();
  const first = await handler(
    new Request(
      "http://localhost/workflows/order-approval/cases/ord_123/approve",
      { method: "POST", headers: { "idempotency-key": "   " } },
    ),
  );
  assertEquals(first.status, 200);
  const body = await first.json();
  assertEquals(body.status, "completed");
  assertEquals(
    body.processedCommandKeys === undefined ||
      (Array.isArray(body.processedCommandKeys) &&
        body.processedCommandKeys.length === 0),
    true,
  );
});

Deno.test("415 even when Content-Length is 0 but Content-Type is not JSON", async () => {
  const handler = freshHandler();
  const response = await handler(
    new Request("http://localhost/orders/ord_123/reject", {
      method: "POST",
      headers: { "content-type": "text/plain", "content-length": "0" },
    }),
  );
  assertEquals(response.status, 415);
});

Deno.test("empty-string reject reason falls back to default", async () => {
  const handler = freshHandler();
  const response = await handler(
    new Request("http://localhost/orders/ord_123/reject", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ reason: "" }),
    }),
  );
  assertEquals(response.status, 200);
  const body = await response.json();
  assertEquals(body.stateData.reason, "No reason provided");
});

Deno.test("whitespace-only reject reason falls back to default", async () => {
  const handler = freshHandler();
  const response = await handler(
    new Request("http://localhost/orders/ord_123/reject", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ reason: "   \n\t" }),
    }),
  );
  assertEquals(response.status, 200);
  const body = await response.json();
  assertEquals(body.stateData.reason, "No reason provided");
});

Deno.test("503 + problem+json when store.save rejects", async () => {
  const handler = createHandler({
    service: createOrderWorkflowService({
      clock: fixedClock,
      store: {
        get: () => Promise.resolve(exampleOrder),
        save: () => Promise.reject(new Error("disk full")),
      },
    }),
  });
  const response = await handler(
    new Request("http://localhost/orders/ord_123/approve", { method: "POST" }),
  );
  assertEquals(response.status, 503);
  assertEquals(
    response.headers.get("content-type"),
    "application/problem+json; charset=utf-8",
  );
  const body = await response.json();
  assertEquals(body.title, "Persistence failure");
  assertEquals(body.detail.includes("disk full"), true);
});

Deno.test("parsePort handles defaults and rejects invalid values", () => {
  assertEquals(parsePort(undefined), 8000);
  assertEquals(parsePort(""), 8000);
  assertEquals(parsePort("9000"), 9000);
  assertThrows(() => parsePort("-1"), Error, "Invalid PORT");
});

Deno.test("405 on GET to a transition route", async () => {
  const handler = freshHandler();
  const response = await handler(
    new Request("http://localhost/orders/ord_123/approve"),
  );
  assertEquals(response.status, 405);
});

Deno.test("405 on POST to a bare order route", async () => {
  const handler = freshHandler();
  const response = await handler(
    new Request("http://localhost/orders/ord_123", { method: "POST" }),
  );
  assertEquals(response.status, 405);
});

Deno.test("404 on unknown transition name", async () => {
  const handler = freshHandler();
  const response = await handler(
    new Request("http://localhost/orders/ord_123/banana", { method: "POST" }),
  );
  assertEquals(response.status, 404);
  const body = await response.json();
  assertEquals(body.title, "Unknown transition");
});

Deno.test("concurrent transitions serialize per order id", async () => {
  const handler = freshHandler();
  const [approveRes, rejectRes] = await Promise.all([
    handler(
      new Request("http://localhost/orders/ord_123/approve", {
        method: "POST",
      }),
    ),
    handler(
      new Request("http://localhost/orders/ord_123/reject", { method: "POST" }),
    ),
  ]);
  const statuses = [approveRes.status, rejectRes.status].sort();
  assertEquals(statuses, [200, 409]);
});

Deno.test("order ids with slash and space are routed correctly via URL encoding", async () => {
  const tricky: OrderApproval = {
    id: "ord/with space",
    total: 1,
    currency: "USD",
    state: { tag: "draft" },
  };
  const handler = freshHandler([tricky]);
  const encoded = encodeURIComponent(tricky.id);
  const get = await handler(new Request(`http://localhost/orders/${encoded}`));
  assertEquals(get.status, 200);
  const body = await get.json();
  assertEquals(body.id, tricky.id);
  const submit = await handler(
    new Request(`http://localhost/orders/${encoded}/submit`, {
      method: "POST",
    }),
  );
  assertEquals(submit.status, 200);
  const submitted = await submit.json();
  assertEquals(submitted.state, "submitted");
});
