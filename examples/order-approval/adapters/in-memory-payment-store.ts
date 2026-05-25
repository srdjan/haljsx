import type { PaymentAuthorization } from "../domain.ts";
import type { PaymentStore } from "../ports/payment-store.ts";

export function createInMemoryPaymentStore(
  seed: readonly PaymentAuthorization[],
): PaymentStore {
  let payments = new Map(seed.map((payment) => [payment.id, payment] as const));

  return {
    get: (id) => Promise.resolve(payments.get(id) ?? null),
    save: (payment) => {
      payments = new Map(payments).set(payment.id, payment);
      return Promise.resolve();
    },
  };
}
