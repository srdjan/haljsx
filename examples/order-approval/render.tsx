/** @jsxRuntime classic */
/** @jsx hal */
import {
  hal,
  href,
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
  const encodedId = encodeURIComponent(order.id);
  return renderHal(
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
      {transitionsFor(order).map(transitionLink)}
      <property name="stateData" value={stateData(order.state)} />
      <WorkflowStages rel="workflow:states">
        {renderStateCatalog()}
      </WorkflowStages>
    </resource>,
  );
}

export function createWorkflowDefinitionResource(): HalResource {
  return renderHal(
    <WorkflowDefinition id="order-approval" name="Order approval">
      <ResourceMetadata self={href.of("/workflows/order-approval")} />
      <WorkflowStages rel="workflow:states">
        {renderStateCatalog()}
      </WorkflowStages>
    </WorkflowDefinition>,
  );
}

function renderStateCatalog(): readonly JSX.Element[] {
  return workflowStateCatalog().map(renderStateEntry);
}

function renderStateEntry(entry: WorkflowStateEntry): JSX.Element {
  return (
    <WorkflowStage name={entry.tag} terminal={entry.terminal}>
      {entry.transitions.map(catalogTransitionLink)}
    </WorkflowStage>
  );
}

function transitionLink(transition: Transition): JSX.Element {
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

function catalogTransitionLink(transition: CatalogTransition): JSX.Element {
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

function stateData(state: OrderState): JsonValue {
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
