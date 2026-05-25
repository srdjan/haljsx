import { href, rel } from "../../src/hal/mod.ts";
import type {
  CatalogTransition,
  OrderApproval,
  StateTag,
  Transition,
} from "./domain.ts";
import { orderStateGraph, type TransitionName } from "./state-graph.ts";

export type WorkflowStateEntry = {
  readonly tag: StateTag;
  readonly terminal: boolean;
  readonly transitions: readonly CatalogTransition[];
};

export function transitionsFor(order: OrderApproval): readonly Transition[] {
  const encodedId = encodeURIComponent(order.id);
  return Object.entries(orderStateGraph[order.state.tag].transitions).map((
    [name, def],
  ) => ({
    rel: rel.curied("workflow", name as TransitionName),
    href: href.of(`/orders/${encodedId}/${name}`),
    method: "POST" as const,
    title: def.title,
    targetState: def.to,
  }));
}

export function workflowStateCatalog(): readonly WorkflowStateEntry[] {
  return (Object.keys(orderStateGraph) as readonly StateTag[]).map((tag) => ({
    tag,
    terminal: orderStateGraph[tag].terminal,
    transitions: catalogTransitionsForState(tag),
  }));
}

function catalogTransitionsForState(
  tag: StateTag,
): readonly CatalogTransition[] {
  return Object.entries(orderStateGraph[tag].transitions).map((
    [name, def],
  ) => ({
    name: name as TransitionName,
    rel: rel.curied("workflow", name as TransitionName),
    href: href.template(`/orders/{id}/${name}`),
    method: "POST" as const,
    targetState: def.to,
  }));
}
