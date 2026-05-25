import {
  assertNever,
  type EmbeddedNode,
  type EmbeddedValue,
  type HalChild,
  type HalNode,
  type HalResource,
  type JsonValue,
  type LinkNode,
  type LinkObject,
  type LinkRelationValue,
  type PropertyNode,
  type ResourceNode,
} from "./types.ts";

export type * from "./types.ts";

export const Fragment = Symbol("hal.fragment");

const RELS_ALWAYS_ARRAY = new Set(["curies"]);
const RESERVED_PROPERTY_NAMES = new Set(["_links", "_embedded"]);
const TEMPLATE_PLACEHOLDER = /\{[^}]+\}/;
const MAX_CHILD_DEPTH = 64;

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
  const linkRels = new Set<string>();

  for (const [name, value] of Object.entries(node.props)) {
    if (value !== undefined) {
      assertJsonValue(value, `resource.${name}`);
      fields[name] = value;
    }
  }

  for (const child of node.children) {
    switch (child.kind) {
      case "link":
        if (child.rel === "self" && linkRels.has("self")) {
          throw new Error("Duplicate 'self' link on resource - HAL self relation must be unique.");
        }
        linkRels.add(child.rel);
        links[child.rel] = appendRelation(child.rel, links[child.rel], child.link);
        break;
      case "embedded":
        embedded[child.rel] = appendEmbedded(
          embedded[child.rel],
          child.children.map(renderEmbeddedChild),
          child.multiple,
        );
        break;
      case "property":
        assertJsonValue(child.value, `property.${child.name}`);
        fields[child.name] = child.value;
        break;
      case "resource":
        throw new Error("Nested <resource> must be wrapped in <embedded rel=\"...\">.");
      default:
        assertNever(child, "HAL node");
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
      throw new Error(`<embedded> children must be <resource> elements (got <${node.kind}>).`);
    default:
      assertNever(node, "HAL node");
  }
}

function appendRelation(
  rel: string,
  current: LinkRelationValue | undefined,
  next: LinkObject,
): LinkRelationValue {
  if (current === undefined) {
    return RELS_ALWAYS_ARRAY.has(rel) ? [next] : next;
  }

  return isLinkObjectArray(current) ? [...current, next] : [current, next];
}

function appendEmbedded(
  current: EmbeddedValue | undefined,
  next: readonly HalResource[],
  multiple: boolean,
): EmbeddedValue {
  if (current === undefined) {
    if (multiple) {
      return next;
    }
    return next.length === 1 && next[0] !== undefined ? next[0] : next;
  }

  const currentItems = isHalResourceArray(current) ? current : [current];
  return [...currentItems, ...next];
}

function toLinkNode(props: Readonly<Record<string, unknown>> | null): LinkNode {
  const rel = readString(props, "rel", "link.rel");
  const href = readString(props, "href", "link.href");
  const templated = props?.templated === true;

  if (templated && !TEMPLATE_PLACEHOLDER.test(href)) {
    throw new Error(`link.href '${href}' is marked templated but contains no '{placeholder}'.`);
  }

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
  const multipleProp = props?.multiple;
  if (multipleProp !== undefined && typeof multipleProp !== "boolean") {
    throw new Error("embedded.multiple must be a boolean when provided.");
  }
  return {
    kind: "embedded",
    rel: readString(props, "rel", "embedded.rel"),
    multiple: multipleProp === true,
    children,
  };
}

function toPropertyNode(props: Readonly<Record<string, unknown>> | null): PropertyNode {
  const name = readString(props, "name", "property.name");
  if (RESERVED_PROPERTY_NAMES.has(name)) {
    throw new Error(
      `property.name '${name}' is reserved; use <link> or <embedded> instead of <property>.`,
    );
  }
  const value = props?.value;
  if (value === undefined) {
    throw new Error("property.value is required.");
  }

  assertJsonValue(value, "property.value");

  return {
    kind: "property",
    name,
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

function flattenChild(child: HalChild, depth = 0): HalNode[] {
  if (depth > MAX_CHILD_DEPTH) {
    throw new Error(
      `JSX child nesting exceeded ${MAX_CHILD_DEPTH} levels (cycle or runaway recursion).`,
    );
  }

  if (child === false || child === null || child === undefined) {
    return [];
  }

  if (!isHalNodeArray(child)) {
    return [child];
  }

  const out: HalNode[] = [];
  for (const item of child) {
    out.push(...flattenChild(item, depth + 1));
  }
  return out;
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

  if (value === null || typeof value === "string" || typeof value === "boolean") {
    return;
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new Error(`${label} is ${String(value)} - JSON cannot represent NaN or +/-Infinity.`);
    }
    return;
  }

  if (Array.isArray(value)) {
    for (const [index, item] of value.entries()) {
      assertJsonValue(item, `${label}[${index}]`);
    }
    return;
  }

  if (typeof value === "object") {
    const proto = Object.getPrototypeOf(value);
    if (proto === null || proto === Object.prototype) {
      for (const [key, item] of Object.entries(value)) {
        assertJsonValue(item, `${label}.${key}`);
      }
      return;
    }
  }

  throw new Error(`${label} must be JSON-serializable.`);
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
