import { assertEquals } from "@std/assert";
import type { OrderApproval, StateTag, TransitionName } from "./domain.ts";
import { applyTransition } from "./machine.ts";
import { orderStateGraph } from "./state-graph.ts";
import { transitionsFor } from "./workflow-read-model.ts";

const at = "2026-05-25T14:00:00.000Z";

const draft: OrderApproval = {
  id: "ord_d",
  total: 10,
  currency: "USD",
  state: { tag: "draft" },
};

const submitted: OrderApproval = {
  id: "ord_s",
  total: 10,
  currency: "USD",
  state: { tag: "submitted", submittedAt: "2026-05-25T13:00:00Z" },
};

const approved: OrderApproval = {
  ...submitted,
  state: { tag: "approved", approvedAt: at },
};

const rejected: OrderApproval = {
  ...submitted,
  state: { tag: "rejected", rejectedAt: at, reason: "x" },
};

Deno.test("transitionsFor matches the state graph", () => {
  assertEquals(transitionsFor(draft).map((t) => t.rel), ["workflow:submit"]);
  assertEquals(transitionsFor(submitted).map((t) => t.rel), [
    "workflow:approve",
    "workflow:reject",
  ]);
  assertEquals(transitionsFor(approved), []);
  assertEquals(transitionsFor(rejected), []);
});

Deno.test("submit advances draft to submitted", () => {
  const result = applyTransition(draft, { name: "submit", at });
  assertEquals(result.tag, "transitioned");
  if (result.tag === "transitioned" && result.order.state.tag === "submitted") {
    assertEquals(result.order.state.submittedAt, at);
  }
});

Deno.test("approve advances submitted to approved", () => {
  const result = applyTransition(submitted, { name: "approve", at });
  assertEquals(result.tag, "transitioned");
  if (result.tag === "transitioned" && result.order.state.tag === "approved") {
    assertEquals(result.order.state.approvedAt, at);
  }
});

Deno.test("reject carries the provided reason", () => {
  const result = applyTransition(submitted, {
    name: "reject",
    at,
    reason: "missing detail",
  });
  assertEquals(result.tag, "transitioned");
  if (result.tag === "transitioned" && result.order.state.tag === "rejected") {
    assertEquals(result.order.state.rejectedAt, at);
    assertEquals(result.order.state.reason, "missing detail");
  }
});

Deno.test("reject without reason falls back to default", () => {
  const result = applyTransition(submitted, { name: "reject", at });
  assertEquals(result.tag, "transitioned");
  if (result.tag !== "transitioned") return;
  assertEquals(result.order.state.tag, "rejected");
  if (result.order.state.tag !== "rejected") return;
  assertEquals(result.order.state.reason, "No reason provided");
});

Deno.test("reject with empty-string reason falls back to default", () => {
  const result = applyTransition(submitted, { name: "reject", at, reason: "" });
  assertEquals(result.tag, "transitioned");
  if (result.tag !== "transitioned") return;
  assertEquals(result.order.state.tag, "rejected");
  if (result.order.state.tag !== "rejected") return;
  assertEquals(result.order.state.reason, "No reason provided");
});

Deno.test("reject with whitespace-only reason falls back to default", () => {
  const result = applyTransition(submitted, {
    name: "reject",
    at,
    reason: "   \n\t",
  });
  if (result.tag === "transitioned" && result.order.state.tag === "rejected") {
    assertEquals(result.order.state.reason, "No reason provided");
  }
});

Deno.test("transitionsFor encodes order id in href", () => {
  const awkward: OrderApproval = {
    ...submitted,
    id: "ord/123 space",
  };
  const links = transitionsFor(awkward);
  for (const link of links) {
    assertEquals(link.href.includes(awkward.id), false);
    assertEquals(link.href.includes("ord%2F123%20space"), true);
  }
});

Deno.test("invalid transitions return invalid-transition", () => {
  assertEquals(
    applyTransition(draft, { name: "approve", at }).tag,
    "invalid-transition",
  );
  assertEquals(
    applyTransition(draft, { name: "reject", at }).tag,
    "invalid-transition",
  );
  assertEquals(
    applyTransition(submitted, { name: "submit", at }).tag,
    "invalid-transition",
  );
  assertEquals(
    applyTransition(approved, { name: "approve", at }).tag,
    "invalid-transition",
  );
  assertEquals(
    applyTransition(approved, { name: "reject", at }).tag,
    "invalid-transition",
  );
  assertEquals(
    applyTransition(rejected, { name: "submit", at }).tag,
    "invalid-transition",
  );
});

Deno.test("state graph transitions have matching transition behavior", () => {
  const examples: Record<StateTag, OrderApproval> = {
    draft,
    submitted,
    approved,
    rejected,
  };

  for (
    const [tag, entry] of Object.entries(orderStateGraph) as readonly [
      StateTag,
      (typeof orderStateGraph)[StateTag],
    ][]
  ) {
    for (const name of Object.keys(entry.transitions)) {
      assertEquals(
        applyTransition(examples[tag], { name: name as TransitionName, at })
          .tag,
        "transitioned",
      );
    }
  }
});
