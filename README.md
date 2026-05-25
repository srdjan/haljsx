# HAL JSON JSX Prototype

Author HAL JSON with custom TSX, render it to plain JSON, and serve a small order approval workflow with Deno.

The project uses JSX as a typed resource description language. It does not use React.

## Quick Start

```sh
npm install
npm run check
npm run deno:dev
```

Open the hosted HAL resource:

```sh
curl -i http://localhost:8000/orders/ord_123
```

Advance the workflow:

```sh
curl -i -X POST http://localhost:8000/orders/ord_123/approve
```

For rejection with a reason:

```sh
curl -i -X POST http://localhost:8000/orders/ord_123/reject \
  -H 'content-type: application/json' \
  -d '{"reason":"Missing approval details"}'
```

## Design

- `<resource>` becomes a HAL resource object.
- `<link rel="..." href="...">` appends to `_links`.
- Repeated link relations become arrays, following HAL conventions.
- `<embedded rel="...">` wraps child `<resource>` elements into `_embedded`.
- `<property name="..." value={...}>` adds JSON fields when JSX props are too awkward.
- Boundary validation rejects unsupported elements, missing `rel`/`href`, non-resource document roots, and non-JSON values.

Minimal TSX example:

```tsx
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

## Workflow Example

`src/order-workflow.tsx` contains the pure workflow model. `src/workflow.tsx` prints the example HAL resource.

- Current state is regular resource data, for example `"state": "submitted"`.
- Allowed transitions are HAL links such as `workflow:approve`.
- The complete state catalog is embedded under `workflow:states`.
- Terminal states expose no transition links.

The workflow state is a TypeScript tagged union:

```ts
type OrderState =
  | { readonly tag: "draft" }
  | { readonly tag: "submitted"; readonly submittedAt: string }
  | { readonly tag: "approved"; readonly approvedAt: string }
  | { readonly tag: "rejected"; readonly rejectedAt: string; readonly reason: string };
```

## Deno HTTP Server

The end-to-end server lives in `deno/server.ts` with `deno/main.ts` as the composition root.

Routes:

- `GET /` returns API entry links.
- `GET /orders/ord_123` returns the current order workflow resource.
- `POST /orders/ord_123/approve` advances the order from `submitted` to `approved`.
- `POST /orders/ord_123/reject` advances the order from `submitted` to `rejected`.
- `GET /workflows/order-approval` returns the workflow definition.

The server uses an injected in-memory store and clock:

- `createHandler(caps)` builds the HTTP handler.
- `createInMemoryOrderStore(seed)` stores orders for the demo.
- `systemClock` provides ISO timestamps at the HTTP edge.

Run the server:

```sh
npm run deno:dev
curl -i http://localhost:8000/orders/ord_123
curl -i -X POST http://localhost:8000/orders/ord_123/approve
```

## Project Layout

```text
.
├── deno.json
├── deno/
│   ├── main.ts
│   ├── server.ts
│   └── server_test.ts
├── package.json
├── src/
│   ├── example.tsx
│   ├── hal-jsx.test.tsx
│   ├── hal-jsx.ts
│   ├── order-workflow.tsx
│   └── workflow.tsx
└── tsconfig.json
```

## Commands

```sh
npm run check       # Typecheck, run Node tests/examples, run Deno checks/tests
npm test            # Run the HAL JSX unit tests
npm run workflow    # Print the order workflow HAL JSON
npm run deno:check  # Deno typecheck
npm run deno:test   # Deno handler test
npm run deno:dev    # Start the HTTP server on port 8000
```

## Assumptions

- This prototype focuses on HAL document authoring with a small HTTP adapter to prove the workflow end to end.
- JSX is used as a typed authoring DSL; rendering produces plain JSON.
- The implementation keeps side effects at the edge: examples print output, and the Deno composition root starts the server.
- The HTTP server keeps data in memory. Restarting it resets the sample order.

## Verify

```sh
npm install
npm run check
npm run workflow
npm run deno:test
```

## Zip Contents

The distributable zip should include source, config, docs, and lockfiles. It should exclude `node_modules/`, build outputs, coverage output, and the zip file itself.
