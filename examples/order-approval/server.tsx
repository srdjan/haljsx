import { hal, renderHal } from "../../src/hal/hal-jsx.ts";
import type { HalResource, JsonObject, JsonValue } from "../../src/hal/types.ts";
import { assertNever } from "../../src/hal/types.ts";
import type {
  TransitionCommand,
  TransitionName,
  TransitionResult,
} from "./domain.ts";
import { applyTransition } from "./machine.ts";
import {
  createOrderWorkflowResource,
  createWorkflowDefinitionResource,
} from "./render.tsx";
import { isTransitionName } from "./state-graph.ts";
import type { Clock } from "./ports/clock.ts";
import type { OrderStore } from "./ports/order-store.ts";

void hal;

export type ServerCaps = {
  readonly store: OrderStore;
  readonly clock: Clock;
};

type CommandParseResult =
  | { readonly tag: "ok"; readonly command: TransitionCommand }
  | { readonly tag: "error"; readonly response: Response };

export function createHandler(caps: ServerCaps): (request: Request) => Promise<Response> {
  const transitionLocks = new Map<string, Promise<unknown>>();

  const withOrderLock = <T,>(id: string, fn: () => Promise<T>): Promise<T> => {
    const prev = transitionLocks.get(id) ?? Promise.resolve();
    const next = prev.then(fn, fn);
    transitionLocks.set(id, next.catch(() => undefined));
    return next;
  };

  return async (request) => {
    const url = new URL(request.url);
    const orderMatch = /^\/orders\/([^/]+)$/.exec(url.pathname);
    const transitionMatch = /^\/orders\/([^/]+)\/([^/]+)$/.exec(url.pathname);

    if (request.method === "GET" && url.pathname === "/") {
      return halJson(createApiRootResource());
    }

    if (request.method === "GET" && url.pathname === "/workflows/order-approval") {
      return halJson(createWorkflowDefinitionResource());
    }

    if (request.method === "GET" && orderMatch?.[1] !== undefined) {
      return getOrder(caps, decodeURIComponent(orderMatch[1]));
    }

    if (transitionMatch?.[1] !== undefined && transitionMatch[2] !== undefined) {
      if (request.method !== "POST") {
        return problem(405, "Method not allowed", `Transition routes accept POST only (got ${request.method}).`);
      }
      const transitionName = transitionMatch[2];
      if (!isTransitionName(transitionName)) {
        return problem(404, "Unknown transition", `'${transitionName}' is not a known workflow transition.`);
      }
      const id = decodeURIComponent(transitionMatch[1]);
      return withOrderLock(id, () => postTransition(caps, request, id, transitionName));
    }

    if (orderMatch?.[1] !== undefined && request.method !== "GET") {
      return problem(405, "Method not allowed", `Order resource accepts GET only (got ${request.method}).`);
    }

    return problem(404, "Not found", `No route matches ${request.method} ${url.pathname}.`);
  };
}

async function getOrder(caps: ServerCaps, id: string): Promise<Response> {
  const order = await caps.store.get(id);

  if (order === null) {
    return problem(404, "Order not found", `Order ${id} does not exist.`);
  }

  return halJson(createOrderWorkflowResource(order));
}

async function postTransition(
  caps: ServerCaps,
  request: Request,
  id: string,
  name: TransitionName,
): Promise<Response> {
  const parsed = await parseTransitionCommand(request, name, caps.clock.nowIso());
  if (parsed.tag === "error") {
    return parsed.response;
  }

  const order = await caps.store.get(id);
  if (order === null) {
    return problem(404, "Order not found", `Order ${id} does not exist.`);
  }

  const result = applyTransition(order, parsed.command);
  if (result.tag === "transitioned") {
    try {
      await caps.store.save(result.order);
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : "Unknown persistence error.";
      return problem(503, "Persistence failure", `Failed to save order ${id}: ${detail}`);
    }
  }

  return respondToTransition(result);
}

function respondToTransition(result: TransitionResult): Response {
  switch (result.tag) {
    case "transitioned":
      return halJson(createOrderWorkflowResource(result.order));
    case "invalid-transition":
      return problem(
        409,
        "Invalid workflow transition",
        `Cannot ${result.command.name} an order in ${result.order.state.tag} state.`,
        { currentState: result.order.state.tag },
      );
    default:
      return assertNever(result, "transition result");
  }
}

async function parseTransitionCommand(
  request: Request,
  name: TransitionName,
  at: string,
): Promise<CommandParseResult> {
  if (name !== "reject") {
    return { tag: "ok", command: { name, at } };
  }

  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.length > 0 && !contentType.includes("application/json")) {
    return {
      tag: "error",
      response: problem(415, "Unsupported media type", "Reject bodies must be application/json."),
    };
  }

  if (request.body === null || isZeroLength(request.headers.get("content-length"))) {
    return { tag: "ok", command: { name, at } };
  }

  let raw: string;
  try {
    raw = await request.text();
  } catch (cause) {
    const detail = cause instanceof Error ? cause.message : "Body read failed.";
    return {
      tag: "error",
      response: problem(400, "Invalid request body", `Failed to read request body: ${detail}`),
    };
  }

  if (raw.length === 0) {
    return { tag: "ok", command: { name, at } };
  }

  const body = readJsonBody(raw);
  if (body.tag === "error") {
    return body;
  }

  const rawReason = body.value.reason;
  if (rawReason !== undefined && typeof rawReason !== "string") {
    return {
      tag: "error",
      response: problem(400, "Invalid request body", "Optional reject reason must be a string."),
    };
  }
  if (typeof rawReason === "string" && rawReason.length > 200) {
    return {
      tag: "error",
      response: problem(400, "Invalid request body", "Optional reject reason must be up to 200 characters."),
    };
  }

  const trimmed = typeof rawReason === "string" ? rawReason.trim() : undefined;
  const reason = trimmed !== undefined && trimmed.length > 0 ? trimmed : undefined;

  return { tag: "ok", command: { name, at, ...(reason === undefined ? {} : { reason }) } };
}

function isZeroLength(headerValue: string | null): boolean {
  if (headerValue === null) {
    return false;
  }
  const trimmed = headerValue.trim();
  if (trimmed.length === 0) {
    return false;
  }
  const n = Number.parseInt(trimmed, 10);
  return Number.isFinite(n) && n === 0;
}

function readJsonBody(raw: string):
  | { readonly tag: "ok"; readonly value: JsonObject }
  | { readonly tag: "error"; readonly response: Response }
{
  try {
    const value: unknown = JSON.parse(raw);
    if (isJsonObject(value)) {
      return { tag: "ok", value };
    }

    return {
      tag: "error",
      response: problem(400, "Invalid request body", "JSON body must be an object."),
    };
  } catch {
    return {
      tag: "error",
      response: problem(400, "Invalid request body", "Request body is not valid JSON."),
    };
  }
}

function createApiRootResource(): HalResource {
  return renderHal(
    <resource service="hal-json-jsx-prototype">
      <link rel="self" href="/" />
      <link rel="order:example" href="/orders/ord_123" />
      <link rel="workflow:definition" href="/workflows/order-approval" />
    </resource>,
  );
}

function halJson(resource: HalResource, status = 200): Response {
  return json(resource, status, "application/hal+json");
}

function problem(status: number, title: string, detail: string, extra: JsonObject = {}): Response {
  return json(
    {
      type: "about:blank",
      title,
      status,
      detail,
      ...extra,
    },
    status,
    "application/problem+json",
  );
}

function json(value: JsonValue, status: number, contentType: string): Response {
  return new Response(JSON.stringify(value, null, 2), {
    status,
    headers: {
      "content-type": `${contentType}; charset=utf-8`,
    },
  });
}

function isJsonObject(value: unknown): value is JsonObject {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
