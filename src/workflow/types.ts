export type SagaCaseStatus =
  | "running"
  | "completed"
  | "failed"
  | "compensating"
  | "compensated";

export type SagaStepStatus =
  | "pending"
  | "running"
  | "succeeded"
  | "failed"
  | "compensating"
  | "compensated"
  | "skipped";

export type SagaStepRecord<Name extends string = string> = {
  readonly name: Name;
  readonly status: SagaStepStatus;
  readonly startedAt?: string;
  readonly completedAt?: string;
  readonly failedAt?: string;
  readonly compensatedAt?: string;
  readonly detail?: string;
};

export type SagaCase<Name extends string = string> = {
  readonly id: string;
  readonly status: SagaCaseStatus;
  readonly steps: readonly SagaStepRecord<Name>[];
};

export type SagaClock = {
  readonly nowIso: () => string;
};

export type SagaStore<Case extends SagaCase> = {
  readonly save: (caseState: Case) => Promise<void>;
};

export type SagaStepOk<Context> = {
  readonly tag: "ok";
  readonly context: Context;
};

export type SagaStepFailed<Context> = {
  readonly tag: "failed";
  readonly context: Context;
  readonly detail: string;
};

export type SagaStepOutcome<Context> =
  | SagaStepOk<Context>
  | SagaStepFailed<Context>;

export type SagaStep<Context, Name extends string> = {
  readonly name: Name;
  readonly run: (context: Context) => Promise<SagaStepOutcome<Context>>;
  readonly compensate?: (
    context: Context,
  ) => Promise<SagaStepOutcome<Context>>;
};

export type ExecuteSagaResult<Case extends SagaCase, Context> =
  | {
    readonly tag: "completed";
    readonly caseState: Case;
    readonly context: Context;
  }
  | {
    readonly tag: "compensated";
    readonly caseState: Case;
    readonly context: Context;
    readonly detail: string;
  }
  | {
    readonly tag: "compensation-failed";
    readonly caseState: Case;
    readonly context: Context;
    readonly detail: string;
  };
