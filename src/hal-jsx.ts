export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonObject | readonly JsonValue[];
export type JsonObject = { readonly [key: string]: JsonValue };

export type LinkObject = JsonObject & {
  readonly href: string;
  readonly templated?: boolean;
  readonly type?: string;
  readonly deprecation?: string;
  readonly name?: string;
  readonly profile?: string;
  readonly title?: string;
  readonly hreflang?: string;
};

export type LinkRelationValue = LinkObject | readonly LinkObject[];
export type EmbeddedValue = HalResource | readonly HalResource[];

export type HalResource = JsonObject & {
  readonly _links?: Readonly<Record<string, LinkRelationValue>>;
  readonly _embedded?: Readonly<Record<string, EmbeddedValue>>;
};

type ResourceNode = {
  readonly kind: "resource";
  readonly props: Readonly<Record<string, JsonValue | undefined>>;
  readonly children: readonly HalNode[];
};

type LinkNode = {
  readonly kind: "link";
  readonly rel: string;
  readonly link: LinkObject;
};

type EmbeddedNode = {
  readonly kind: "embedded";
  readonly rel: string;
  readonly children: readonly HalNode[];
};

type PropertyNode = {
  readonly kind: "property";
  readonly name: string;
  readonly value: JsonValue;
};

export type HalNode = ResourceNode | LinkNode | EmbeddedNode | PropertyNode;
type HalChild = HalNode | readonly HalNode[] | false | null | undefined;

type ResourceProps = Readonly<Record<string, JsonValue | undefined>>;
type LinkProps = LinkObject & { readonly rel: string };
type EmbeddedProps = { readonly rel: string };
type PropertyProps = { readonly name: string; readonly value: JsonValue };

export const Fragment = Symbol("hal.fragment");

export function hal(
  type: string | typeof Fragment,
  props: Readonly<Record<string, unknown>> | null,
  ...children: readonly HalChild[]
): HalNode | readonly HalNode[] {
  const compactChildren = children.flatMap(flattenChild);

  if (type === Fragment) {
    return compactChildren;
  }

  switch (type) {
    case "resource":
      return {
        kind: "resource",
        props: cleanProps(props),
        children: compactChildren,
      };
    case "link":
      return toLinkNode(props);
    case "embedded":
      return toEmbeddedNode(props, compactChildren);
    case "property":
      return toPropertyNode(props);
    default:
      throw new Error(`Unsupported HAL JSX element: ${type}`);
  }
}

export function renderHal(node: HalNode | readonly HalNode[]): HalResource {
  if (isHalNodeArray(node)) {
    throw new Error("HAL document root must be a single <resource> element.");
  }

  if (node.kind !== "resource") {
    throw new Error("HAL document root must be a <resource> element.");
  }

  return renderResource(node);
}

function renderResource(node: ResourceNode): HalResource {
  const fields: Record<string, JsonValue> = {};
  const links: Record<string, LinkRelationValue> = {};
  const embedded: Record<string, EmbeddedValue> = {};

  for (const [name, value] of Object.entries(node.props)) {
    if (value !== undefined) {
      assertJsonValue(value, `resource.${name}`);
      fields[name] = value;
    }
  }

  for (const child of node.children) {
    switch (child.kind) {
      case "link":
        links[child.rel] = appendRelation(links[child.rel], child.link);
        break;
      case "embedded":
        embedded[child.rel] = appendEmbedded(
          embedded[child.rel],
          child.children.map(renderEmbeddedChild),
        );
        break;
      case "property":
        assertJsonValue(child.value, `property.${child.name}`);
        fields[child.name] = child.value;
        break;
      case "resource":
        throw new Error("Nested <resource> must be wrapped in <embedded rel=\"...\">.");
      default:
        assertNever(child);
    }
  }

  return {
    ...fields,
    ...(Object.keys(links).length > 0 ? { _links: links } : {}),
    ...(Object.keys(embedded).length > 0 ? { _embedded: embedded } : {}),
  };
}

function renderEmbeddedChild(node: HalNode): HalResource {
  switch (node.kind) {
    case "resource":
      return renderResource(node);
    case "link":
    case "embedded":
    case "property":
      throw new Error("<embedded> children must be <resource> elements.");
    default:
      assertNever(node);
  }
}

function appendRelation(
  current: LinkRelationValue | undefined,
  next: LinkObject,
): LinkRelationValue {
  if (current === undefined) {
    return next;
  }

  return isLinkObjectArray(current) ? [...current, next] : [current, next];
}

function appendEmbedded(
  current: EmbeddedValue | undefined,
  next: readonly HalResource[],
): EmbeddedValue {
  if (current === undefined) {
    return next.length === 1 && next[0] !== undefined ? next[0] : next;
  }

  const currentItems = isHalResourceArray(current) ? current : [current];
  return [...currentItems, ...next];
}

function toLinkNode(props: Readonly<Record<string, unknown>> | null): LinkNode {
  const rel = readString(props, "rel", "link.rel");
  const href = readString(props, "href", "link.href");
  const link = cleanProps(props) as Record<string, JsonValue>;
  delete link.rel;

  return {
    kind: "link",
    rel,
    link: { ...link, href } as LinkObject,
  };
}

function toEmbeddedNode(
  props: Readonly<Record<string, unknown>> | null,
  children: readonly HalNode[],
): EmbeddedNode {
  return {
    kind: "embedded",
    rel: readString(props, "rel", "embedded.rel"),
    children,
  };
}

function toPropertyNode(props: Readonly<Record<string, unknown>> | null): PropertyNode {
  const value = props?.value;
  if (value === undefined) {
    throw new Error("property.value is required.");
  }

  assertJsonValue(value, "property.value");

  return {
    kind: "property",
    name: readString(props, "name", "property.name"),
    value,
  };
}

function cleanProps(
  props: Readonly<Record<string, unknown>> | null,
): Record<string, JsonValue | undefined> {
  const output: Record<string, JsonValue | undefined> = {};

  for (const [name, value] of Object.entries(props ?? {})) {
    if (name !== "children" && name !== "key") {
      assertJsonValue(value, name);
      output[name] = value;
    }
  }

  return output;
}

function flattenChild(child: HalChild): HalNode[] {
  if (child === false || child === null || child === undefined) {
    return [];
  }

  return isHalNodeArray(child) ? child.flatMap(flattenChild) : [child];
}

function readString(
  props: Readonly<Record<string, unknown>> | null,
  name: string,
  label: string,
): string {
  const value = props?.[name];

  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`${label} must be a non-empty string.`);
  }

  return value;
}

function assertJsonValue(value: unknown, label: string): asserts value is JsonValue | undefined {
  if (value === undefined) {
    return;
  }

  if (value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return;
  }

  if (Array.isArray(value)) {
    for (const [index, item] of value.entries()) {
      assertJsonValue(item, `${label}[${index}]`);
    }
    return;
  }

  if (typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    for (const [key, item] of Object.entries(value)) {
      assertJsonValue(item, `${label}.${key}`);
    }
    return;
  }

  throw new Error(`${label} must be JSON-serializable.`);
}

function assertNever(value: never): never {
  throw new Error(`Unhandled HAL node: ${JSON.stringify(value)}`);
}

function isHalNodeArray(value: HalNode | readonly HalNode[] | HalChild): value is readonly HalNode[] {
  return Array.isArray(value);
}

function isLinkObjectArray(value: LinkRelationValue): value is readonly LinkObject[] {
  return Array.isArray(value);
}

function isHalResourceArray(value: EmbeddedValue): value is readonly HalResource[] {
  return Array.isArray(value);
}

declare global {
  namespace JSX {
    type Element = HalNode | readonly HalNode[];

    interface IntrinsicElements {
      readonly resource: ResourceProps;
      readonly link: LinkProps;
      readonly embedded: EmbeddedProps;
      readonly property: PropertyProps;
    }
  }
}
