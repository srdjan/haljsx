import type { Href, Rel, TemplatedHref } from "../../src/hal/mod.ts";
import type { SagaCase, SagaStepRecord } from "../../src/workflow/mod.ts";
import type { TransitionName } from "./state-graph.ts";

export type OrderState =
  | { readonly tag: "draft" }
  | { readonly tag: "submitted"; readonly submittedAt: string }
  | { readonly tag: "approved"; readonly approvedAt: string }
  | {
    readonly tag: "rejected";
    readonly rejectedAt: string;
    readonly reason: string;
  };

export type StateTag = OrderState["tag"];
export type { TransitionName };

export type WorkflowRel<Name extends string = TransitionName> = Rel<
  `workflow:${Name}`
>;

export type OrderApproval = {
  readonly id: string;
  readonly total: number;
  readonly currency: string;
  readonly state: OrderState;
};

export type PaymentState =
  | { readonly tag: "pending" }
  | { readonly tag: "authorized"; readonly authorizedAt: string }
  | {
    readonly tag: "voided";
    readonly voidedAt: string;
    readonly reason: string;
  };

export type PaymentAuthorization = {
  readonly id: string;
  readonly orderId: string;
  readonly amount: number;
  readonly currency: string;
  readonly state: PaymentState;
};

export type InventoryState =
  | { readonly tag: "pending" }
  | { readonly tag: "reserved"; readonly reservedAt: string }
  | {
    readonly tag: "released";
    readonly releasedAt: string;
    readonly reason: string;
  };

export type InventoryReservation = {
  readonly id: string;
  readonly orderId: string;
  readonly sku: string;
  readonly quantity: number;
  readonly availableQuantity: number;
  readonly state: InventoryState;
};

export type ApprovalSagaStepName =
  | "authorize-payment"
  | "reserve-inventory"
  | "approve-order";

export const approvalSagaStepNames: readonly ApprovalSagaStepName[] = [
  "authorize-payment",
  "reserve-inventory",
  "approve-order",
];

export type ApprovalWorkflowCase =
  & SagaCase<ApprovalSagaStepName>
  & {
    readonly orderId: string;
    readonly paymentId: string;
    readonly inventoryId: string;
    readonly processedCommandKeys: readonly string[];
  };

export type WorkflowInvariant = {
  readonly name: string;
  readonly scope: "resource" | "cross-resource" | "saga";
  readonly satisfied: boolean;
  readonly detail?: string;
};

export type ApprovalWorkflowSnapshot = {
  readonly caseState: ApprovalWorkflowCase;
  readonly order: OrderApproval;
  readonly payment: PaymentAuthorization;
  readonly inventory: InventoryReservation;
  readonly invariants: readonly WorkflowInvariant[];
};

export type TransitionCommand = {
  readonly name: TransitionName;
  readonly at: string;
  readonly reason?: string;
};

export type Transition = {
  readonly rel: WorkflowRel;
  readonly href: Href<string>;
  readonly method: "POST";
  readonly title: string;
  readonly targetState: StateTag;
};

export type CatalogTransition = {
  readonly name: TransitionName;
  readonly rel: WorkflowRel;
  readonly href: TemplatedHref<"id", string>;
  readonly method: "POST";
  readonly targetState: StateTag;
};

export type TransitionResult =
  | { readonly tag: "transitioned"; readonly order: OrderApproval }
  | {
    readonly tag: "invalid-transition";
    readonly order: OrderApproval;
    readonly command: TransitionCommand;
  };

export type PaymentTransitionResult =
  | { readonly tag: "transitioned"; readonly payment: PaymentAuthorization }
  | {
    readonly tag: "invalid-payment-transition";
    readonly payment: PaymentAuthorization;
  };

export type InventoryTransitionResult =
  | {
    readonly tag: "transitioned";
    readonly inventory: InventoryReservation;
  }
  | {
    readonly tag: "invalid-inventory-transition";
    readonly inventory: InventoryReservation;
    readonly detail: string;
  };

export function createApprovalWorkflowCase(
  id: string,
  refs: {
    readonly orderId: string;
    readonly paymentId: string;
    readonly inventoryId: string;
  },
): ApprovalWorkflowCase {
  return {
    id,
    status: "running",
    steps: approvalSagaStepNames.map((
      name,
    ): SagaStepRecord<ApprovalSagaStepName> => ({
      name,
      status: "pending",
    })),
    orderId: refs.orderId,
    paymentId: refs.paymentId,
    inventoryId: refs.inventoryId,
    processedCommandKeys: [],
  };
}
