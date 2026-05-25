import type { ApprovalWorkflowCase } from "../domain.ts";

export type WorkflowCaseStore = {
  readonly get: (id: string) => Promise<ApprovalWorkflowCase | null>;
  readonly save: (caseState: ApprovalWorkflowCase) => Promise<void>;
};
