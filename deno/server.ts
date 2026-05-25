import type { HalResource, JsonObject, JsonValue } from "../src/hal-jsx.ts";
import {
  applyTransition,
  createOrderWorkflowResource,
  createWorkflowDefinitionResource,
  type OrderApproval,
  type TransitionCommand,
  type TransitionName,
} from "../src/order-workflow.tsx";

export type OrderStore = {
  readonly get: (id: string) => Promise<OrderApproval | null>;
  readonly save: (order: OrderApproval) => Promise<void>;
};

export type Clock = {
  readonly nowIso: () => string;
};

export type ServerCaps = {
  readonly store: OrderStore;
  readonly clock: Clock;
};

type CommandParseResult =
  | { readonly tag: "ok"; readonly command: TransitionCommand }
  | { readonly tag: "error"; readonly response: Response };

const transitionNames = ["submit", "approve", "reject"] as const;

export const systemClock: Clock = {
  nowIso: () => new Date().toISOString(),
};

export function createInMemoryOrderStore(seed: readonly OrderApproval[]): OrderStore {
  let orders = new Map(seed.map((order) => [order.id, order] as const));

  return {
    get: async (id) => orders.get(id) ?? null,
    save: async (order) => {
      orders = new Map(orders).set(order.id, order);
    },
  };
}

export function createHandler(caps: ServerCaps): (request: Request) => Promise<Response> {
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
      return getOrder(caps, orderMatch[1]);
    }

    if (
      request.method === "POST" &&
      transitionMatch?.[1] !== undefined &&
      transitionMatch[2] !== undefined &&
      isTransitionName(transitionMatch[2])
    ) {
      return postTransition(caps, request, transitionMatch[1], transitionMatch[2]);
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
  const order = await caps.store.get(id);

  if (order === null) {
    return problem(404, "Order not found", `Order ${id} does not exist.`);
  }

  const parsed = await parseTransitionCommand(request, name, caps.clock.nowIso());
  if (parsed.tag === "error") {
    return parsed.response;
  }

  const result = applyTransition(order, parsed.command);
  switch (result.tag) {
    case "transitioned":
      await caps.store.save(result.order);
      return halJson(createOrderWorkflowResource(result.order));
    case "invalid-transition":
      return problem(
        409,
        "Invalid workflow transition",
        `Cannot ${result.command.name} an order in ${result.order.state.tag} state.`,
        { currentState: result.order.state.tag },
      );
    default:
      return assertNever(result);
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

  if (request.body === null) {
    return { tag: "ok", command: { name, at } };
  }

  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    return {
      tag: "error",
      response: problem(415, "Unsupported media type", "Reject bodies must be application/json."),
    };
  }

  const body = await readJsonBody(request);
  if (body.tag === "error") {
    return body;
  }

  const reason = body.value.reason;
  if (reason !== undefined && (typeof reason !== "string" || reason.length > 200)) {
    return {
      tag: "error",
      response: problem(400, "Invalid request body", "Optional reject reason must be a string up to 200 characters."),
    };
  }

  return { tag: "ok", command: { name, at, ...(reason === undefined ? {} : { reason }) } };
}

async function readJsonBody(request: Request): Promise<
  | { readonly tag: "ok"; readonly value: JsonObject }
  | { readonly tag: "error"; readonly response: Response }
> {
  try {
    const value: unknown = await request.json();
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
  return {
    service: "hal-json-jsx-prototype",
    _links: {
      self: { href: "/" },
      "order:example": { href: "/orders/ord_123" },
      "workflow:definition": { href: "/workflows/order-approval" },
    },
  };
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

function isTransitionName(value: string): value is TransitionName {
  return transitionNames.some((name) => name === value);
}

function isJsonObject(value: unknown): value is JsonObject {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function assertNever(value: never): never {
  throw new Error(`Unhandled server result: ${JSON.stringify(value)}`);
}
