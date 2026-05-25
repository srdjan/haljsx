import { WorkflowStages, WorkflowStep } from "./components.ts";
import { createTypedLink, hal, href, rel } from "./hal-jsx.ts";
import type { HalComponentProps } from "./types.ts";
void hal;
void rel;
void href;
void createTypedLink;

declare module "./types.ts" {
  interface LinkExtensionRegistry {
    readonly testNs: {
      readonly suffix: "do" | "undo";
      readonly props: {
        readonly tag: "test";
        readonly required: number;
      };
    };
  }
  interface HalResourceRegistry {
    readonly "test-shape": {
      readonly count: number;
    };
  }
}

const TestLink = createTypedLink("testNs");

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

// Brand: href.of rejects strings that contain '{placeholder}'.
// @ts-expect-error href.of rejects templated literals.
href.of("/orders/{id}");

// Brand: href.template rejects strings with no '{placeholder}'.
// @ts-expect-error href.template requires a '{placeholder}'.
href.template("/orders");

// Brand: smart constructors accept the right shape.
const _hrefOk: string = href.of("/orders/123");
const _tmplOk: string = href.template("/orders/{id}");
const _relOk: string = rel.curied("workflow", "approve");
void _hrefOk;
void _tmplOk;
void _relOk;

// Registry: workflow link requires method + targetState via typed wrapper.
TestLink({
  rel: "testNs:do",
  href: href.of("/x"),
  tag: "test",
  required: 1,
});

// @ts-expect-error testNs:* requires `tag` and `required`.
TestLink({
  rel: "testNs:do",
  href: href.of("/x"),
});

TestLink({
  rel: "testNs:do",
  href: href.of("/x"),
  tag: "test",
  required: 1,
  // @ts-expect-error testNs link rejects unregistered fields under the strict wrapper.
  notAllowed: "nope",
});

// Resource kind registry: `$kind="test-shape"` requires `count`.
<resource $kind="test-shape" count={3} />;

// @ts-expect-error $kind="test-shape" requires `count`.
<resource $kind="test-shape" />;

// @ts-expect-error $kind="test-shape" requires count to be a number.
<resource $kind="test-shape" count="three" />;

// @ts-expect-error unknown resource kinds are rejected.
<resource $kind="not-registered" />;

// Resource without $kind keeps open behavior, including a domain field named 'kind'.
<resource id="open" anything={42} kind="pikachu" />;

// @ts-expect-error resource attributes must stay JSON-only; JSX belongs in children.
<resource bad={<link rel="self" href="/" />} />;

// Bounded Suffix: typed wrapper rejects unregistered suffixes.
TestLink({
  // @ts-expect-error testNs allows only "do" or "undo".
  rel: "testNs:teleport",
  href: href.of("/x"),
  tag: "test",
  required: 1,
});

// Brand: href.template rejects empty placeholders.
// @ts-expect-error href.template requires a non-empty placeholder name.
href.template("/x/{}");

function ComponentWithRequiredProps(
  props: { readonly id: string; readonly count?: number },
): JSX.Element {
  return <resource id={props.id} count={props.count ?? 0} />;
}

<ComponentWithRequiredProps id="component" count={2} />;

// @ts-expect-error id is required for custom components.
<ComponentWithRequiredProps />;

// @ts-expect-error count must be a number when provided.
<ComponentWithRequiredProps id="component" count="two" />;

// @ts-expect-error custom components reject undeclared props.
<ComponentWithRequiredProps id="component" extra="nope" />;

function ComponentWithChildren(
  props: HalComponentProps<{ readonly id: string }>,
): JSX.Element {
  return <resource id={props.id}>{props.children}</resource>;
}

<ComponentWithChildren id="parent">
  <link rel="self" href="/parent" />
</ComponentWithChildren>;

<WorkflowStep
  rel="workflow:approve"
  href={href.of("/orders/1/approve")}
  method="POST"
  targetState="approved"
/>;

<WorkflowStep
  // @ts-expect-error workflow step rels must use the workflow CURIE prefix.
  rel="order:approve"
  href={href.of("/orders/1/approve")}
  method="POST"
  targetState="approved"
/>;

<WorkflowStep
  rel="workflow:approve"
  href={href.of("/orders/1/approve")}
  // @ts-expect-error workflow step method is a bounded HTTP method union.
  method="TRACE"
  targetState="approved"
/>;

<WorkflowStages rel="workflow:states">
  <resource id="submitted" />
</WorkflowStages>;

// @ts-expect-error workflow stage collection rels must use the workflow CURIE prefix.
<WorkflowStages rel="states" />;
