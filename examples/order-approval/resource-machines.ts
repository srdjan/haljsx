import { assertNever } from "../../src/hal/types.ts";
import type {
  InventoryReservation,
  InventoryTransitionResult,
  PaymentAuthorization,
  PaymentTransitionResult,
} from "./domain.ts";

export function authorizePayment(
  payment: PaymentAuthorization,
  at: string,
): PaymentTransitionResult {
  switch (payment.state.tag) {
    case "pending":
      return {
        tag: "transitioned",
        payment: { ...payment, state: { tag: "authorized", authorizedAt: at } },
      };
    case "authorized":
    case "voided":
      return { tag: "invalid-payment-transition", payment };
    default:
      return assertNever(payment.state, "payment state");
  }
}

export function voidPayment(
  payment: PaymentAuthorization,
  at: string,
  reason: string,
): PaymentTransitionResult {
  switch (payment.state.tag) {
    case "authorized":
      return {
        tag: "transitioned",
        payment: {
          ...payment,
          state: { tag: "voided", voidedAt: at, reason },
        },
      };
    case "pending":
    case "voided":
      return { tag: "invalid-payment-transition", payment };
    default:
      return assertNever(payment.state, "payment state");
  }
}

export function reserveInventory(
  inventory: InventoryReservation,
  at: string,
): InventoryTransitionResult {
  switch (inventory.state.tag) {
    case "pending":
      if (inventory.availableQuantity < inventory.quantity) {
        return {
          tag: "invalid-inventory-transition",
          inventory,
          detail: "Insufficient inventory.",
        };
      }
      return {
        tag: "transitioned",
        inventory: {
          ...inventory,
          state: { tag: "reserved", reservedAt: at },
        },
      };
    case "reserved":
    case "released":
      return {
        tag: "invalid-inventory-transition",
        inventory,
        detail: `Inventory is already ${inventory.state.tag}.`,
      };
    default:
      return assertNever(inventory.state, "inventory state");
  }
}

export function releaseInventory(
  inventory: InventoryReservation,
  at: string,
  reason: string,
): InventoryTransitionResult {
  switch (inventory.state.tag) {
    case "reserved":
      return {
        tag: "transitioned",
        inventory: {
          ...inventory,
          state: { tag: "released", releasedAt: at, reason },
        },
      };
    case "pending":
    case "released":
      return {
        tag: "invalid-inventory-transition",
        inventory,
        detail: `Inventory is ${inventory.state.tag}.`,
      };
    default:
      return assertNever(inventory.state, "inventory state");
  }
}
