import type { InventoryReservation } from "../domain.ts";

export type InventoryStore = {
  readonly get: (id: string) => Promise<InventoryReservation | null>;
  readonly save: (inventory: InventoryReservation) => Promise<void>;
};
