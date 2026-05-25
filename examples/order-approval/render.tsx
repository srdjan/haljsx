import { hal, renderHal } from "../../src/hal/hal-jsx.ts";
void hal;
import type { HalResource, JsonValue } from "../../src/hal/types.ts";
import { assertNever } from "../../src/hal/types.ts";
import type { OrderApproval, OrderState, Transition } from "./domain.ts";
import {
  transitionsFor,
  workflowStateCatalog,
  type WorkflowStateEntry,
} from "./workflow-read-model.ts";

export function createOrderWorkflowResource(order: OrderApproval): HalResource {
  const encodedId = encodeURIComponent(order.id);
  return renderHal(
    <resource
      id={order.id}
      workflow="order-approval"
      state={order.state.tag}
      total={order.total}
      currency={order.currency}
    >
      <link rel="self" href={`/orders/${encodedId}`} />
      <link rel="workflow:definition" href="/workflows/order-approval" />
      {transitionsFor(order).map(toTransitionLink)}
      <property name="stateData" value={stateData(order.state)} />
      <embedded rel="workflow:states" multiple>
        {renderStateCatalog((name) => `/orders/{id}/${name}`, true)}
      </embedded>
    </resource>,
  );
}

export function createWorkflowDefinitionResource(): HalResource {
  return renderHal(
    <resource id="order-approval" name="Order approval">
      <link rel="self" href="/workflows/order-approval" />
      <embedded rel="workflow:states" multiple>
        {renderStateCatalog((name) => `/orders/{id}/${name}`, true)}
      </embedded>
    </resource>,
  );
}

function renderStateCatalog(
  hrefFor: (transition: string) => string,
  templated: boolean,
): readonly JSX.Element[] {
  return workflowStateCatalog(hrefFor).map((entry) =>
    renderStateEntry(entry, templated)
  );
}

function renderStateEntry(
  entry: WorkflowStateEntry,
  templated: boolean,
): JSX.Element {
  return (
    <resource name={entry.tag} terminal={entry.terminal}>
      {entry.transitions.map((transition) =>
        templated
          ? (
            <link
              rel={transition.rel}
              href={transition.href}
              templated
              method={transition.method}
              targetState={transition.targetState}
            />
          )
          : (
            <link
              rel={transition.rel}
              href={transition.href}
              method={transition.method}
              targetState={transition.targetState}
            />
          )
      )}
    </resource>
  );
}

function toTransitionLink(transition: Transition): JSX.Element {
  return (
    <link
      rel={transition.rel}
      href={transition.href}
      method={transition.method}
      title={transition.title}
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
