import { assertNever } from "../../src/hal/types.ts";
import type {
  OrderApproval,
  OrderState,
  TransitionCommand,
  TransitionResult,
} from "./domain.ts";

export function applyTransition(
  order: OrderApproval,
  command: TransitionCommand,
): TransitionResult {
  const next = nextState(order.state, command);
  if (next === null) {
    return { tag: "invalid-transition", order, command };
  }
  return { tag: "transitioned", order: { ...order, state: next } };
}

function nextState(
  state: OrderState,
  command: TransitionCommand,
): OrderState | null {
  switch (state.tag) {
    case "draft":
      if (command.name === "submit") {
        return { tag: "submitted", submittedAt: command.at };
      }
      return null;
    case "submitted":
      if (command.name === "approve") {
        return { tag: "approved", approvedAt: command.at };
      }
      if (command.name === "reject") {
        const trimmed = command.reason?.trim();
        return {
          tag: "rejected",
          rejectedAt: command.at,
          reason: trimmed && trimmed.length > 0
            ? trimmed
            : "No reason provided",
        };
      }
      return null;
    case "approved":
    case "rejected":
      return null;
    default:
      return assertNever(state, "order state");
  }
}
