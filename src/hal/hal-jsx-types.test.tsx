import { hal } from "./hal-jsx.ts";
void hal;

<resource id="r">
  <link rel="self" href="/r" />
  <embedded rel="items" multiple>
    <resource id="i1" />
  </embedded>
  <property name="count" value={1} />
</resource>;

// @ts-expect-error href is required for links.
<link rel="self" />;

// @ts-expect-error rel is required for links.
<link href="/r" />;

// @ts-expect-error embedded.multiple must be boolean.
<embedded rel="items" multiple="yes" />;

// @ts-expect-error link elements cannot accept an explicit children prop.
// deno-lint-ignore jsx-no-children-prop
<link rel="self" href="/r" children={hal("resource", { id: "nested" })} />;

// @ts-expect-error property elements cannot accept an explicit children prop.
// deno-lint-ignore jsx-no-children-prop
<property name="x" value="y" children={hal("resource", { id: "nested" })} />;

// @ts-expect-error _links is reserved for rendered HAL links.
<resource _links={{ self: { href: "/r" } }} />;

// @ts-expect-error _embedded is reserved for rendered HAL embedded resources.
<resource _embedded={{ item: { id: "i1" } }} />;
