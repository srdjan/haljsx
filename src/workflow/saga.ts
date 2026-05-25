import type {
  ExecuteSagaResult,
  SagaCase,
  SagaClock,
  SagaStep,
  SagaStepOutcome,
  SagaStepRecord,
  SagaStepStatus,
  SagaStore,
} from "./types.ts";

export type ExecuteSagaCaps<Case extends SagaCase> = {
  readonly clock: SagaClock;
  readonly store: SagaStore<Case>;
};

export async function executeSaga<
  Context,
  Name extends string,
  Case extends SagaCase<Name>,
>(
  caps: ExecuteSagaCaps<Case>,
  initialCase: Case,
  initialContext: Context,
  steps: readonly SagaStep<Context, Name>[],
): Promise<ExecuteSagaResult<Case, Context>> {
  const terminal = terminalResultForCase(initialCase, initialContext);
  if (terminal !== null) {
    return terminal;
  }

  if (
    initialCase.status === "compensating" ||
    initialCase.steps.some((step) =>
      step.status === "running" || step.status === "compensating"
    )
  ) {
    throw new Error(
      `Cannot resume saga '${initialCase.id}': case or step left in '${initialCase.status}' state; manual intervention required.`,
    );
  }

  let caseState = markCase(initialCase, "running");
  let context = initialContext;
  await caps.store.save(caseState);

  for (const step of steps) {
    const current = stepRecord(caseState, step.name);
    if (current !== undefined && isTerminalStepStatus(current.status)) {
      continue;
    }

    caseState = upsertStep(caseState, {
      name: step.name,
      status: "running",
      startedAt: caps.clock.nowIso(),
    });
    await caps.store.save(caseState);

    const outcome = await captureStep(context, () => step.run(context));
    context = outcome.context;

    if (outcome.tag === "ok") {
      caseState = upsertStep(caseState, {
        ...withoutDetail(stepRecordOrDefault(caseState, step.name)),
        status: "succeeded",
        completedAt: caps.clock.nowIso(),
      });
      await caps.store.save(caseState);
      continue;
    }

    caseState = upsertStep(caseState, {
      ...stepRecordOrDefault(caseState, step.name),
      status: "failed",
      failedAt: caps.clock.nowIso(),
      detail: outcome.detail,
    });
    await caps.store.save(caseState);

    const compensated = await compensateSucceededSteps(
      caps,
      caseState,
      context,
      steps,
    );
    if (compensated.tag === "compensation-failed") {
      return compensated;
    }

    return {
      tag: "compensated",
      caseState: compensated.caseState,
      context: compensated.context,
      detail: outcome.detail,
    };
  }

  caseState = markCase(caseState, "completed");
  await caps.store.save(caseState);
  return { tag: "completed", caseState, context };
}

function terminalResultForCase<
  Context,
  Name extends string,
  Case extends SagaCase<Name>,
>(
  caseState: Case,
  context: Context,
): ExecuteSagaResult<Case, Context> | null {
  switch (caseState.status) {
    case "completed":
      return { tag: "completed", caseState, context };
    case "compensated":
      return {
        tag: "compensated",
        caseState,
        context,
        detail: lastFailureDetail(caseState) ??
          "Saga previously compensated; no new attempt was made.",
      };
    case "failed":
      return {
        tag: "compensation-failed",
        caseState,
        context,
        detail: lastFailureDetail(caseState) ??
          "Saga previously failed; no new attempt was made.",
      };
    default:
      return null;
  }
}

function lastFailureDetail<Name extends string, Case extends SagaCase<Name>>(
  caseState: Case,
): string | undefined {
  for (let index = caseState.steps.length - 1; index >= 0; index -= 1) {
    const step = caseState.steps[index];
    if (step !== undefined && step.detail !== undefined) {
      return step.detail;
    }
  }
  return undefined;
}

function markCase<Name extends string, Case extends SagaCase<Name>>(
  caseState: Case,
  status: Case["status"],
): Case {
  return { ...caseState, status };
}

async function compensateSucceededSteps<
  Context,
  Name extends string,
  Case extends SagaCase<Name>,
>(
  caps: ExecuteSagaCaps<Case>,
  caseState: Case,
  context: Context,
  steps: readonly SagaStep<Context, Name>[],
): Promise<
  | {
    readonly tag: "compensated";
    readonly caseState: Case;
    readonly context: Context;
  }
  | {
    readonly tag: "compensation-failed";
    readonly caseState: Case;
    readonly context: Context;
    readonly detail: string;
  }
> {
  let nextCase = markCase(caseState, "compensating");
  let nextContext = context;
  await caps.store.save(nextCase);

  const completed = steps.filter((step) =>
    stepRecord(nextCase, step.name)?.status === "succeeded"
  ).reverse();

  for (const step of completed) {
    const compensate = step.compensate;
    if (compensate === undefined) {
      continue;
    }

    nextCase = upsertStep(nextCase, {
      ...stepRecordOrDefault(nextCase, step.name),
      status: "compensating",
    });
    await caps.store.save(nextCase);

    const outcome = await captureStep(
      nextContext,
      () => compensate(nextContext),
    );
    nextContext = outcome.context;

    if (outcome.tag === "failed") {
      nextCase = markCase(
        upsertStep(nextCase, {
          ...stepRecordOrDefault(nextCase, step.name),
          status: "failed",
          failedAt: caps.clock.nowIso(),
          detail: outcome.detail,
        }),
        "failed",
      );
      await caps.store.save(nextCase);
      return {
        tag: "compensation-failed",
        caseState: nextCase,
        context: nextContext,
        detail: outcome.detail,
      };
    }

    nextCase = upsertStep(nextCase, {
      ...withoutDetail(stepRecordOrDefault(nextCase, step.name)),
      status: "compensated",
      compensatedAt: caps.clock.nowIso(),
    });
    await caps.store.save(nextCase);
  }

  nextCase = markCase(nextCase, "compensated");
  await caps.store.save(nextCase);
  return { tag: "compensated", caseState: nextCase, context: nextContext };
}

function stepRecord<Name extends string, Case extends SagaCase<Name>>(
  caseState: Case,
  name: Name,
): SagaStepRecord<Name> | undefined {
  return caseState.steps.find((step) => step.name === name);
}

function stepRecordOrDefault<Name extends string, Case extends SagaCase<Name>>(
  caseState: Case,
  name: Name,
): SagaStepRecord<Name> {
  return stepRecord(caseState, name) ?? { name, status: "pending" };
}

function withoutDetail<Name extends string>(
  step: SagaStepRecord<Name>,
): SagaStepRecord<Name> {
  const { detail: _detail, ...rest } = step;
  return rest;
}

function upsertStep<Name extends string, Case extends SagaCase<Name>>(
  caseState: Case,
  step: SagaStepRecord<Name>,
): Case {
  const exists = caseState.steps.some((entry) => entry.name === step.name);
  const steps = exists
    ? caseState.steps.map((entry) => entry.name === step.name ? step : entry)
    : [...caseState.steps, step];
  return { ...caseState, steps };
}

async function captureStep<Context>(
  fallbackContext: Context,
  run: () => Promise<SagaStepOutcome<Context>>,
): Promise<SagaStepOutcome<Context>> {
  try {
    return await run();
  } catch (cause) {
    return {
      tag: "failed",
      context: fallbackContext,
      detail: cause instanceof Error ? cause.message : "Unknown saga failure.",
    };
  }
}

export function createSagaCase<Name extends string>(
  id: string,
  stepNames: readonly Name[],
): SagaCase<Name> {
  return {
    id,
    status: "running",
    steps: stepNames.map((name) => ({ name, status: "pending" })),
  };
}

export function isTerminalStepStatus(status: SagaStepStatus): boolean {
  return status === "succeeded" || status === "compensated" ||
    status === "skipped" || status === "failed";
}
