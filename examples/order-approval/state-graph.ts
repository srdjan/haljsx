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
} as const;

export type OrderStateGraph = typeof orderStateGraph;
export type StateTag = keyof OrderStateGraph;

type TransitionsOf<S extends StateTag> = keyof OrderStateGraph[S]["transitions"];
export type TransitionName = { [S in StateTag]: TransitionsOf<S> }[StateTag] & string;

const collectTransitionNames = (): readonly TransitionName[] => {
  const seen = new Set<TransitionName>();
  for (const entry of Object.values(orderStateGraph)) {
    for (const name of Object.keys(entry.transitions) as readonly TransitionName[]) {
      seen.add(name);
    }
  }
  return [...seen];
};

export const allTransitionNames: readonly TransitionName[] = collectTransitionNames();

export function isTransitionName(value: string): value is TransitionName {
  return (allTransitionNames as readonly string[]).includes(value);
}
