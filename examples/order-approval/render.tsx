import { hal, renderHal } from "../../src/hal/hal-jsx.ts";
void hal;
import type { HalResource, JsonValue } from "../../src/hal/types.ts";
import { assertNever } from "../../src/hal/types.ts";
import type { OrderApproval, OrderState, Transition } from "./domain.ts";
import { transitionsFor } from "./machine.ts";
import { orderStateGraph, type StateTag } from "./state-graph.ts";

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
  return (Object.keys(orderStateGraph) as readonly StateTag[]).map((tag) =>
    renderStateEntry(tag, hrefFor, templated)
  );
}

function renderStateEntry(
  tag: StateTag,
  hrefFor: (transition: string) => string,
  templated: boolean,
): JSX.Element {
  const entry = orderStateGraph[tag];
  const transitionEntries = Object.entries(entry.transitions);
  return (
    <resource name={tag} terminal={entry.terminal}>
      {transitionEntries.map(([name, def]) =>
        templated
          ? (
            <link
              rel={`workflow:${name}`}
              href={hrefFor(name)}
              templated
              method="POST"
              targetState={def.to}
            />
          )
          : (
            <link
              rel={`workflow:${name}`}
              href={hrefFor(name)}
              method="POST"
              targetState={def.to}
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

