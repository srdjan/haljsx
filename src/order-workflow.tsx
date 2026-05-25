import { hal, renderHal, type HalNode, type HalResource, type JsonValue } from "./hal-jsx.ts";

export type OrderState =
  | { readonly tag: "draft" }
  | { readonly tag: "submitted"; readonly submittedAt: string }
  | { readonly tag: "approved"; readonly approvedAt: string }
  | { readonly tag: "rejected"; readonly rejectedAt: string; readonly reason: string };

export type OrderApproval = {
  readonly id: string;
  readonly total: number;
  readonly currency: string;
  readonly state: OrderState;
};

export type TransitionName = "submit" | "approve" | "reject";

export type TransitionCommand = {
  readonly name: TransitionName;
  readonly at: string;
  readonly reason?: string;
};

export type Transition = {
  readonly rel: string;
  readonly href: string;
  readonly method: "POST";
  readonly title: string;
  readonly targetState: OrderState["tag"];
};

export type TransitionResult =
  | { readonly tag: "transitioned"; readonly order: OrderApproval }
  | { readonly tag: "invalid-transition"; readonly order: OrderApproval; readonly command: TransitionCommand };

export const exampleOrder: OrderApproval = {
  id: "ord_123",
  total: 48.5,
  currency: "USD",
  state: { tag: "submitted", submittedAt: "2026-05-25T13:00:00Z" },
};

export function createOrderWorkflowResource(order: OrderApproval): HalResource {
  return renderHal(
    <resource
      id={order.id}
      workflow="order-approval"
      state={order.state.tag}
      total={order.total}
      currency={order.currency}
    >
      <link rel="self" href={`/orders/${order.id}`} />
      <link rel="workflow:definition" href="/workflows/order-approval" />
      {transitionsFor(order).map(toTransitionLink)}
      <property name="stateData" value={stateData(order.state)} />
      <embedded rel="workflow:states">
        <resource name="draft" terminal={false}>
          <link rel="workflow:submit" href={`/orders/${order.id}/submit`} method="POST" targetState="submitted" />
        </resource>
        <resource name="submitted" terminal={false}>
          <link rel="workflow:approve" href={`/orders/${order.id}/approve`} method="POST" targetState="approved" />
          <link rel="workflow:reject" href={`/orders/${order.id}/reject`} method="POST" targetState="rejected" />
        </resource>
        <resource name="approved" terminal={true} />
        <resource name="rejected" terminal={true} />
      </embedded>
    </resource>,
  );
}

export function createWorkflowDefinitionResource(): HalResource {
  return renderHal(
    <resource id="order-approval" name="Order approval">
      <link rel="self" href="/workflows/order-approval" />
      <embedded rel="workflow:states">
        <resource name="draft" terminal={false}>
          <link rel="workflow:submit" href="/orders/{id}/submit" templated method="POST" targetState="submitted" />
        </resource>
        <resource name="submitted" terminal={false}>
          <link rel="workflow:approve" href="/orders/{id}/approve" templated method="POST" targetState="approved" />
          <link rel="workflow:reject" href="/orders/{id}/reject" templated method="POST" targetState="rejected" />
        </resource>
        <resource name="approved" terminal={true} />
        <resource name="rejected" terminal={true} />
      </embedded>
    </resource>,
  );
}

export function transitionsFor(current: OrderApproval): readonly Transition[] {
  switch (current.state.tag) {
    case "draft":
      return [
        {
          rel: "workflow:submit",
          href: `/orders/${current.id}/submit`,
          method: "POST",
          title: "Submit order for approval",
          targetState: "submitted",
        },
      ];
    case "submitted":
      return [
        {
          rel: "workflow:approve",
          href: `/orders/${current.id}/approve`,
          method: "POST",
          title: "Approve order",
          targetState: "approved",
        },
        {
          rel: "workflow:reject",
          href: `/orders/${current.id}/reject`,
          method: "POST",
          title: "Reject order",
          targetState: "rejected",
        },
      ];
    case "approved":
    case "rejected":
      return [];
    default:
      return assertNever(current.state);
  }
}

export function applyTransition(order: OrderApproval, command: TransitionCommand): TransitionResult {
  switch (order.state.tag) {
    case "draft":
      if (command.name === "submit") {
        return {
          tag: "transitioned",
          order: { ...order, state: { tag: "submitted", submittedAt: command.at } },
        };
      }
      return { tag: "invalid-transition", order, command };
    case "submitted":
      if (command.name === "approve") {
        return {
          tag: "transitioned",
          order: { ...order, state: { tag: "approved", approvedAt: command.at } },
        };
      }
      if (command.name === "reject") {
        return {
          tag: "transitioned",
          order: {
            ...order,
            state: { tag: "rejected", rejectedAt: command.at, reason: command.reason ?? "No reason provided" },
          },
        };
      }
      return { tag: "invalid-transition", order, command };
    case "approved":
    case "rejected":
      return { tag: "invalid-transition", order, command };
    default:
      return assertNever(order.state);
  }
}

function toTransitionLink(transition: Transition): HalNode {
  return singleNode(
    <link
      rel={transition.rel}
      href={transition.href}
      method={transition.method}
      title={transition.title}
      targetState={transition.targetState}
    />,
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
      return assertNever(state);
  }
}

function singleNode(node: HalNode | readonly HalNode[]): HalNode {
  if (isNodeArray(node)) {
    throw new Error("Expected a single HAL node.");
  }

  return node;
}

function isNodeArray(node: HalNode | readonly HalNode[]): node is readonly HalNode[] {
  return Array.isArray(node);
}

function assertNever(value: never): never {
  throw new Error(`Unhandled workflow state: ${JSON.stringify(value)}`);
}
