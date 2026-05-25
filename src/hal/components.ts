import { Fragment, hal } from "./hal-jsx.ts";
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
    resourceProps({ id: props.id, name: props.name }),
    ...componentChildren(props.children),
  );
}

export type WorkflowStagesProps = HalComponentProps<{
  readonly rel?: `workflow:${string}`;
}>;

export function WorkflowStages(props: WorkflowStagesProps): HalElement {
  return hal(
    "embedded",
    { rel: props.rel ?? "workflow:stages", multiple: true },
    ...componentChildren(props.children),
  );
}

export type WorkflowStageProps = HalComponentProps<{
  readonly name: string;
  readonly terminal: boolean;
}>;

export function WorkflowStage(props: WorkflowStageProps): HalElement {
  return hal(
    "resource",
    { name: props.name, terminal: props.terminal },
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
    title: props.title,
    templated: props.templated,
  });
}

export type WorkflowExitInvariantProps = HalComponentProps<{
  readonly name: string;
  readonly rel?: `workflow:${string}`;
  readonly description?: string;
  readonly satisfied?: boolean;
}>;

export function WorkflowExitInvariant(
  props: WorkflowExitInvariantProps,
): HalElement {
  return hal(
    "embedded",
    { rel: props.rel ?? "workflow:exit-invariants", multiple: true },
    hal(
      "resource",
      resourceProps({
        name: props.name,
        description: props.description,
        satisfied: props.satisfied,
      }),
      ...componentChildren(props.children),
    ),
  );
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

function resourceProps(
  props: Readonly<Record<string, JsonValue | undefined>>,
): Readonly<Record<string, JsonValue>> {
  const out: Record<string, JsonValue> = {};
  for (const [name, value] of Object.entries(props)) {
    if (value !== undefined) {
      out[name] = value;
    }
  }
  return out;
}
