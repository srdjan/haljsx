import type { OrderApproval } from "../domain.ts";

export type OrderStore = {
  readonly get: (id: string) => Promise<OrderApproval | null>;
  readonly save: (order: OrderApproval) => Promise<void>;
};
