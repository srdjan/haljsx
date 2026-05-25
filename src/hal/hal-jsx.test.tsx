/** @jsxRuntime classic */
/** @jsx hal */
import { assert, assertEquals, assertThrows } from "@std/assert";
import {
  PaginationLinks,
  ResourceMetadata,
  WorkflowExitInvariant,
  WorkflowExitInvariants,
  WorkflowStage,
  WorkflowStages,
  WorkflowStep,
} from "./components.ts";
import {
  Fragment,
  hal,
  registerLinkExtension,
  renderHal,
  renderHalStrict,
} from "./hal-jsx.ts";
import type { HalComponentProps, HalResource } from "./types.ts";
void hal;
void Fragment;

Deno.test("repeated link rels coalesce into arrays", () => {
  const result = renderHal(
    <resource id="orders">
      <link rel="item" href="/orders/ord_1" />
      <link rel="item" href="/orders/ord_2" />
    </resource>,
  );
  assertEquals(result._links?.item, [
    { href: "/orders/ord_1" },
    { href: "/orders/ord_2" },
  ]);
});

Deno.test("root must be a resource element", () => {
  assertThrows(
    () => renderHal(<link rel="self" href="/orders" />),
    Error,
    "root must be a <resource>",
  );
});

Deno.test("embedded children must be resource elements", () => {
  assertThrows(
    () =>
      renderHal(
        <resource>
          <embedded rel="invalid">
            <link rel="self" href="/not-a-resource" />
          </embedded>
        </resource>,
      ),
    Error,
    "<embedded> children must be <resource>",
  );
});

Deno.test("curies is always serialized as an array", () => {
  const result = renderHal(
    <resource id="root">
      <link
        rel="curies"
        name="ea"
        href="https://example.com/docs/rels/{rel}"
        templated
      />
    </resource>,
  );
  assertEquals(result._links?.curies, [
    {
      name: "ea",
      href: "https://example.com/docs/rels/{rel}",
      templated: true,
    },
  ]);
});

Deno.test("registered link extension prefix enforces required keys at runtime", () => {
  registerLinkExtension("runtimeNs", ["method", "targetState"]);
  assertThrows(
    () =>
      renderHal(
        <resource>
          <link rel="runtimeNs:do" href="/x" />
        </resource>,
      ),
    Error,
    "missing: method, targetState",
  );
});

Deno.test("registered prefix is satisfied when required keys are present", () => {
  registerLinkExtension("runtimeNs2", ["method"]);
  const result = renderHal(
    <resource id="r">
      <link rel="runtimeNs2:go" href="/x" method="POST" />
    </resource>,
  );
  const link = result._links?.["runtimeNs2:go"];
  assert(link !== undefined && !Array.isArray(link));
  assertEquals((link as { method?: string }).method, "POST");
});

Deno.test("templated href without placeholder throws", () => {
  assertThrows(
    () =>
      renderHal(
        <resource>
          <link rel="ea:next" href="/orders/next" templated />
        </resource>,
      ),
    Error,
    "marked templated but contains no",
  );
});

Deno.test("duplicate self link throws", () => {
  assertThrows(
    () =>
      renderHal(
        <resource>
          <link rel="self" href="/a" />
          <link rel="self" href="/b" />
        </resource>,
      ),
    Error,
    "Duplicate 'self' link",
  );
});

Deno.test("empty resource has no _links or _embedded keys", () => {
  const empty: HalResource = renderHal(<resource id="r" />);
  assertEquals(empty._links, undefined);
  assertEquals(empty._embedded, undefined);
  assertEquals(empty, { id: "r" });
});

Deno.test("mixed properties, links and embedded render together", () => {
  const mixed = renderHal(
    <resource id="r">
      <link rel="self" href="/r" />
      <property name="count" value={3} />
      <embedded rel="ea:invoice">
        <resource id="inv_1">
          <link rel="self" href="/invoices/inv_1" />
        </resource>
      </embedded>
    </resource>,
  );
  assertEquals(mixed.id, "r");
  assertEquals(mixed.count, 3);
  assertEquals(mixed._links?.self, { href: "/r" });
  const invoice = mixed._embedded?.["ea:invoice"];
  assert(invoice !== undefined && !Array.isArray(invoice));
  assertEquals((invoice as { id: string }).id, "inv_1");
});

Deno.test("nested embedded resources render recursively", () => {
  const nested = renderHal(
    <resource id="outer">
      <embedded rel="children">
        <resource id="child">
          <embedded rel="grandchildren">
            <resource id="gc" />
          </embedded>
        </resource>
      </embedded>
    </resource>,
  );
  const child = nested._embedded?.children as {
    _embedded?: { grandchildren: { id: string } };
  };
  assertEquals(child._embedded?.grandchildren.id, "gc");
});

Deno.test("property accepts array values", () => {
  const result = renderHal(
    <resource id="r">
      <property name="items" value={[{ sku: "a" }, { sku: "b" }]} />
    </resource>,
  );
  assertEquals(result.items, [{ sku: "a" }, { sku: "b" }]);
});

Deno.test("null, boolean and undefined children are skipped", () => {
  const result = renderHal(
    <resource id="r">
      <link rel="self" href="/r" />
      {null}
      {false}
      {true}
      {undefined}
      <link rel="ea:other" href="/o" />
    </resource>,
  );
  assertEquals(result._links?.self, { href: "/r" });
  assertEquals(result._links?.["ea:other"], { href: "/o" });
});

Deno.test("fragments flatten into siblings", () => {
  const result = renderHal(
    <resource id="r">
      {hal(
        Fragment,
        null,
        hal("link", { rel: "ea:a", href: "/a" }),
        hal("link", { rel: "ea:b", href: "/b" }),
      )}
    </resource>,
  );
  assertEquals(result._links?.["ea:a"], { href: "/a" });
  assertEquals(result._links?.["ea:b"], { href: "/b" });
});

Deno.test("functional component can render the document root", () => {
  function RootResource(
    props: HalComponentProps<{ readonly id: string }>,
  ): JSX.Element {
    return (
      <resource id={props.id}>
        <link rel="self" href={`/resources/${props.id}`} />
        {props.children}
      </resource>
    );
  }

  const result = renderHal(
    <RootResource id="r">
      <property name="count" value={1} />
    </RootResource>,
  );

  assertEquals(result, {
    id: "r",
    count: 1,
    _links: { self: { href: "/resources/r" } },
  });
});

Deno.test("functional component fragments flatten into parent children", () => {
  function CommonLinks(): JSX.Element {
    return hal(
      Fragment,
      null,
      <link rel="ea:a" href="/a" />,
      <link rel="ea:b" href="/b" />,
    );
  }

  const result = renderHal(
    <resource id="r">
      <CommonLinks />
    </resource>,
  );

  assertEquals(result._links?.["ea:a"], { href: "/a" });
  assertEquals(result._links?.["ea:b"], { href: "/b" });
});

Deno.test("functional component invalid returns fail at the boundary", () => {
  function InvalidComponent(): JSX.Element {
    return "not HAL" as never;
  }

  assertThrows(
    () => <InvalidComponent />,
    Error,
    "Functional component must return a HAL JSX element or fragment",
  );
});

Deno.test("standard reusable components render valid HAL structures", () => {
  const result = renderHal(
    <resource id="workflow">
      <ResourceMetadata
        self="/workflows/order-approval"
        describes="/docs/workflows/order-approval"
        title="Order approval"
        properties={{ version: 1 }}
      />
      <PaginationLinks next="/workflows?page=2" last="/workflows?page=5" />
      <WorkflowStages>
        <WorkflowStage name="submitted" terminal={false}>
          <WorkflowStep
            rel="workflow:approve"
            href="/orders/ord_1/approve"
            method="POST"
            targetState="approved"
            title="Approve order"
          />
        </WorkflowStage>
      </WorkflowStages>
      <WorkflowExitInvariants>
        <WorkflowExitInvariant
          name="approval-recorded"
          description="Approval timestamp is present before exit."
          satisfied
        />
      </WorkflowExitInvariants>
    </resource>,
  );

  assertEquals(result.title, "Order approval");
  assertEquals(result.version, 1);
  assertEquals(result._links?.self, { href: "/workflows/order-approval" });
  assertEquals(result._links?.describes, {
    href: "/docs/workflows/order-approval",
  });
  assertEquals(result._links?.next, { href: "/workflows?page=2" });

  const stages = result._embedded?.["workflow:stages"] as unknown as readonly {
    readonly name: string;
    readonly _links: {
      readonly "workflow:approve": { readonly targetState: string };
    };
  }[];
  assertEquals(stages[0]?.name, "submitted");
  assertEquals(
    stages[0]?._links["workflow:approve"].targetState,
    "approved",
  );

  const invariants = result._embedded?.[
    "workflow:exit-invariants"
  ] as readonly {
    readonly name: string;
    readonly description: string;
    readonly satisfied: boolean;
  }[];
  assertEquals(invariants[0], {
    name: "approval-recorded",
    description: "Approval timestamp is present before exit.",
    satisfied: true,
  });
});

Deno.test("NaN, Infinity, -Infinity in property values are rejected", () => {
  assertThrows(
    () =>
      renderHal(
        <resource id="r">
          <property name="score" value={Number.NaN} />
        </resource>,
      ),
    Error,
    "NaN",
  );
  assertThrows(
    () =>
      renderHal(
        <resource id="r">
          <property name="score" value={Number.POSITIVE_INFINITY} />
        </resource>,
      ),
    Error,
    "Infinity",
  );
  assertThrows(
    () =>
      renderHal(
        <resource id="r">
          <property name="score" value={Number.NEGATIVE_INFINITY} />
        </resource>,
      ),
    Error,
    "Infinity",
  );
});

Deno.test("non-finite numbers on resource props are rejected", () => {
  assertThrows(
    () => renderHal(<resource id="r" total={Number.NaN} />),
    Error,
    "NaN",
  );
});

Deno.test("HAL JSX nodes are rejected as resource property values", () => {
  assertThrows(
    () =>
      renderHal(
        <resource bad={<link rel="self" href="/x" /> as never} />,
      ),
    Error,
    "not a HAL JSX node",
  );
});

Deno.test("null-prototype objects pass JSON validation", () => {
  const safeDict = Object.create(null) as Record<string, unknown>;
  safeDict.k = 1;
  safeDict.label = "ok";
  const result = renderHal(
    <resource id="r">
      <property
        name="meta"
        value={safeDict as unknown as Record<string, never>}
      />
    </resource>,
  );
  assertEquals(result.meta, { k: 1, label: "ok" });
});

Deno.test("<property> rejects _links and _embedded reserved names", () => {
  assertThrows(
    () =>
      renderHal(
        <resource id="r">
          <property name="_links" value={{ self: { href: "/x" } }} />
        </resource>,
      ),
    Error,
    "reserved",
  );
  assertThrows(
    () =>
      renderHal(
        <resource id="r">
          <property name="_embedded" value={{}} />
        </resource>,
      ),
    Error,
    "reserved",
  );
});

Deno.test("<resource> rejects _links and _embedded reserved props", () => {
  assertThrows(
    () => renderHal(<resource _links={{ self: { href: "/x" } } as never} />),
    Error,
    "reserved",
  );
  assertThrows(
    () => renderHal(<resource _embedded={{ item: { id: "x" } } as never} />),
    Error,
    "reserved",
  );
});

Deno.test("HAL string attributes must not be blank", () => {
  assertThrows(
    () =>
      renderHal(
        <resource>
          <link rel=" " href="/x" />
        </resource>,
      ),
    Error,
    "link.rel",
  );
  assertThrows(
    () =>
      renderHal(
        <resource>
          <link rel="self" href=" " />
        </resource>,
      ),
    Error,
    "link.href",
  );
  assertThrows(
    () =>
      renderHal(
        <resource>
          <property name=" " value="x" />
        </resource>,
      ),
    Error,
    "property.name",
  );
});

Deno.test("<link> and <property> reject children", () => {
  assertThrows(
    () =>
      renderHal(
        <resource>
          {hal(
            "link",
            { rel: "self", href: "/x" },
            hal("resource", { id: "ignored" }),
          )}
        </resource>,
      ),
    Error,
    "does not accept children",
  );
  assertThrows(
    () =>
      renderHal(
        <resource>
          {hal(
            "property",
            { name: "x", value: "y" },
            hal("resource", { id: "ignored" }),
          )}
        </resource>,
      ),
    Error,
    "does not accept children",
  );
});

Deno.test("undefined link attributes are omitted", () => {
  const result = renderHal(
    <resource id="r">
      <link rel="self" href="/r" title={undefined} />
    </resource>,
  );
  assertEquals(result._links?.self, { href: "/r" });
});

Deno.test("strict rendering keeps relation values as arrays", () => {
  const result = renderHalStrict(
    <resource id="r">
      <link rel="self" href="/r" />
      <embedded rel="customer">
        <resource id="cus_1" />
      </embedded>
    </resource>,
  );
  assertEquals(result._links?.self, [{ href: "/r" }]);
  assertEquals(result._embedded?.customer, [{ id: "cus_1" }]);
});

Deno.test("<embedded multiple> emits an array even with a single child", () => {
  const result = renderHal(
    <resource id="r">
      <embedded rel="items" multiple>
        <resource id="i1" />
      </embedded>
    </resource>,
  );
  assertEquals(Array.isArray(result._embedded?.items), true);
  assertEquals((result._embedded?.items as { id: string }[])[0]?.id, "i1");
});

Deno.test("<embedded> without multiple keeps single child as bare object (backward compat)", () => {
  const result = renderHal(
    <resource id="r">
      <embedded rel="customer">
        <resource id="cus_1" />
      </embedded>
    </resource>,
  );
  assertEquals(Array.isArray(result._embedded?.customer), false);
  assertEquals((result._embedded?.customer as { id: string }).id, "cus_1");
});

Deno.test("deeply nested HalChild arrays are bounded by MAX_CHILD_DEPTH", () => {
  const cyclic: unknown[] = [];
  cyclic.push(cyclic);
  assertThrows(
    () =>
      renderHal(
        <resource id="r">
          {cyclic as never}
        </resource>,
      ),
    Error,
    "nesting exceeded",
  );
});
