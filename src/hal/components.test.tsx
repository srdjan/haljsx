/** @jsxRuntime classic */
/** @jsx hal */
import { assertEquals, assertThrows } from "@std/assert";
import {
  KindedProperty,
  PaginationLinks,
  ResourceMetadata,
  WorkflowCase,
  WorkflowDefinition,
  WorkflowExitInvariant,
  WorkflowExitInvariants,
  WorkflowInvariant,
  WorkflowInvariants,
  WorkflowSagaStep,
  WorkflowSagaSteps,
  WorkflowStage,
  WorkflowStages,
  WorkflowStep,
  WorkflowSubject,
  WorkflowSubjects,
} from "./components.ts";
import { hal, renderHal, renderHalStrict } from "./hal-jsx.ts";
import type { JsonValue } from "./types.ts";
void hal;

Deno.test("ResourceMetadata emits self, describes, profile, title and extra properties", () => {
  const result = renderHalStrict(
    <resource id="r">
      <ResourceMetadata
        self="/r"
        describes="/docs/r"
        profile="/profiles/r"
        title="Resource R"
        properties={{ version: 2, owner: "team-x" }}
      />
    </resource>,
  );

  assertEquals(result.id, "r");
  assertEquals(result.title, "Resource R");
  assertEquals(result.version, 2);
  assertEquals(result.owner, "team-x");
  assertEquals(result._links?.self, [{ href: "/r" }]);
  assertEquals(result._links?.describes, [{ href: "/docs/r" }]);
  assertEquals(result._links?.profile, [{ href: "/profiles/r" }]);
});

Deno.test("ResourceMetadata omits undefined links and title", () => {
  const result = renderHalStrict(
    <resource id="r">
      <ResourceMetadata self="/r" />
    </resource>,
  );

  assertEquals(result._links, { self: [{ href: "/r" }] });
  assertEquals(result.title, undefined);
});

Deno.test("PaginationLinks emits only the relations provided", () => {
  const result = renderHalStrict(
    <resource id="page">
      <PaginationLinks
        self="/items?page=2"
        prev="/items?page=1"
        next="/items?page=3"
      />
    </resource>,
  );

  assertEquals(result._links?.self, [{ href: "/items?page=2" }]);
  assertEquals(result._links?.prev, [{ href: "/items?page=1" }]);
  assertEquals(result._links?.next, [{ href: "/items?page=3" }]);
  assertEquals(result._links?.first, undefined);
  assertEquals(result._links?.last, undefined);
});

Deno.test("WorkflowDefinition + WorkflowStages + WorkflowStage compose into embedded states", () => {
  const result = renderHalStrict(
    <WorkflowDefinition id="onboarding" name="User onboarding">
      <WorkflowStages>
        <WorkflowStage name="invited" terminal={false} />
        <WorkflowStage name="active" terminal />
      </WorkflowStages>
    </WorkflowDefinition>,
  );

  assertEquals(result.id, "onboarding");
  assertEquals(result.name, "User onboarding");
  const stages = result._embedded?.["workflow:stages"] as readonly {
    readonly name: string;
    readonly terminal: boolean;
  }[];
  assertEquals(stages.length, 2);
  assertEquals(stages[0], { name: "invited", terminal: false });
  assertEquals(stages[1], { name: "active", terminal: true });
});

Deno.test("WorkflowStep renders a typed link with method + targetState", () => {
  const result = renderHalStrict(
    <resource id="order">
      <WorkflowStep
        rel="workflow:approve"
        href="/orders/ord_1/approve"
        method="POST"
        targetState="approved"
        title="Approve order"
      />
    </resource>,
  );

  const link = result._links?.["workflow:approve"];
  assertEquals(link, [
    {
      href: "/orders/ord_1/approve",
      method: "POST",
      targetState: "approved",
      title: "Approve order",
    },
  ]);
});

Deno.test("WorkflowCase renders subjects, invariants and saga steps", () => {
  const result = renderHalStrict(
    <WorkflowCase id="ord_123" status="running" name="Order approval">
      <WorkflowSubjects>
        <WorkflowSubject
          id="ord_123"
          resourceKind="order-approval"
          href="/orders/ord_123"
          state="submitted"
        />
      </WorkflowSubjects>
      <WorkflowInvariants>
        <WorkflowInvariant
          name="payment-matches-order"
          scope="cross-resource"
          satisfied
        />
      </WorkflowInvariants>
      <WorkflowSagaSteps>
        <WorkflowSagaStep name="authorize-payment" status="pending" />
      </WorkflowSagaSteps>
    </WorkflowCase>,
  );

  assertEquals(result.id, "ord_123");
  assertEquals(result.status, "running");
  assertEquals(result.name, "Order approval");
  assertEquals(result._embedded?.["workflow:subjects"], [
    {
      id: "ord_123",
      resourceKind: "order-approval",
      state: "submitted",
      _links: { self: [{ href: "/orders/ord_123" }] },
    },
  ]);
  assertEquals(result._embedded?.["workflow:invariants"], [
    {
      name: "payment-matches-order",
      scope: "cross-resource",
      satisfied: true,
    },
  ]);
  assertEquals(result._embedded?.["workflow:saga-steps"], [
    { name: "authorize-payment", status: "pending" },
  ]);
});

Deno.test("WorkflowExitInvariants coalesces multiple entries into one embedded array", () => {
  const result = renderHalStrict(
    <resource id="stage">
      <WorkflowExitInvariants>
        <WorkflowExitInvariant
          name="approval-recorded"
          description="Approval timestamp is present."
          satisfied
        />
        <WorkflowExitInvariant
          name="ledger-updated"
          description="Ledger has the approval event."
          satisfied={false}
        />
        <WorkflowExitInvariant name="notification-sent" />
      </WorkflowExitInvariants>
    </resource>,
  );

  const invariants = result._embedded
    ?.["workflow:exit-invariants"] as readonly {
      readonly name: string;
      readonly description?: string;
      readonly satisfied?: boolean;
    }[];

  assertEquals(invariants.length, 3);
  assertEquals(invariants[0], {
    name: "approval-recorded",
    description: "Approval timestamp is present.",
    satisfied: true,
  });
  assertEquals(invariants[1], {
    name: "ledger-updated",
    description: "Ledger has the approval event.",
    satisfied: false,
  });
  assertEquals(invariants[2], { name: "notification-sent" });
});

Deno.test("WorkflowStep registers the 'workflow' link extension so missing method/targetState throws at render", () => {
  assertThrows(
    () =>
      renderHalStrict(
        <resource id="r">
          <link rel="workflow:approve" href="/x" />
        </resource>,
      ),
    Error,
    "missing: method, targetState",
  );
});

Deno.test("WorkflowExitInvariants with no entries omits the embedded key", () => {
  const result = renderHal(
    <resource id="r">
      <WorkflowExitInvariants />
    </resource>,
  );

  assertEquals(result._embedded, undefined);
});

Deno.test("WorkflowStages with no entries omits the embedded key", () => {
  const result = renderHal(
    <resource id="r">
      <WorkflowStages />
    </resource>,
  );

  assertEquals(result._embedded, undefined);
});

Deno.test("KindedProperty throws a named error when the projection returns undefined", () => {
  type Status = { readonly tag: "pending" };
  const brokenProject = (_: Status): JsonValue =>
    undefined as unknown as JsonValue;

  assertThrows(
    () =>
      renderHal(
        <resource id="r">
          <KindedProperty
            name="status"
            value={{ tag: "pending" } as Status}
            project={brokenProject}
          />
        </resource>,
      ),
    Error,
    "KindedProperty 'status' projection returned undefined for tag 'pending'",
  );
});

Deno.test("KindedProperty projects a discriminated value into a single property", () => {
  type Status =
    | { readonly tag: "pending" }
    | { readonly tag: "shipped"; readonly trackingId: string };

  const project = (status: Status) =>
    status.tag === "pending"
      ? { pending: true }
      : { shipped: true, trackingId: status.trackingId };

  const result = renderHalStrict(
    <resource id="shipment">
      <KindedProperty
        name="status"
        value={{ tag: "shipped", trackingId: "trk_42" } as Status}
        project={project}
      />
    </resource>,
  );

  assertEquals(result.status, { shipped: true, trackingId: "trk_42" });
});
