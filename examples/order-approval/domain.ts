import type { TransitionName } from "./state-graph.ts";

export type OrderState =
  | { readonly tag: "draft" }
  | { readonly tag: "submitted"; readonly submittedAt: string }
  | { readonly tag: "approved"; readonly approvedAt: string }
  | {
    readonly tag: "rejected";
    readonly rejectedAt: string;
    readonly reason: string;
  };

export type StateTag = OrderState["tag"];
export type { TransitionName };

export type OrderApproval = {
  readonly id: string;
  readonly total: number;
  readonly currency: string;
  readonly state: OrderState;
};

export type TransitionCommand = {
  readonly name: TransitionName;
  readonly at: string;
  readonly reason?: string;
};

export type Transition = {
  readonly rel: string;
  readonly href: string;
  readonly method: "POST";
  readonly title: string;
  readonly targetState: StateTag;
};

export type TransitionResult =
  | { readonly tag: "transitioned"; readonly order: OrderApproval }
  | {
    readonly tag: "invalid-transition";
    readonly order: OrderApproval;
    readonly command: TransitionCommand;
  };
