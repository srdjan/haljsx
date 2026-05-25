import { Fragment, hal, registerLinkExtension } from "./hal-jsx.ts";
import type {
  HalChild,
  HalComponentProps,
  HalElement,
  HalNode,
  HrefValue,
  JsonObject,
  JsonValue,
  LinkRel,
  Rel,
} from "./types.ts";

declare module "./types.ts" {
  interface HalResourceRegistry {
    readonly "workflow-case": {
      readonly status: string;
    };
    readonly "workflow-subject": {
      readonly resourceKind: string;
      readonly state?: JsonValue;
    };
    readonly "workflow-invariant": {
      readonly scope: "resource" | "cross-resource" | "saga";
      readonly satisfied: boolean;
      readonly detail?: string;
    };
    readonly "workflow-saga-step": {
      readonly status: string;
      readonly detail?: string;
      readonly startedAt?: string;
      readonly completedAt?: string;
      readonly failedAt?: string;
      readonly compensatedAt?: string;
    };
    readonly "workflow-state": {
      readonly terminal: boolean;
    };
    readonly "workflow-exit-invariant": {
      readonly description?: string;
      readonly satisfied?: boolean;
    };
  }
}

registerLinkExtension("workflow", ["method", "targetState"]);

export type ResourceMetadataProps = {
  readonly self?: HrefValue;
  readonly describes?: HrefValue;
  readonly profile?: HrefValue;
  readonly title?: string;
  readonly properties?: JsonObject;
};

export function ResourceMetadata(props: ResourceMetadataProps): HalElement {
  return hal(
    Fragment,
    null,
    linkOrNull("self", props.self),
    linkOrNull("describes", props.describes),
    linkOrNull("profile", props.profile),
    props.title === undefined
      ? null
      : hal("property", { name: "title", value: props.title }),
    ...propertyNodes(props.properties),
  );
}

export type PaginationLinksProps = {
  readonly self?: HrefValue;
  readonly first?: HrefValue;
  readonly prev?: HrefValue;
  readonly next?: HrefValue;
  readonly last?: HrefValue;
};

export function PaginationLinks(props: PaginationLinksProps): HalElement {
  return hal(
    Fragment,
    null,
    linkOrNull("self", props.self),
    linkOrNull("first", props.first),
    linkOrNull("prev", props.prev),
    linkOrNull("next", props.next),
    linkOrNull("last", props.last),
  );
}

export type WorkflowDefinitionProps = HalComponentProps<{
  readonly id: string;
  readonly name?: string;
}>;

export function WorkflowDefinition(
  props: WorkflowDefinitionProps,
): HalElement {
  return hal(
    "resource",
    props.name === undefined
      ? { id: props.id }
      : { id: props.id, name: props.name },
    ...componentChildren(props.children),
  );
}

export type WorkflowCaseProps = HalComponentProps<{
  readonly id: string;
  readonly status: string;
  readonly name?: string;
}>;

export function WorkflowCase(props: WorkflowCaseProps): HalElement {
  return hal(
    "resource",
    {
      $kind: "workflow-case",
      id: props.id,
      status: props.status,
      ...(props.name === undefined ? {} : { name: props.name }),
    },
    ...componentChildren(props.children),
  );
}

export type WorkflowSubjectsProps = HalComponentProps<{
  readonly rel?: `workflow:${string}`;
}>;

export function WorkflowSubjects(props: WorkflowSubjectsProps): HalElement {
  const entries = flattenNodes(props.children);
  if (entries.length === 0) {
    return hal(Fragment, null);
  }
  return hal(
    "embedded",
    { rel: props.rel ?? "workflow:subjects", multiple: true },
    ...entries,
  );
}

export type WorkflowSubjectProps = HalComponentProps<{
  readonly id: string;
  readonly resourceKind: string;
  readonly href?: HrefValue;
  readonly state?: JsonValue;
}>;

export function WorkflowSubject(props: WorkflowSubjectProps): HalElement {
  return hal(
    "resource",
    {
      $kind: "workflow-subject",
      id: props.id,
      resourceKind: props.resourceKind,
      ...(props.state === undefined ? {} : { state: props.state }),
    },
    linkOrNull("self", props.href),
    ...componentChildren(props.children),
  );
}

export type WorkflowStagesProps = HalComponentProps<{
  readonly rel?: `workflow:${string}`;
}>;

export function WorkflowStages(props: WorkflowStagesProps): HalElement {
  const entries = flattenNodes(props.children);
  if (entries.length === 0) {
    return hal(Fragment, null);
  }
  return hal(
    "embedded",
    { rel: props.rel ?? "workflow:stages", multiple: true },
    ...entries,
  );
}

export type WorkflowStageProps = HalComponentProps<{
  readonly name: string;
  readonly terminal: boolean;
}>;

export function WorkflowStage(props: WorkflowStageProps): HalElement {
  return hal(
    "resource",
    {
      $kind: "workflow-state",
      name: props.name,
      terminal: props.terminal,
    },
    ...componentChildren(props.children),
  );
}

export type WorkflowLinkMethod =
  | "GET"
  | "POST"
  | "PUT"
  | "PATCH"
  | "DELETE";

export type WorkflowStepRel = `workflow:${string}` | Rel<`workflow:${string}`>;

export type WorkflowStepProps<TargetState extends string = string> = {
  readonly rel: WorkflowStepRel;
  readonly href: HrefValue;
  readonly method: WorkflowLinkMethod;
  readonly targetState: TargetState;
  readonly title?: string;
  readonly templated?: boolean;
};

export function WorkflowStep<TargetState extends string = string>(
  props: WorkflowStepProps<TargetState>,
): HalElement {
  return hal("link", {
    rel: props.rel,
    href: props.href,
    method: props.method,
    targetState: props.targetState,
    ...(props.title === undefined ? {} : { title: props.title }),
    ...(props.templated === undefined ? {} : { templated: props.templated }),
  });
}

export type WorkflowInvariantsProps = HalComponentProps<{
  readonly rel?: `workflow:${string}`;
}>;

export function WorkflowInvariants(
  props: WorkflowInvariantsProps,
): HalElement {
  const entries = flattenNodes(props.children);
  if (entries.length === 0) {
    return hal(Fragment, null);
  }
  return hal(
    "embedded",
    { rel: props.rel ?? "workflow:invariants", multiple: true },
    ...entries,
  );
}

export type WorkflowInvariantProps = HalComponentProps<{
  readonly name: string;
  readonly scope: "resource" | "cross-resource" | "saga";
  readonly satisfied: boolean;
  readonly detail?: string;
}>;

export function WorkflowInvariant(
  props: WorkflowInvariantProps,
): HalElement {
  return hal(
    "resource",
    {
      $kind: "workflow-invariant",
      name: props.name,
      scope: props.scope,
      satisfied: props.satisfied,
      ...(props.detail === undefined ? {} : { detail: props.detail }),
    },
    ...componentChildren(props.children),
  );
}

export type WorkflowSagaStepsProps = HalComponentProps<{
  readonly rel?: `workflow:${string}`;
}>;

export function WorkflowSagaSteps(
  props: WorkflowSagaStepsProps,
): HalElement {
  const entries = flattenNodes(props.children);
  if (entries.length === 0) {
    return hal(Fragment, null);
  }
  return hal(
    "embedded",
    { rel: props.rel ?? "workflow:saga-steps", multiple: true },
    ...entries,
  );
}

export type WorkflowSagaStepProps = HalComponentProps<{
  readonly name: string;
  readonly status: string;
  readonly detail?: string;
  readonly startedAt?: string;
  readonly completedAt?: string;
  readonly failedAt?: string;
  readonly compensatedAt?: string;
}>;

export function WorkflowSagaStep(
  props: WorkflowSagaStepProps,
): HalElement {
  return hal(
    "resource",
    {
      $kind: "workflow-saga-step",
      name: props.name,
      status: props.status,
      ...(props.detail === undefined ? {} : { detail: props.detail }),
      ...(props.startedAt === undefined ? {} : { startedAt: props.startedAt }),
      ...(props.completedAt === undefined
        ? {}
        : { completedAt: props.completedAt }),
      ...(props.failedAt === undefined ? {} : { failedAt: props.failedAt }),
      ...(props.compensatedAt === undefined
        ? {}
        : { compensatedAt: props.compensatedAt }),
    },
    ...componentChildren(props.children),
  );
}

export type WorkflowExitInvariantsProps = HalComponentProps<{
  readonly rel?: `workflow:${string}`;
}>;

export function WorkflowExitInvariants(
  props: WorkflowExitInvariantsProps,
): HalElement {
  const entries = flattenNodes(props.children);
  if (entries.length === 0) {
    return hal(Fragment, null);
  }
  return hal(
    "embedded",
    { rel: props.rel ?? "workflow:exit-invariants", multiple: true },
    ...entries,
  );
}

export type WorkflowExitInvariantProps = HalComponentProps<{
  readonly name: string;
  readonly description?: string;
  readonly satisfied?: boolean;
}>;

/**
 * Renders one exit-invariant resource. Must be a child of
 * `<WorkflowExitInvariants>` - the engine throws "Nested <resource> must be
 * wrapped in <embedded rel='...'>" if you place it directly under `<resource>`.
 */
export function WorkflowExitInvariant(
  props: WorkflowExitInvariantProps,
): HalElement {
  return hal(
    "resource",
    {
      $kind: "workflow-exit-invariant",
      name: props.name,
      ...(props.description === undefined
        ? {}
        : { description: props.description }),
      ...(props.satisfied === undefined ? {} : { satisfied: props.satisfied }),
    },
    ...componentChildren(props.children),
  );
}

export type KindedPropertyProps<T extends { readonly tag: string }> = {
  readonly name: string;
  readonly value: T;
  readonly project: (value: T) => JsonValue;
};

export function KindedProperty<T extends { readonly tag: string }>(
  props: KindedPropertyProps<T>,
): HalElement {
  const value = props.project(props.value);
  if (value === undefined) {
    throw new Error(
      `KindedProperty '${props.name}' projection returned undefined for tag '${props.value.tag}'.`,
    );
  }
  return hal("property", { name: props.name, value });
}

function linkOrNull(rel: LinkRel, href: HrefValue | undefined): HalNode | null {
  return href === undefined ? null : hal("link", { rel, href });
}

function propertyNodes(properties: JsonObject | undefined): readonly HalNode[] {
  if (properties === undefined) {
    return [];
  }

  return Object.entries(properties).map(([name, value]) =>
    hal("property", { name, value })
  );
}

function componentChildren(
  children: HalChild,
): readonly HalChild[] {
  if (children === undefined) {
    return [];
  }
  return Array.isArray(children) ? children : [children];
}

function flattenNodes(children: HalChild): readonly HalNode[] {
  const flattened = hal(Fragment, null, ...componentChildren(children));
  return flattened as readonly HalNode[];
}
