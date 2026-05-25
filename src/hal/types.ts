import type {
  Href,
  KnownMediaType,
  MediaType,
  Rel,
  RelString,
  TemplatedHref,
} from "./brands.ts";

export type {
  CustomRel,
  ExtractVars,
  Href,
  KnownMediaType,
  KnownRel,
  MediaType,
  Rel,
  RelString,
  TemplatedHref,
} from "./brands.ts";

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonObject | readonly JsonValue[];
export type JsonObject = { readonly [key: string]: JsonValue };

export type HrefValue =
  | string
  | Href<string>
  | TemplatedHref<string, string>;

export type MediaTypeValue = string | MediaType<string> | KnownMediaType;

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

export type LinkRel = RelString | Rel<RelString>;

export type LinkExtensionProps = {
  readonly [key: string]: JsonValue | undefined;
};

export type LinkExtensionEntry = {
  readonly suffix: string;
  readonly props: Readonly<Record<string, JsonValue>>;
};

// Declaration-mergeable: examples merge per-CURIE-prefix entries describing
// the allowed suffix union and the required extension props. The runtime
// guarantee is paired via registerLinkExtension(prefix, requiredKeys) so
// that `<link rel="prefix:foo" />` bypassing createTypedLink is caught at
// render time.
// deno-lint-ignore no-empty-interface
export interface LinkExtensionRegistry {}

export type LinkExtensionKey = keyof LinkExtensionRegistry & string;

export type LinkExtensionSuffix<P extends LinkExtensionKey> =
  LinkExtensionRegistry[P] extends LinkExtensionEntry
    ? LinkExtensionRegistry[P]["suffix"]
    : string;

export type LinkExtensionProps_<P extends LinkExtensionKey> =
  LinkExtensionRegistry[P] extends LinkExtensionEntry
    ? LinkExtensionRegistry[P]["props"]
    : LinkExtensionProps;

export type StandardResourceProps = {
  readonly id?: string;
  readonly name?: string;
  readonly title?: string;
};

// Declaration-mergeable: examples register per-`kind` resource shapes so
// that `<resource kind="order-approval" …>` requires the registered fields.
// deno-lint-ignore no-empty-interface
export interface HalResourceRegistry {}

export type ResourceKind = keyof HalResourceRegistry & string;

type ReservedHalKeys = {
  readonly _links?: never;
  readonly _embedded?: never;
};

type RegisteredResourceVariant = {
  [K in ResourceKind]:
    & StandardResourceProps
    & ReservedHalKeys
    & { readonly $kind: K }
    & HalResourceRegistry[K];
}[ResourceKind];

type OpenResourceVariant =
  & StandardResourceProps
  & ReservedHalKeys
  & {
    readonly $kind?: undefined;
    readonly [key: string]: JsonValue | undefined;
  };

export type ResourceProps = [ResourceKind] extends [never] ? OpenResourceVariant
  : RegisteredResourceVariant | OpenResourceVariant;

export type LinkBaseProps = {
  readonly href: HrefValue;
  readonly templated?: boolean | undefined;
  readonly type?: MediaTypeValue | undefined;
  readonly deprecation?: string | undefined;
  readonly name?: string | undefined;
  readonly profile?: string | undefined;
  readonly title?: string | undefined;
  readonly hreflang?: string | undefined;
  readonly children?: never;
};

export type LinkProps =
  & LinkExtensionProps
  & LinkBaseProps
  & { readonly rel: LinkRel };

export type TypedLinkProps<
  Prefix extends LinkExtensionKey,
  Suffix extends LinkExtensionSuffix<Prefix> = LinkExtensionSuffix<Prefix>,
> =
  & LinkBaseProps
  & { readonly rel: `${Prefix}:${Suffix & string}` | Prefix }
  & LinkExtensionProps_<Prefix>;

export type EmbeddedProps = {
  readonly rel: string;
  readonly multiple?: boolean;
};
export type PropertyProps = {
  readonly name: string;
  readonly value: JsonValue;
  readonly children?: never;
};

export type ResourceNode = {
  readonly kind: "resource";
  readonly props: Readonly<Record<string, JsonValue>>;
  readonly children: readonly HalNode[];
};

export type LinkNode = {
  readonly kind: "link";
  readonly rel: string;
  readonly link: LinkObject;
};

export type EmbeddedNode = {
  readonly kind: "embedded";
  readonly rel: string;
  readonly multiple: boolean;
  readonly children: readonly HalNode[];
};

export type PropertyNode = {
  readonly kind: "property";
  readonly name: string;
  readonly value: JsonValue;
};

export type HalNode = ResourceNode | LinkNode | EmbeddedNode | PropertyNode;
export type HalChild = HalNode | readonly HalNode[] | false | null | undefined;

export type HalFunctionComponent<P = Readonly<Record<string, unknown>>> = (
  props: P,
) => HalNode | readonly HalNode[];

export function assertNever(value: never, label = "value"): never {
  throw new Error(`Unhandled ${label}: ${JSON.stringify(value)}`);
}

declare global {
  namespace JSX {
    type Element = HalNode | readonly HalNode[];
    // deno-lint-ignore no-explicit-any
    type ElementType = keyof IntrinsicElements | HalFunctionComponent<any>;
    type LibraryManagedAttributes<_C, P> = P;

    interface IntrinsicElements {
      readonly resource: ResourceProps;
      readonly link: LinkProps;
      readonly embedded: EmbeddedProps;
      readonly property: PropertyProps;
    }
  }
}
