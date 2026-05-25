import type {
  OrderApproval,
  TransitionCommand,
  TransitionName,
  TransitionResult,
} from "./domain.ts";
import { applyTransition } from "./machine.ts";
import type { Clock } from "./ports/clock.ts";
import type { OrderStore } from "./ports/order-store.ts";

export type OrderWorkflowServiceCaps = {
  readonly store: OrderStore;
  readonly clock: Clock;
};

export type TransitionRequest = {
  readonly id: string;
  readonly name: TransitionName;
  readonly reason?: string;
};

export type GetOrderResult =
  | { readonly tag: "found"; readonly order: OrderApproval }
  | { readonly tag: "order-not-found"; readonly id: string };

export type ServiceTransitionResult =
  | TransitionResult
  | { readonly tag: "order-not-found"; readonly id: string }
  | {
    readonly tag: "persistence-failure";
    readonly id: string;
    readonly detail: string;
  };

export type OrderWorkflowService = {
  readonly getOrder: (id: string) => Promise<GetOrderResult>;
  readonly transitionOrder: (
    request: TransitionRequest,
  ) => Promise<ServiceTransitionResult>;
};

export function createOrderWorkflowService(
  caps: OrderWorkflowServiceCaps,
): OrderWorkflowService {
  const transitionLocks = new Map<string, Promise<unknown>>();

  const withOrderLock = <T>(id: string, fn: () => Promise<T>): Promise<T> => {
    const prev = transitionLocks.get(id) ?? Promise.resolve();
    const next = prev.then(fn, fn);
    transitionLocks.set(id, next.catch(() => undefined));
    return next;
  };

  const getOrder = async (id: string): Promise<GetOrderResult> => {
    const order = await caps.store.get(id);
    return order === null
      ? { tag: "order-not-found", id }
      : { tag: "found", order };
  };

  const transitionOrder = (
    request: TransitionRequest,
  ): Promise<ServiceTransitionResult> =>
    withOrderLock(request.id, () => applyAndSaveTransition(caps, request));

  return { getOrder, transitionOrder };
}

async function applyAndSaveTransition(
  caps: OrderWorkflowServiceCaps,
  request: TransitionRequest,
): Promise<ServiceTransitionResult> {
  const order = await caps.store.get(request.id);
  if (order === null) {
    return { tag: "order-not-found", id: request.id };
  }

  const command = toTransitionCommand(request, caps.clock.nowIso());
  const result = applyTransition(order, command);
  if (result.tag === "invalid-transition") {
    return result;
  }

  try {
    await caps.store.save(result.order);
    return result;
  } catch (cause) {
    const detail = cause instanceof Error
      ? cause.message
      : "Unknown persistence error.";
    return { tag: "persistence-failure", id: request.id, detail };
  }
}

function toTransitionCommand(
  request: TransitionRequest,
  at: string,
): TransitionCommand {
  return {
    name: request.name,
    at,
    ...(request.reason === undefined ? {} : { reason: request.reason }),
  };
}
