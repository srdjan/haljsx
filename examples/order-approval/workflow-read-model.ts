import type { OrderApproval, StateTag, Transition } from "./domain.ts";
import { orderStateGraph } from "./state-graph.ts";

export type WorkflowStateTransition = {
  readonly name: string;
  readonly rel: string;
  readonly href: string;
  readonly method: "POST";
  readonly title: string;
  readonly targetState: StateTag;
};

export type WorkflowStateEntry = {
  readonly tag: StateTag;
  readonly terminal: boolean;
  readonly transitions: readonly WorkflowStateTransition[];
};

export function transitionsFor(order: OrderApproval): readonly Transition[] {
  const encodedId = encodeURIComponent(order.id);
  return transitionsForState(
    order.state.tag,
    (name) => `/orders/${encodedId}/${name}`,
  );
}

export function workflowStateCatalog(
  hrefFor: (transition: string) => string,
): readonly WorkflowStateEntry[] {
  return (Object.keys(orderStateGraph) as readonly StateTag[]).map((tag) => ({
    tag,
    terminal: orderStateGraph[tag].terminal,
    transitions: transitionsForState(tag, hrefFor),
  }));
}

function transitionsForState(
  tag: StateTag,
  hrefFor: (transition: string) => string,
): readonly WorkflowStateTransition[] {
  return Object.entries(orderStateGraph[tag].transitions).map((
    [name, def],
  ) => ({
    name,
    rel: `workflow:${name}`,
    href: hrefFor(name),
    method: "POST",
    title: def.title,
    targetState: def.to,
  }));
}
