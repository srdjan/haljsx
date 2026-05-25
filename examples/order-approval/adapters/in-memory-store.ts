import type { OrderApproval } from "../domain.ts";
import type { OrderStore } from "../ports/order-store.ts";

export function createInMemoryOrderStore(
  seed: readonly OrderApproval[],
): OrderStore {
  let orders = new Map(seed.map((order) => [order.id, order] as const));

  return {
    get: (id) => Promise.resolve(orders.get(id) ?? null),
    save: (order) => {
      orders = new Map(orders).set(order.id, order);
      return Promise.resolve();
    },
  };
}
