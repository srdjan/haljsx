import assert from "node:assert/strict";
import { hal, renderHal } from "./hal-jsx.ts";

const repeatedLinks = renderHal(
  <resource id="orders">
    <link rel="item" href="/orders/ord_1" />
    <link rel="item" href="/orders/ord_2" />
  </resource>,
);

assert.deepEqual(repeatedLinks._links?.item, [
  { href: "/orders/ord_1" },
  { href: "/orders/ord_2" },
]);

assert.throws(
  () => renderHal(<link rel="self" href="/orders" />),
  /root must be a <resource>/,
);

assert.throws(
  () =>
    renderHal(
      <resource>
        <embedded rel="invalid">
          <link rel="self" href="/not-a-resource" />
        </embedded>
      </resource>,
    ),
  /<embedded> children must be <resource>/,
);

console.log("hal-jsx tests passed");
