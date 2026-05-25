import {
  assertNever,
  type EmbeddedNode,
  type EmbeddedProps,
  type EmbeddedValue,
  type HalChild,
  type HalElement,
  type HalFunctionComponent,
  type HalNode,
  type HalResource,
  type JsonValue,
  type LinkExtensionKey,
  type LinkExtensionSuffix,
  type LinkNode,
  type LinkObject,
  type LinkProps,
  type LinkRelationValue,
  type PropertyNode,
  type PropertyProps,
  type ResourceNode,
  type ResourceProps,
  type TypedLinkProps,
} from "./types.ts";

export type * from "./types.ts";
export { href, mediaType, rel } from "./brands.ts";

export const Fragment = Symbol("hal.fragment");

const RELS_ALWAYS_ARRAY = new Set(["curies"]);
const RESERVED_PROPERTY_NAMES = new Set(["_links", "_embedded"]);
const TEMPLATE_PLACEHOLDER = /\{[^}]+\}/;
const MAX_CHILD_DEPTH = 64;

export type RenderOptions = {
  readonly strict?: boolean;
  readonly arrayLinkRels?: readonly string[];
  readonly arrayEmbeddedRels?: readonly string[];
};

export function hal(
  type: typeof Fragment,
  props: Readonly<Record<string, unknown>> | null,
  ...children: readonly HalChild[]
): readonly HalNode[];
export function hal(
  type: "resource",
  props: ResourceProps | null,
  ...children: readonly HalChild[]
): ResourceNode;
export function hal(
  type: "link",
  props: LinkProps | null,
  ...children: readonly HalChild[]
): LinkNode;
export function hal(
  type: "embedded",
  props: EmbeddedProps | null,
  ...children: readonly HalChild[]
): EmbeddedNode;
export function hal(
  type: "property",
  props: PropertyProps | null,
  ...children: readonly HalChild[]
): PropertyNode;
export function hal<P extends Readonly<Record<string, unknown>>>(
  type: HalFunctionComponent<P>,
  props: P | null,
  ...children: readonly HalChild[]
): HalElement;
export function hal(
  type:
    | string
    | typeof Fragment
    | HalFunctionComponent<Readonly<Record<string, unknown>>>,
  props: Readonly<Record<string, unknown>> | null,
  ...children: readonly HalChild[]
): HalNode | readonly HalNode[] {
  const compactChildren = children.flatMap(flattenChild);

  if (type === Fragment) {
    return compactChildren;
  }

  if (typeof type === "function") {
    const element = type({ ...(props ?? {}), children: compactChildren });
    assertHalElement(element, "Functional component");
    return element;
  }

  switch (type) {
    case "resource":
      return {
        kind: "resource",
        props: cleanResourceProps(props),
        children: compactChildren,
      } as unknown as ResourceNode;
    case "link":
      assertNoChildren("link", compactChildren);
      return toLinkNode(props);
    case "embedded":
      return toEmbeddedNode(props, compactChildren);
    case "property":
      assertNoChildren("property", compactChildren);
      return toPropertyNode(props);
    default:
      throw new Error(`Unsupported HAL JSX element: ${type}`);
  }
}

export function renderHal(
  node: HalNode | readonly HalNode[],
  options: RenderOptions = {},
): HalResource {
  if (isHalNodeArray(node)) {
    throw new Error("HAL document root must be a single <resource> element.");
  }

  if (node.kind !== "resource") {
    throw new Error("HAL document root must be a <resource> element.");
  }

  return renderResource(node, options);
}

export function renderHalStrict(
  node: HalNode | readonly HalNode[],
): HalResource {
  return renderHal(node, { strict: true });
}

export function createTypedLink<Prefix extends LinkExtensionKey>(
  _prefix: Prefix,
): <Suffix extends LinkExtensionSuffix<Prefix>>(
  props: TypedLinkProps<Prefix, Suffix>,
) => LinkNode {
  return (props) =>
    toLinkNode(props as unknown as Readonly<Record<string, unknown>>);
}

function renderResource(
  node: ResourceNode,
  options: RenderOptions,
): HalResource {
  const fields: Record<string, JsonValue> = {};
  const links: Record<string, LinkRelationValue> = {};
  const embedded: Record<string, EmbeddedValue> = {};
  const linkRels = new Set<string>();

  for (const [name, value] of Object.entries(node.props)) {
    assertJsonValue(value, `resource.${name}`);
    fields[name] = value;
  }

  for (const child of node.children) {
    switch (child.kind) {
      case "link":
        if (child.rel === "self" && linkRels.has("self")) {
          throw new Error(
            "Duplicate 'self' link on resource - HAL self relation must be unique.",
          );
        }
        linkRels.add(child.rel);
        links[child.rel] = appendRelation(
          child.rel,
          links[child.rel],
          child.link,
          options,
        );
        break;
      case "embedded":
        embedded[child.rel] = appendEmbedded(
          child.rel,
          embedded[child.rel],
          child.children.map((embeddedChild) =>
            renderEmbeddedChild(embeddedChild, options)
          ),
          child.multiple,
          options,
        );
        break;
      case "property":
        assertJsonValue(child.value, `property.${child.name}`);
        fields[child.name] = child.value;
        break;
      case "resource":
        throw new Error(
          'Nested <resource> must be wrapped in <embedded rel="...">.',
        );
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

function renderEmbeddedChild(
  node: HalNode,
  options: RenderOptions,
): HalResource {
  switch (node.kind) {
    case "resource":
      return renderResource(node, options);
    case "link":
    case "embedded":
    case "property":
      throw new Error(
        `<embedded> children must be <resource> elements (got <${node.kind}>).`,
      );
    default:
      assertNever(node, "HAL node");
  }
}

function appendRelation(
  rel: string,
  current: LinkRelationValue | undefined,
  next: LinkObject,
  options: RenderOptions,
): LinkRelationValue {
  if (current === undefined) {
    return shouldRenderArrayRel(rel, options.arrayLinkRels, options)
      ? [next]
      : next;
  }

  return isLinkObjectArray(current) ? [...current, next] : [current, next];
}

function appendEmbedded(
  rel: string,
  current: EmbeddedValue | undefined,
  next: readonly HalResource[],
  multiple: boolean,
  options: RenderOptions,
): EmbeddedValue {
  if (current === undefined) {
    if (
      multiple || shouldRenderArrayRel(rel, options.arrayEmbeddedRels, options)
    ) {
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
    throw new Error(
      `link.href '${href}' is marked templated but contains no '{placeholder}'.`,
    );
  }

  const link = cleanProps(props) as Record<string, JsonValue>;
  delete link.rel;

  assertRegisteredLinkExtensions(rel, link);

  return {
    kind: "link",
    rel,
    link: { ...link, href } as LinkObject,
  } as LinkNode;
}

const linkExtensionRequirements = new Map<string, readonly string[]>();

export function registerLinkExtension(
  prefix: string,
  requiredKeys: readonly string[],
): void {
  linkExtensionRequirements.set(prefix, requiredKeys);
}

function assertRegisteredLinkExtensions(
  rel: string,
  link: Readonly<Record<string, JsonValue>>,
): void {
  const prefix = rel.includes(":") ? rel.slice(0, rel.indexOf(":")) : rel;
  const required = linkExtensionRequirements.get(prefix);
  if (required === undefined) {
    return;
  }
  const missing = required.filter((key) => link[key] === undefined);
  if (missing.length > 0) {
    throw new Error(
      `link rel '${rel}' is registered under prefix '${prefix}' and requires [${
        required.join(", ")
      }]; missing: ${missing.join(", ")}.`,
    );
  }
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
  } as EmbeddedNode;
}

function toPropertyNode(
  props: Readonly<Record<string, unknown>> | null,
): PropertyNode {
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
  } as PropertyNode;
}

function cleanResourceProps(
  props: Readonly<Record<string, unknown>> | null,
): Record<string, JsonValue> {
  const output: Record<string, JsonValue> = {};

  for (const [name, value] of Object.entries(props ?? {})) {
    if (
      name === "children" || name === "key" || name === "$kind" ||
      value === undefined
    ) {
      continue;
    }
    if (RESERVED_PROPERTY_NAMES.has(name)) {
      throw new Error(
        `resource.${name} is reserved; use <link> or <embedded> instead.`,
      );
    }
    assertJsonValue(value, name);
    output[name] = value;
  }

  return output;
}

function cleanProps(
  props: Readonly<Record<string, unknown>> | null,
): Record<string, JsonValue> {
  const output: Record<string, JsonValue> = {};

  for (const [name, value] of Object.entries(props ?? {})) {
    if (name === "children" || name === "key" || value === undefined) {
      continue;
    }
    assertJsonValue(value, name);
    output[name] = value;
  }

  return output;
}

function assertNoChildren(
  type: "link" | "property",
  children: readonly HalNode[],
): void {
  if (children.length > 0) {
    throw new Error(`<${type}> does not accept children.`);
  }
}

function shouldRenderArrayRel(
  rel: string,
  configuredRels: readonly string[] | undefined,
  options: RenderOptions,
): boolean {
  return options.strict === true ||
    RELS_ALWAYS_ARRAY.has(rel) ||
    configuredRels?.includes(rel) === true;
}

function flattenChild(child: HalChild, depth = 0): HalNode[] {
  if (depth > MAX_CHILD_DEPTH) {
    throw new Error(
      `JSX child nesting exceeded ${MAX_CHILD_DEPTH} levels (cycle or runaway recursion).`,
    );
  }

  if (typeof child === "boolean" || child === null || child === undefined) {
    return [];
  }

  if (!isHalChildArray(child)) {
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

  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`${label} must be a non-empty string.`);
  }

  return value;
}

function assertJsonValue(
  value: unknown,
  label: string,
): asserts value is JsonValue | undefined {
  if (value === undefined) {
    return;
  }

  if (
    value === null || typeof value === "string" || typeof value === "boolean"
  ) {
    return;
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new Error(
        `${label} is ${
          String(value)
        } - JSON cannot represent NaN or +/-Infinity.`,
      );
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
    if (isHalNode(value)) {
      throw new Error(
        `${label} must be JSON-serializable, not a HAL JSX node.`,
      );
    }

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

function isHalNodeArray(
  value: HalNode | readonly HalNode[] | HalChild,
): value is readonly HalNode[] {
  return Array.isArray(value);
}

function isHalChildArray(value: HalChild): value is readonly HalChild[] {
  return Array.isArray(value);
}

function assertHalElement(
  value: unknown,
  label: string,
): asserts value is HalElement {
  if (isHalNode(value)) {
    return;
  }

  if (Array.isArray(value) && value.every(isHalNode)) {
    return;
  }

  throw new Error(
    `${label} must return a HAL JSX element or fragment.`,
  );
}

function isHalNode(value: unknown): value is HalNode {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }

  const candidate = value as Readonly<Record<string, unknown>>;
  switch (candidate.kind) {
    case "resource":
      return typeof candidate.props === "object" &&
        Array.isArray(candidate.children);
    case "link":
      return typeof candidate.rel === "string" &&
        typeof candidate.link === "object" &&
        candidate.link !== null &&
        !Array.isArray(candidate.link);
    case "embedded":
      return typeof candidate.rel === "string" &&
        typeof candidate.multiple === "boolean" &&
        Array.isArray(candidate.children);
    case "property":
      return typeof candidate.name === "string" && "value" in candidate;
    default:
      return false;
  }
}

function isLinkObjectArray(
  value: LinkRelationValue,
): value is readonly LinkObject[] {
  return Array.isArray(value);
}

function isHalResourceArray(
  value: EmbeddedValue,
): value is readonly HalResource[] {
  return Array.isArray(value);
}
