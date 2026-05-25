import { hal, renderHal } from "../../src/hal/hal-jsx.ts";
import type {
  HalResource,
  JsonObject,
  JsonValue,
} from "../../src/hal/types.ts";
import { assertNever } from "../../src/hal/types.ts";
import type {
  ApprovalWorkflowCommandResult,
  ApprovalWorkflowService,
  GetApprovalWorkflowCaseResult,
} from "./approval-workflow-service.ts";
import type { ApprovalWorkflowSnapshot, TransitionName } from "./domain.ts";
import {
  createApprovalWorkflowCaseResource,
  createOrderWorkflowResource,
  createWorkflowDefinitionResource,
} from "./render.tsx";
import type {
  OrderWorkflowService,
  ServiceTransitionResult,
  TransitionRequest,
} from "./service.ts";
import { isTransitionName } from "./state-graph.ts";

void hal;

export type ServerCaps = {
  readonly service: OrderWorkflowService;
  readonly approvalService?: ApprovalWorkflowService;
};

type CommandParseResult =
  | { readonly tag: "ok"; readonly command: Omit<TransitionRequest, "id"> }
  | { readonly tag: "error"; readonly response: Response };

export type Handler = (request: Request) => Response | Promise<Response>;

export function createHandler(caps: ServerCaps): Handler {
  return (request) => {
    const url = new URL(request.url);
    const orderMatch = /^\/orders\/([^/]+)$/.exec(url.pathname);
    const transitionMatch = /^\/orders\/([^/]+)\/([^/]+)$/.exec(url.pathname);
    const workflowCaseMatch = /^\/workflows\/order-approval\/cases\/([^/]+)$/
      .exec(url.pathname);
    const workflowApproveMatch =
      /^\/workflows\/order-approval\/cases\/([^/]+)\/approve$/.exec(
        url.pathname,
      );

    if (request.method === "GET" && url.pathname === "/") {
      return halJson(createApiRootResource());
    }

    if (
      request.method === "GET" && url.pathname === "/workflows/order-approval"
    ) {
      return halJson(createWorkflowDefinitionResource());
    }

    if (
      request.method === "GET" && workflowCaseMatch?.[1] !== undefined
    ) {
      return getApprovalWorkflowCase(
        caps,
        decodeURIComponent(workflowCaseMatch[1]),
      );
    }

    if (
      request.method === "POST" && workflowApproveMatch?.[1] !== undefined
    ) {
      return postApprovalWorkflowCase(
        caps,
        request,
        decodeURIComponent(workflowApproveMatch[1]),
      );
    }

    if (workflowApproveMatch?.[1] !== undefined && request.method !== "POST") {
      return problem(
        405,
        "Method not allowed",
        `Workflow approval routes accept POST only (got ${request.method}).`,
      );
    }

    if (workflowCaseMatch?.[1] !== undefined && request.method !== "GET") {
      return problem(
        405,
        "Method not allowed",
        `Workflow case resources accept GET only (got ${request.method}).`,
      );
    }

    if (request.method === "GET" && orderMatch?.[1] !== undefined) {
      return getOrder(caps, decodeURIComponent(orderMatch[1]));
    }

    if (
      transitionMatch?.[1] !== undefined && transitionMatch[2] !== undefined
    ) {
      if (request.method !== "POST") {
        return problem(
          405,
          "Method not allowed",
          `Transition routes accept POST only (got ${request.method}).`,
        );
      }
      const transitionName = transitionMatch[2];
      if (!isTransitionName(transitionName)) {
        return problem(
          404,
          "Unknown transition",
          `'${transitionName}' is not a known workflow transition.`,
        );
      }
      const id = decodeURIComponent(transitionMatch[1]);
      return postTransition(caps, request, id, transitionName);
    }

    if (orderMatch?.[1] !== undefined && request.method !== "GET") {
      return problem(
        405,
        "Method not allowed",
        `Order resource accepts GET only (got ${request.method}).`,
      );
    }

    return problem(
      404,
      "Not found",
      `No route matches ${request.method} ${url.pathname}.`,
    );
  };
}

async function getOrder(caps: ServerCaps, id: string): Promise<Response> {
  const result = await caps.service.getOrder(id);

  if (result.tag === "order-not-found") {
    return problem(
      404,
      "Order not found",
      `Order ${result.id} does not exist.`,
    );
  }

  return halJson(createOrderWorkflowResource(result.order));
}

async function getApprovalWorkflowCase(
  caps: ServerCaps,
  id: string,
): Promise<Response> {
  if (caps.approvalService === undefined) {
    return problem(
      503,
      "Workflow service unavailable",
      "Approval workflow case routes are not configured.",
    );
  }

  return respondToGetApprovalWorkflowCase(
    await caps.approvalService.getCase(id),
  );
}

async function postApprovalWorkflowCase(
  caps: ServerCaps,
  request: Request,
  id: string,
): Promise<Response> {
  if (caps.approvalService === undefined) {
    return problem(
      503,
      "Workflow service unavailable",
      "Approval workflow case routes are not configured.",
    );
  }

  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.length > 0 && !contentType.includes("application/json")) {
    return problem(
      415,
      "Unsupported media type",
      "Approval commands accept no body or a JSON body only.",
    );
  }

  return respondToApprovalWorkflowCommand(
    await caps.approvalService.approveCase(
      optionalIdempotencyKey(id, request.headers.get("idempotency-key")),
    ),
  );
}

function optionalIdempotencyKey(
  id: string,
  idempotencyKey: string | null,
): { readonly id: string; readonly idempotencyKey?: string } {
  if (idempotencyKey === null) {
    return { id };
  }
  const trimmed = idempotencyKey.trim();
  if (trimmed.length === 0) {
    return { id };
  }
  return { id, idempotencyKey: trimmed };
}

function respondToGetApprovalWorkflowCase(
  result: GetApprovalWorkflowCaseResult,
): Response {
  switch (result.tag) {
    case "found":
      return halJson(createApprovalWorkflowCaseResource(result.snapshot));
    case "workflow-case-not-found":
      return problem(
        404,
        "Workflow case not found",
        `Workflow case ${result.id} does not exist.`,
      );
    case "workflow-resource-not-found":
      return problem(
        404,
        "Workflow resource not found",
        `${result.resource} ${result.id} referenced by the workflow case does not exist.`,
      );
    default:
      return assertNever(result, "workflow case result");
  }
}

function respondToApprovalWorkflowCommand(
  result: ApprovalWorkflowCommandResult,
): Response {
  switch (result.tag) {
    case "completed":
    case "idempotent-replay":
      return halJson(createApprovalWorkflowCaseResource(result.snapshot));
    case "compensated":
      return problem(
        409,
        "Workflow compensated",
        result.detail,
        createWorkflowProblemDetails(result.snapshot),
      );
    case "compensation-failed":
      return problem(
        503,
        "Workflow compensation failed",
        result.detail,
        createWorkflowProblemDetails(result.snapshot),
      );
    case "invariant-failed":
      return problem(
        409,
        "Workflow invariant failed",
        "Approval workflow preconditions are not satisfied.",
        {
          failedInvariants: result.failed.map((invariant) => ({
            name: invariant.name,
            scope: invariant.scope,
            detail: invariant.detail ?? "",
          })),
        },
      );
    case "workflow-case-not-found":
      return problem(
        404,
        "Workflow case not found",
        `Workflow case ${result.id} does not exist.`,
      );
    case "workflow-resource-not-found":
      return problem(
        404,
        "Workflow resource not found",
        `${result.resource} ${result.id} referenced by the workflow case does not exist.`,
      );
    default:
      return assertNever(result, "workflow command result");
  }
}

function createWorkflowProblemDetails(
  snapshot: ApprovalWorkflowSnapshot,
): JsonObject {
  return {
    workflowCaseId: snapshot.caseState.id,
    workflowStatus: snapshot.caseState.status,
  };
}

async function postTransition(
  caps: ServerCaps,
  request: Request,
  id: string,
  name: TransitionName,
): Promise<Response> {
  const parsed = await parseTransitionCommand(request, name);
  if (parsed.tag === "error") {
    return parsed.response;
  }

  return respondToTransition(
    await caps.service.transitionOrder({ id, ...parsed.command }),
  );
}

function respondToTransition(result: ServiceTransitionResult): Response {
  switch (result.tag) {
    case "transitioned":
      return halJson(createOrderWorkflowResource(result.order));
    case "order-not-found":
      return problem(
        404,
        "Order not found",
        `Order ${result.id} does not exist.`,
      );
    case "persistence-failure":
      return problem(
        503,
        "Persistence failure",
        `Failed to save order ${result.id}: ${result.detail}`,
      );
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
): Promise<CommandParseResult> {
  if (name !== "reject") {
    return { tag: "ok", command: { name } };
  }

  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.length > 0 && !contentType.includes("application/json")) {
    return {
      tag: "error",
      response: problem(
        415,
        "Unsupported media type",
        "Reject bodies must be application/json.",
      ),
    };
  }

  if (
    request.body === null || isZeroLength(request.headers.get("content-length"))
  ) {
    return { tag: "ok", command: { name } };
  }

  let raw: string;
  try {
    raw = await request.text();
  } catch (cause) {
    const detail = cause instanceof Error ? cause.message : "Body read failed.";
    return {
      tag: "error",
      response: problem(
        400,
        "Invalid request body",
        `Failed to read request body: ${detail}`,
      ),
    };
  }

  if (raw.length === 0) {
    return { tag: "ok", command: { name } };
  }

  const body = readJsonBody(raw);
  if (body.tag === "error") {
    return body;
  }

  const rawReason = body.value.reason;
  if (rawReason !== undefined && typeof rawReason !== "string") {
    return {
      tag: "error",
      response: problem(
        400,
        "Invalid request body",
        "Optional reject reason must be a string.",
      ),
    };
  }
  if (typeof rawReason === "string" && rawReason.length > 200) {
    return {
      tag: "error",
      response: problem(
        400,
        "Invalid request body",
        "Optional reject reason must be up to 200 characters.",
      ),
    };
  }

  const trimmed = typeof rawReason === "string" ? rawReason.trim() : undefined;
  const reason = trimmed !== undefined && trimmed.length > 0
    ? trimmed
    : undefined;

  return {
    tag: "ok",
    command: { name, ...(reason === undefined ? {} : { reason }) },
  };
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
  | { readonly tag: "error"; readonly response: Response } {
  try {
    const value: unknown = JSON.parse(raw);
    if (isJsonObject(value)) {
      return { tag: "ok", value };
    }

    return {
      tag: "error",
      response: problem(
        400,
        "Invalid request body",
        "JSON body must be an object.",
      ),
    };
  } catch {
    return {
      tag: "error",
      response: problem(
        400,
        "Invalid request body",
        "Request body is not valid JSON.",
      ),
    };
  }
}

function createApiRootResource(): HalResource {
  return renderHal(
    <resource service="hal-json-jsx-prototype">
      <link rel="self" href="/" />
      <link rel="order:example" href="/orders/ord_123" />
      <link rel="describes" href="/workflows/order-approval" />
      <link
        rel="workflow:case"
        href="/workflows/order-approval/cases/ord_123"
        method="GET"
        targetState="running"
      />
    </resource>,
  );
}

function halJson(resource: HalResource, status = 200): Response {
  return json(resource, status, "application/hal+json");
}

function problem(
  status: number,
  title: string,
  detail: string,
  extra: JsonObject = {},
): Response {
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
