# HAL JSON JSX Prototype

Author HAL JSON with custom TSX and render it to plain JSON. The library lives
in `src/hal/`; everything else under `examples/` exercises it.

JSX is used as a typed resource description language. No React, no Node, no
bundler - just Deno and TypeScript in a light functional style.

## Quick Start

```sh
deno task verify     # typecheck, tests, examples
deno task dev        # start the order-approval HTTP demo on port 8000
```

Open the hosted HAL resource:

```sh
curl -X GET http://localhost:8000/orders/ord_123
```

Advance the workflow:

```sh
curl -X POST http://localhost:8000/orders/ord_123/approve
```

Inspect and execute the higher-level approval workflow case:

```sh
curl -X GET http://localhost:8000/workflows/order-approval/cases/ord_123
curl -X POST http://localhost:8000/workflows/order-approval/cases/ord_123/approve \
  -H 'idempotency-key: demo-approval-1'
```

Reject with a reason:

```sh
curl -X POST http://localhost:8000/orders/ord_123/reject \
  -H 'content-type: application/json' \
  -d '{"reason":"Missing approval details"}'
```

## The Library

`src/hal/` is the HAL rendering library. It has no knowledge of any example - it
just provides:

- `hal` and `Fragment`, the JSX factory and fragment marker.
- `renderHal(node)` to convert a `<resource>` tree into a HAL JSON document.
- `renderHalStrict(node)` for opt-in stable array relation values.
- Reusable functional components: `ResourceMetadata`, `PaginationLinks`,
  `WorkflowDefinition`, `WorkflowCase`, `WorkflowSubjects`, `WorkflowSubject`,
  `WorkflowInvariants`, `WorkflowInvariant`, `WorkflowSagaSteps`,
  `WorkflowSagaStep`, `WorkflowStages`, `WorkflowStage`, `WorkflowStep`,
  `WorkflowExitInvariants` / `WorkflowExitInvariant`, and `KindedProperty`
  (project a discriminated-union value into a single `<property>`).
- `rel`, `href`, `mediaType` smart constructors that return branded values
  (`Rel<R>`, `Href<H>`, `TemplatedHref<Vars, H>`, `MediaType<M>`).
- `createTypedLink(prefix)` returns a wrapper component that requires the
  registered extension props for any rel under `prefix:`.
- `registerLinkExtension(prefix, requiredKeys)` registers the runtime
  enforcement that pairs with the type-level `LinkExtensionRegistry`.
- Types: `HalResource`, `LinkObject`, `JsonValue`, `LinkRel`, brand types above,
  and the declaration-mergeable registries `LinkExtensionRegistry` and
  `HalResourceRegistry`.

### Design

- `<resource>` becomes a HAL resource object.
- `<link rel="..." href="...">` appends to `_links`.
- Repeated link relations become arrays, following HAL conventions.
- The `curies` relation is always serialized as an array, even with a single
  entry, matching the HAL spec recommendation.
- `<embedded rel="...">` wraps child `<resource>` elements into `_embedded`.
- `<property name="..." value={...}>` adds JSON fields when JSX props are too
  awkward.
- `<resource $kind="...">` opts a resource into a registered shape from
  `HalResourceRegistry`. The `$kind` prop is type-only and stripped from
  rendered output, so domain fields named `kind` render normally.
- Boundary validation rejects unsupported elements, missing `rel`/`href`,
  non-resource document roots, non-JSON values, duplicate `self` links, and
  `templated` URIs that contain no `{placeholder}`. It also rejects reserved
  `_links` / `_embedded` resource props, blank HAL strings, and children on
  `<link>` / `<property>`.
- Any link whose rel matches a prefix registered via `registerLinkExtension`
  must carry the declared required keys, regardless of whether the link is built
  via `<link>`, `createTypedLink`, or raw `hal()` calls.
- Functional components are plain pure functions that receive typed props plus
  optional `children`, then return a HAL JSX element or fragment.

### Minimal use

```tsx
import { hal, renderHal } from "./src/hal/mod.ts";
void hal;

const order = renderHal(
  <resource id="ord_123" status="paid">
    <link rel="self" href="/orders/ord_123" />
    <embedded rel="customer">
      <resource id="cus_456" name="Ada Lovelace">
        <link rel="self" href="/customers/cus_456" />
      </resource>
    </embedded>
  </resource>,
);
```

### Reusable components

```tsx
import {
  hal,
  HalComponentProps,
  renderHal,
  ResourceMetadata,
  WorkflowStage,
  WorkflowStages,
  WorkflowStep,
} from "./src/hal/mod.ts";
void hal;

function OrderSummary(
  props: HalComponentProps<{ readonly id: string }>,
): JSX.Element {
  return (
    <resource id={props.id}>
      <ResourceMetadata self={`/orders/${props.id}`} />
      {props.children}
    </resource>
  );
}

const workflow = renderHal(
  <OrderSummary id="ord_123">
    <WorkflowStages rel="workflow:states">
      <WorkflowStage name="submitted" terminal={false}>
        <WorkflowStep
          rel="workflow:approve"
          href="/orders/ord_123/approve"
          method="POST"
          targetState="approved"
        />
      </WorkflowStage>
    </WorkflowStages>
  </OrderSummary>,
);
```

## Examples

### `examples/showcase.tsx`

A standalone TSX that exercises all engine features: curies, templated URIs,
repeated rels, `<property>` for arrays, and embedded resources. Run with
`deno task showcase`.

### `examples/order-approval/`

A worked example of a domain-driven HAL service:

- `domain.ts`, `state-graph.ts`, `machine.ts`, `resource-machines.ts` - pure
  resource state machines. `applyTransition` and the payment/inventory
  transitions are decoupled from JSX rendering.
- `approval-workflow-service.ts` - workflow-as-saga orchestration across order,
  payment, and inventory. It persists saga steps, checks cross-resource
  invariants, handles idempotent approval commands, and compensates successful
  steps in reverse order on failure.
- `workflow-read-model.ts` - derives transition links and workflow catalog data
  from the state graph for rendering.
- `render.tsx` - turns order resources, workflow definitions, and workflow case
  snapshots into HAL resources using the library.
- `service.ts` - application service that owns store/clock usage, persistence,
  and per-order transition locking.
- `cli.tsx` - prints the example workflow document. Run with
  `deno task workflow`.
- `ports/clock.ts`, `ports/order-store.ts` - capability ports the server depends
  on.
- `adapters/in-memory-store.ts`, `adapters/system-clock.ts` - Deno-side
  implementations.
- `server.tsx` - the HTTP handler composed from the workflow service.
- `main.ts` - composition root that starts the server. `deno task dev`.
- `server.test.ts`, `service.test.ts`, `machine.test.ts` - unit and HTTP tests.

The workflow state is a TypeScript tagged union:

```ts
type OrderState =
  | { readonly tag: "draft" }
  | { readonly tag: "submitted"; readonly submittedAt: string }
  | { readonly tag: "approved"; readonly approvedAt: string }
  | {
    readonly tag: "rejected";
    readonly rejectedAt: string;
    readonly reason: string;
  };
```

Routes exposed by `main.ts`:

- `GET /` returns API entry links.
- `GET /orders/ord_123` returns the current order workflow resource.
- `POST /orders/ord_123/approve` advances from `submitted` to `approved`.
- `POST /orders/ord_123/reject` advances from `submitted` to `rejected`.
- `GET /workflows/order-approval` returns the workflow definition.
- `GET /workflows/order-approval/cases/ord_123` returns the cross-resource
  workflow case, subjects, invariants, and saga step state.
- `POST /workflows/order-approval/cases/ord_123/approve` runs the approval saga
  across order, payment, and inventory.

## Project Layout

```text
.
├── deno.json
├── deno.lock
├── examples/
│   ├── showcase.tsx
│   └── order-approval/
│       ├── adapters/
│       │   ├── in-memory-inventory-store.ts
│       │   ├── in-memory-payment-store.ts
│       │   ├── in-memory-store.ts
│       │   ├── in-memory-workflow-case-store.ts
│       │   └── system-clock.ts
│       ├── ports/
│       │   ├── clock.ts
│       │   ├── inventory-store.ts
│       │   ├── payment-store.ts
│       │   ├── order-store.ts
│       │   └── workflow-case-store.ts
│       ├── approval-workflow-service.test.ts
│       ├── approval-workflow-service.ts
│       ├── cli.tsx
│       ├── domain.ts
│       ├── fixtures.ts
│       ├── machine.test.ts
│       ├── machine.ts
│       ├── main.ts
│       ├── render.tsx
│       ├── resource-machines.ts
│       ├── server.test.ts
│       ├── server.tsx
│       ├── service.test.ts
│       ├── service.ts
│       ├── state-graph.ts
│       └── workflow-read-model.ts
└── src/
    ├── hal/
    │   ├── brands.ts
    │   ├── components.test.tsx
    │   ├── components.ts
    │   ├── hal-jsx-types.test.tsx
    │   ├── hal-jsx.test.tsx
    │   ├── hal-jsx.ts
    │   ├── mod.ts
    │   └── types.ts
    └── workflow/
        ├── mod.ts
        ├── saga.test.ts
        ├── saga.ts
        └── types.ts
```

`src/` is the library and depends on nothing in `examples/`.
`examples/order-approval/` is a self-contained demo.

## Tasks

```sh
deno task dev        # start the order-approval HTTP server on port 8000
deno task check      # typecheck every file
deno task test       # run all 85 tests
deno task showcase   # print the HAL feature showcase document
deno task workflow   # print the order-approval workflow document
deno task verify     # fmt check + lint + check + test + showcase + workflow
```

## Style

The codebase follows light functional TypeScript:

- Pure functions and `readonly` data; no classes.
- Tagged unions for state (`OrderState`, `TransitionResult`,
  `CommandParseResult`) with exhaustive `switch` matching via `assertNever`.
- Capability ports passed into the application service, adapters injected at the
  composition root (`examples/order-approval/main.ts`).
- `unknown` at boundaries with narrowing, never `any`.
- Engine validation errors are programmer errors at authoring time and throw
  with explicit messages - the only place exceptions surface, contained by the
  engine's API.
