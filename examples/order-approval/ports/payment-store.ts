import type { PaymentAuthorization } from "../domain.ts";

export type PaymentStore = {
  readonly get: (id: string) => Promise<PaymentAuthorization | null>;
  readonly save: (payment: PaymentAuthorization) => Promise<void>;
};
