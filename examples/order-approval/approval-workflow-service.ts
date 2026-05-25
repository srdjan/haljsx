import { createKeyedLock, executeSaga } from "../../src/workflow/mod.ts";
import type { KeyedLock, SagaStep } from "../../src/workflow/mod.ts";
import { assertNever } from "../../src/hal/mod.ts";
import type {
  ApprovalSagaStepName,
  ApprovalWorkflowCase,
  ApprovalWorkflowSnapshot,
  InventoryReservation,
  OrderApproval,
  PaymentAuthorization,
  WorkflowInvariant,
} from "./domain.ts";
import { applyTransition } from "./machine.ts";
import type { Clock } from "./ports/clock.ts";
import type { InventoryStore } from "./ports/inventory-store.ts";
import type { OrderStore } from "./ports/order-store.ts";
import type { PaymentStore } from "./ports/payment-store.ts";
import type { WorkflowCaseStore } from "./ports/workflow-case-store.ts";
import {
  authorizePayment,
  releaseInventory,
  reserveInventory,
  voidPayment,
} from "./resource-machines.ts";

export type ApprovalWorkflowServiceCaps = {
  readonly clock: Clock;
  readonly orders: OrderStore;
  readonly payments: PaymentStore;
  readonly inventory: InventoryStore;
  readonly workflowCases: WorkflowCaseStore;
  readonly orderLock?: KeyedLock;
};

export type ApprovalWorkflowCommand = {
  readonly id: string;
  readonly idempotencyKey?: string;
};

export type GetApprovalWorkflowCaseResult =
  | { readonly tag: "found"; readonly snapshot: ApprovalWorkflowSnapshot }
  | { readonly tag: "workflow-case-not-found"; readonly id: string }
  | {
    readonly tag: "workflow-resource-not-found";
    readonly id: string;
    readonly resource: "order" | "payment" | "inventory";
  };

export type ApprovalWorkflowCommandResult =
  | { readonly tag: "completed"; readonly snapshot: ApprovalWorkflowSnapshot }
  | {
    readonly tag: "compensated";
    readonly snapshot: ApprovalWorkflowSnapshot;
    readonly detail: string;
  }
  | {
    readonly tag: "compensation-failed";
    readonly snapshot: ApprovalWorkflowSnapshot;
    readonly detail: string;
  }
  | {
    readonly tag: "idempotent-replay";
    readonly snapshot: ApprovalWorkflowSnapshot;
  }
  | {
    readonly tag: "invariant-failed";
    readonly snapshot: ApprovalWorkflowSnapshot;
    readonly failed: readonly WorkflowInvariant[];
  }
  | { readonly tag: "workflow-case-not-found"; readonly id: string }
  | {
    readonly tag: "workflow-resource-not-found";
    readonly id: string;
    readonly resource: "order" | "payment" | "inventory";
  };

export type ApprovalWorkflowService = {
  readonly getCase: (
    id: string,
  ) => Promise<GetApprovalWorkflowCaseResult>;
  readonly approveCase: (
    command: ApprovalWorkflowCommand,
  ) => Promise<ApprovalWorkflowCommandResult>;
};

type ApprovalWorkflowContext = {
  readonly order: OrderApproval;
  readonly payment: PaymentAuthorization;
  readonly inventory: InventoryReservation;
};

type LoadedWorkflow =
  | {
    readonly tag: "loaded";
    readonly caseState: ApprovalWorkflowCase;
    readonly context: ApprovalWorkflowContext;
  }
  | { readonly tag: "workflow-case-not-found"; readonly id: string }
  | {
    readonly tag: "workflow-resource-not-found";
    readonly id: string;
    readonly resource: "order" | "payment" | "inventory";
  };

export function createApprovalWorkflowService(
  caps: ApprovalWorkflowServiceCaps,
): ApprovalWorkflowService {
  const orderLock = caps.orderLock ?? createKeyedLock();

  const getCase = async (
    id: string,
  ): Promise<GetApprovalWorkflowCaseResult> => {
    const loaded = await loadWorkflow(caps, id);
    if (loaded.tag !== "loaded") {
      return loaded;
    }
    return {
      tag: "found",
      snapshot: toSnapshot(loaded.caseState, loaded.context),
    };
  };

  const approveCase = async (
    command: ApprovalWorkflowCommand,
  ): Promise<ApprovalWorkflowCommandResult> => {
    const peek = await caps.workflowCases.get(command.id);
    if (peek === null) {
      return { tag: "workflow-case-not-found", id: command.id };
    }
    return orderLock.withLock(
      peek.orderId,
      () => approveLoadedCase(caps, command),
    );
  };

  return { getCase, approveCase };
}

async function approveLoadedCase(
  caps: ApprovalWorkflowServiceCaps,
  command: ApprovalWorkflowCommand,
): Promise<ApprovalWorkflowCommandResult> {
  const loaded = await loadWorkflow(caps, command.id);
  if (loaded.tag !== "loaded") {
    return loaded;
  }

  const idempotencyKey = command.idempotencyKey;
  if (
    idempotencyKey !== undefined &&
    loaded.caseState.processedCommandKeys.includes(idempotencyKey)
  ) {
    return {
      tag: "idempotent-replay",
      snapshot: toSnapshot(loaded.caseState, loaded.context),
    };
  }

  const invariants = approvalPreconditions(loaded.context);
  const failed = invariants.filter((invariant) => !invariant.satisfied);
  if (failed.length > 0) {
    return {
      tag: "invariant-failed",
      snapshot: {
        ...toSnapshot(loaded.caseState, loaded.context),
        invariants,
      },
      failed,
    };
  }

  const result = await executeSaga(
    { clock: caps.clock, store: caps.workflowCases },
    loaded.caseState,
    loaded.context,
    approvalSagaSteps(caps),
  );

  switch (result.tag) {
    case "completed": {
      const caseState = idempotencyKey === undefined
        ? result.caseState
        : await markCommandProcessed(caps, result.caseState, idempotencyKey);
      return {
        tag: "completed",
        snapshot: toSnapshot(caseState, result.context),
      };
    }
    case "compensated":
      return {
        tag: "compensated",
        snapshot: toSnapshot(result.caseState, result.context),
        detail: result.detail,
      };
    case "compensation-failed":
      return {
        tag: "compensation-failed",
        snapshot: toSnapshot(result.caseState, result.context),
        detail: result.detail,
      };
    default:
      return assertNever(result, "saga result");
  }
}

function approvalSagaSteps(
  caps: ApprovalWorkflowServiceCaps,
): readonly SagaStep<ApprovalWorkflowContext, ApprovalSagaStepName>[] {
  return [
    {
      name: "authorize-payment",
      run: async (context) => {
        const result = authorizePayment(context.payment, caps.clock.nowIso());
        if (result.tag === "invalid-payment-transition") {
          return {
            tag: "failed",
            context,
            detail: "Payment cannot be authorized.",
          };
        }
        await caps.payments.save(result.payment);
        return {
          tag: "ok",
          context: { ...context, payment: result.payment },
        };
      },
      compensate: async (context) => {
        const result = voidPayment(
          context.payment,
          caps.clock.nowIso(),
          "Approval workflow compensation.",
        );
        if (result.tag === "invalid-payment-transition") {
          return {
            tag: "failed",
            context,
            detail: "Authorized payment could not be voided.",
          };
        }
        await caps.payments.save(result.payment);
        return {
          tag: "ok",
          context: { ...context, payment: result.payment },
        };
      },
    },
    {
      name: "reserve-inventory",
      run: async (context) => {
        const result = reserveInventory(
          context.inventory,
          caps.clock.nowIso(),
        );
        if (result.tag === "invalid-inventory-transition") {
          return { tag: "failed", context, detail: result.detail };
        }
        await caps.inventory.save(result.inventory);
        return {
          tag: "ok",
          context: { ...context, inventory: result.inventory },
        };
      },
      compensate: async (context) => {
        const result = releaseInventory(
          context.inventory,
          caps.clock.nowIso(),
          "Approval workflow compensation.",
        );
        if (result.tag === "invalid-inventory-transition") {
          return { tag: "failed", context, detail: result.detail };
        }
        await caps.inventory.save(result.inventory);
        return {
          tag: "ok",
          context: { ...context, inventory: result.inventory },
        };
      },
    },
    {
      name: "approve-order",
      run: async (context) => {
        const result = applyTransition(context.order, {
          name: "approve",
          at: caps.clock.nowIso(),
        });
        if (result.tag === "invalid-transition") {
          return {
            tag: "failed",
            context,
            detail: `Cannot approve order in ${context.order.state.tag} state.`,
          };
        }
        await caps.orders.save(result.order);
        return { tag: "ok", context: { ...context, order: result.order } };
      },
    },
  ];
}

async function loadWorkflow(
  caps: ApprovalWorkflowServiceCaps,
  id: string,
): Promise<LoadedWorkflow> {
  const caseState = await caps.workflowCases.get(id);
  if (caseState === null) {
    return { tag: "workflow-case-not-found", id };
  }

  const order = await caps.orders.get(caseState.orderId);
  if (order === null) {
    return {
      tag: "workflow-resource-not-found",
      id: caseState.orderId,
      resource: "order",
    };
  }

  const payment = await caps.payments.get(caseState.paymentId);
  if (payment === null) {
    return {
      tag: "workflow-resource-not-found",
      id: caseState.paymentId,
      resource: "payment",
    };
  }

  const inventory = await caps.inventory.get(caseState.inventoryId);
  if (inventory === null) {
    return {
      tag: "workflow-resource-not-found",
      id: caseState.inventoryId,
      resource: "inventory",
    };
  }

  return { tag: "loaded", caseState, context: { order, payment, inventory } };
}

async function markCommandProcessed(
  caps: ApprovalWorkflowServiceCaps,
  caseState: ApprovalWorkflowCase,
  key: string,
): Promise<ApprovalWorkflowCase> {
  if (caseState.processedCommandKeys.includes(key)) {
    return caseState;
  }
  const next = {
    ...caseState,
    processedCommandKeys: [...caseState.processedCommandKeys, key],
  };
  await caps.workflowCases.save(next);
  return next;
}

function toSnapshot(
  caseState: ApprovalWorkflowCase,
  context: ApprovalWorkflowContext,
): ApprovalWorkflowSnapshot {
  return {
    caseState,
    order: context.order,
    payment: context.payment,
    inventory: context.inventory,
    invariants: workflowInvariants(context),
  };
}

function approvalPreconditions(
  context: ApprovalWorkflowContext,
): readonly WorkflowInvariant[] {
  return [
    invariant(
      "order-awaits-approval",
      "resource",
      context.order.state.tag === "submitted",
      `Order is ${context.order.state.tag}.`,
    ),
    invariant(
      "payment-pending",
      "resource",
      context.payment.state.tag === "pending",
      `Payment is ${context.payment.state.tag}.`,
    ),
    invariant(
      "inventory-pending",
      "resource",
      context.inventory.state.tag === "pending",
      `Inventory is ${context.inventory.state.tag}.`,
    ),
    ...sharedInvariants(context),
  ];
}

function workflowInvariants(
  context: ApprovalWorkflowContext,
): readonly WorkflowInvariant[] {
  return [
    invariant(
      "order-terminal-consistency",
      "saga",
      context.order.state.tag !== "approved" ||
        context.payment.state.tag === "authorized" &&
          context.inventory.state.tag === "reserved",
      "Approved orders require authorized payment and reserved inventory.",
    ),
    ...sharedInvariants(context),
  ];
}

function sharedInvariants(
  context: ApprovalWorkflowContext,
): readonly WorkflowInvariant[] {
  return [
    invariant(
      "payment-matches-order",
      "cross-resource",
      context.payment.orderId === context.order.id &&
        context.payment.amount === context.order.total &&
        context.payment.currency === context.order.currency,
      "Payment must reference the order total and currency.",
    ),
    invariant(
      "inventory-matches-order",
      "cross-resource",
      context.inventory.orderId === context.order.id,
      "Inventory reservation must reference the order.",
    ),
    invariant(
      "inventory-available",
      "resource",
      context.inventory.state.tag === "reserved" ||
        context.inventory.availableQuantity >= context.inventory.quantity,
      "Requested quantity must be available before reservation.",
    ),
  ];
}

function invariant(
  name: string,
  scope: WorkflowInvariant["scope"],
  satisfied: boolean,
  detail: string,
): WorkflowInvariant {
  return {
    name,
    scope,
    satisfied,
    ...(satisfied ? {} : { detail }),
  };
}
