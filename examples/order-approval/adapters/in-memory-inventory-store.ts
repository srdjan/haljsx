import type { InventoryReservation } from "../domain.ts";
import type { InventoryStore } from "../ports/inventory-store.ts";

export function createInMemoryInventoryStore(
  seed: readonly InventoryReservation[],
): InventoryStore {
  let reservations = new Map(
    seed.map((inventory) => [inventory.id, inventory] as const),
  );

  return {
    get: (id) => Promise.resolve(reservations.get(id) ?? null),
    save: (inventory) => {
      reservations = new Map(reservations).set(inventory.id, inventory);
      return Promise.resolve();
    },
  };
}
