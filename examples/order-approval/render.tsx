/** @jsxRuntime classic */
/** @jsx hal */
import {
  Fragment,
  hal,
  href,
  KindedProperty,
  renderHal,
  ResourceMetadata,
  WorkflowDefinition,
  WorkflowStage,
  WorkflowStages,
  WorkflowStep,
} from "../../src/hal/mod.ts";
import type { HalResource, JsonValue } from "../../src/hal/mod.ts";
import { assertNever } from "../../src/hal/mod.ts";
import type {
  CatalogTransition,
  OrderApproval,
  OrderState,
  Transition,
} from "./domain.ts";
import {
  transitionsFor,
  workflowStateCatalog,
  type WorkflowStateEntry,
} from "./workflow-read-model.ts";

void hal;

export function createOrderWorkflowResource(order: OrderApproval): HalResource {
  return renderHal(<OrderResource order={order} />);
}

export function createWorkflowDefinitionResource(): HalResource {
  return renderHal(<WorkflowDefinitionResource />);
}

function OrderResource(
  { order }: {
    readonly order: OrderApproval;
    readonly children?: never;
  },
): JSX.Element {
  const encodedId = encodeURIComponent(order.id);
  return (
    <resource
      $kind="order-approval"
      id={order.id}
      workflow="order-approval"
      state={order.state.tag}
      total={order.total}
      currency={order.currency}
    >
      <ResourceMetadata
        self={href.of(`/orders/${encodedId}`)}
        describes={href.of("/workflows/order-approval")}
      />
      {transitionsFor(order).map((transition) => (
        <TransitionStep transition={transition} />
      ))}
      <StateDataProperty state={order.state} />
      <WorkflowStages rel="workflow:states">
        <StateCatalog />
      </WorkflowStages>
    </resource>
  );
}

function WorkflowDefinitionResource(
  _: { readonly children?: never } = {},
): JSX.Element {
  return (
    <WorkflowDefinition id="order-approval" name="Order approval">
      <ResourceMetadata self={href.of("/workflows/order-approval")} />
      <WorkflowStages rel="workflow:states">
        <StateCatalog />
      </WorkflowStages>
    </WorkflowDefinition>
  );
}

function StateCatalog(): JSX.Element {
  return hal(
    Fragment,
    null,
    ...workflowStateCatalog().map((entry) => (
      <CatalogStateEntry
        entry={entry}
      />
    )),
  );
}

function CatalogStateEntry(
  { entry }: { readonly entry: WorkflowStateEntry },
): JSX.Element {
  return (
    <WorkflowStage name={entry.tag} terminal={entry.terminal}>
      {entry.transitions.map((transition) => (
        <CatalogTransitionStep transition={transition} />
      ))}
    </WorkflowStage>
  );
}

function TransitionStep(
  { transition }: { readonly transition: Transition },
): JSX.Element {
  return (
    <WorkflowStep
      rel={transition.rel}
      href={transition.href}
      method={transition.method}
      title={transition.title}
      targetState={transition.targetState}
    />
  );
}

function CatalogTransitionStep(
  { transition }: { readonly transition: CatalogTransition },
): JSX.Element {
  return (
    <WorkflowStep
      rel={transition.rel}
      href={transition.href}
      templated
      method={transition.method}
      targetState={transition.targetState}
    />
  );
}

function StateDataProperty(
  { state }: { readonly state: OrderState },
): JSX.Element {
  return (
    <KindedProperty
      name="stateData"
      value={state}
      project={stateDataProjection}
    />
  );
}

function stateDataProjection(state: OrderState): JsonValue {
  switch (state.tag) {
    case "draft":
      return {};
    case "submitted":
      return { submittedAt: state.submittedAt };
    case "approved":
      return { approvedAt: state.approvedAt };
    case "rejected":
      return { rejectedAt: state.rejectedAt, reason: state.reason };
    default:
      return assertNever(state, "order state");
  }
}
