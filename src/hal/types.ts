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

export type KnownRel =
  | "self"
  | "next"
  | "prev"
  | "first"
  | "last"
  | "collection"
  | "item"
  | "curies"
  | "profile";

export type CustomRel = `${string}:${string}`;

export type LinkRel = KnownRel | CustomRel | (string & Record<never, never>);

export type LinkExtensionProps = {
  readonly [key: string]: JsonValue | undefined;
};

export type StandardResourceProps = {
  readonly id?: string;
  readonly name?: string;
  readonly title?: string;
};

export type ResourceProps =
  & StandardResourceProps
  & {
    readonly _links?: never;
    readonly _embedded?: never;
    readonly [key: string]: JsonValue | undefined;
  };

export type LinkProps =
  & LinkExtensionProps
  & {
    readonly rel: LinkRel;
    readonly href: string;
    readonly templated?: boolean | undefined;
    readonly type?: string | undefined;
    readonly deprecation?: string | undefined;
    readonly name?: string | undefined;
    readonly profile?: string | undefined;
    readonly title?: string | undefined;
    readonly hreflang?: string | undefined;
    readonly children?: never;
  };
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

export function assertNever(value: never, label = "value"): never {
  throw new Error(`Unhandled ${label}: ${JSON.stringify(value)}`);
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
