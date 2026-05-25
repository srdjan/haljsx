import type { ApprovalWorkflowCase } from "../domain.ts";
import type { WorkflowCaseStore } from "../ports/workflow-case-store.ts";

export function createInMemoryWorkflowCaseStore(
  seed: readonly ApprovalWorkflowCase[],
): WorkflowCaseStore {
  let cases = new Map(
    seed.map((caseState) => [caseState.id, caseState] as const),
  );

  return {
    get: (id) => Promise.resolve(cases.get(id) ?? null),
    save: (caseState) => {
      cases = new Map(cases).set(caseState.id, caseState);
      return Promise.resolve();
    },
  };
}
