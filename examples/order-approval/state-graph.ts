import { registerLinkExtension } from "../../src/hal/mod.ts";
import type { StateTag } from "./domain.ts";

declare module "../../src/hal/types.ts" {
  interface LinkExtensionRegistry {
    readonly workflow: {
      readonly suffix: TransitionName;
      readonly props: {
        readonly method: "POST";
        readonly targetState: StateTag;
      };
    };
  }

  interface HalResourceRegistry {
    readonly "order-approval": {
      readonly workflow: "order-approval";
      readonly state: StateTag;
      readonly total: number;
      readonly currency: string;
    };
    readonly "workflow-state": {
      readonly terminal: boolean;
    };
  }
}

registerLinkExtension("workflow", ["method", "targetState"]);

type TransitionDefinition = {
  readonly to: StateTag;
  readonly title: string;
};

type StateDefinition = {
  readonly terminal: boolean;
  readonly transitions: Readonly<Record<string, TransitionDefinition>>;
};

export const orderStateGraph = {
  draft: {
    terminal: false,
    transitions: {
      submit: { to: "submitted", title: "Submit order for approval" },
    },
  },
  submitted: {
    terminal: false,
    transitions: {
      approve: { to: "approved", title: "Approve order" },
      reject: { to: "rejected", title: "Reject order" },
    },
  },
  approved: { terminal: true, transitions: {} },
  rejected: { terminal: true, transitions: {} },
} as const satisfies Record<StateTag, StateDefinition>;

export type OrderStateGraph = typeof orderStateGraph;

type TransitionsOf<S extends keyof OrderStateGraph> =
  keyof OrderStateGraph[S]["transitions"];
export type TransitionName =
  & { [S in StateTag]: TransitionsOf<S> }[StateTag]
  & string;

const collectTransitionNames = (): readonly TransitionName[] => {
  const seen = new Set<TransitionName>();
  for (const entry of Object.values(orderStateGraph)) {
    for (
      const name of Object.keys(entry.transitions) as readonly TransitionName[]
    ) {
      seen.add(name);
    }
  }
  return [...seen];
};

export const allTransitionNames: readonly TransitionName[] =
  collectTransitionNames();

export function isTransitionName(value: string): value is TransitionName {
  return (allTransitionNames as readonly string[]).includes(value);
}
