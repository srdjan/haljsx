import {
  createTypedLink,
  hal,
  href,
  rel,
  renderHal,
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

const WorkflowLink = createTypedLink("workflow");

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
      <link rel={rel.self()} href={href.of(`/orders/${encodedId}`)} />
      <link
        rel="describes"
        href={href.of("/workflows/order-approval")}
      />
      {transitionsFor(order).map(transitionLink)}
      <property name="stateData" value={stateData(order.state)} />
      <embedded rel="workflow:states" multiple>
        {renderStateCatalog()}
      </embedded>
    </resource>,
  );
}

export function createWorkflowDefinitionResource(): HalResource {
  return renderHal(
    <resource id="order-approval" name="Order approval">
      <link rel={rel.self()} href={href.of("/workflows/order-approval")} />
      <embedded rel="workflow:states" multiple>
        {renderStateCatalog()}
      </embedded>
    </resource>,
  );
}

function renderStateCatalog(): readonly JSX.Element[] {
  return workflowStateCatalog().map(renderStateEntry);
}

function renderStateEntry(entry: WorkflowStateEntry): JSX.Element {
  return (
    <resource $kind="workflow-state" name={entry.tag} terminal={entry.terminal}>
      {entry.transitions.map(catalogTransitionLink)}
    </resource>
  );
}

function transitionLink(transition: Transition): JSX.Element {
  return WorkflowLink({
    rel: transition.rel,
    href: transition.href,
    method: transition.method,
    title: transition.title,
    targetState: transition.targetState,
  });
}

function catalogTransitionLink(transition: CatalogTransition): JSX.Element {
  return WorkflowLink({
    rel: transition.rel,
    href: transition.href,
    templated: true,
    method: transition.method,
    targetState: transition.targetState,
  });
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
