import { hal, renderHal } from "../src/hal/hal-jsx.ts";
void hal;

const order = renderHal(
  <resource id="ord_123" status="paid" total={48.5} currency="USD">
    <link rel="self" href="/orders/ord_123" title="Order ord_123" />
    <link rel="collection" href="/orders" />
    <link
      rel="curies"
      name="ea"
      href="https://example.com/docs/rels/{rel}"
      templated
    />
    <property
      name="lineItems"
      value={[
        { sku: "sku_keyboard", quantity: 1, price: 32.5 },
        { sku: "sku_cable", quantity: 2, price: 8 },
      ]}
    />
    <embedded rel="customer">
      <resource id="cus_456" name="Ada Lovelace">
        <link rel="self" href="/customers/cus_456" />
      </resource>
    </embedded>
    <embedded rel="ea:invoice">
      <resource id="inv_789" state="issued">
        <link rel="self" href="/invoices/inv_789" />
      </resource>
    </embedded>
  </resource>,
);

console.log(JSON.stringify(order, null, 2));
