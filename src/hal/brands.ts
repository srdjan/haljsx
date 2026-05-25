declare const brand: unique symbol;

export type Brand<T, B> = T & { readonly [brand]: B };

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

export type RelString = KnownRel | CustomRel | (string & Record<never, never>);

export type Rel<R extends RelString = RelString> = Brand<R, "Rel">;

export type Href<H extends string = string> = Brand<H, "Href">;

export type ExtractVars<S extends string> = S extends
  `${string}{${infer V}}${infer Rest}` ? V | ExtractVars<Rest>
  : never;

export type TemplatedHref<
  Vars extends string = string,
  H extends string = string,
> = H & { readonly [brand]: readonly ["TemplatedHref", Vars] };

export type KnownMediaType =
  | "application/hal+json"
  | "application/json"
  | "text/html"
  | "application/xml";

export type MediaType<M extends string = string> = Brand<M, "MediaType">;

type NoBraces<H extends string> = string extends H ? H
  : H extends `${string}{${string}` ? never
  : H;

type HasBraces<H extends string> = string extends H ? H
  : H extends `${string}{${infer V}}${string}` ? (V extends "" ? never : H)
  : never;

export const rel = {
  self: (): Rel<"self"> => "self" as Rel<"self">,
  next: (): Rel<"next"> => "next" as Rel<"next">,
  prev: (): Rel<"prev"> => "prev" as Rel<"prev">,
  first: (): Rel<"first"> => "first" as Rel<"first">,
  last: (): Rel<"last"> => "last" as Rel<"last">,
  collection: (): Rel<"collection"> => "collection" as Rel<"collection">,
  item: (): Rel<"item"> => "item" as Rel<"item">,
  curies: (): Rel<"curies"> => "curies" as Rel<"curies">,
  profile: (): Rel<"profile"> => "profile" as Rel<"profile">,
  curied: <P extends string, S extends string>(
    prefix: P,
    suffix: S,
  ): Rel<`${P}:${S}`> => `${prefix}:${suffix}` as Rel<`${P}:${S}`>,
  custom: <R extends string>(value: R): Rel<R> => value as Rel<R>,
} as const;

export const href = {
  of: <H extends string>(value: H & NoBraces<H>): Href<H> =>
    value as unknown as Href<H>,
  template: <H extends string>(
    value: H & HasBraces<H>,
  ): TemplatedHref<ExtractVars<H>, H> =>
    value as unknown as TemplatedHref<ExtractVars<H>, H>,
} as const;

export const mediaType = {
  hal: (): MediaType<"application/hal+json"> =>
    "application/hal+json" as MediaType<"application/hal+json">,
  json: (): MediaType<"application/json"> =>
    "application/json" as MediaType<"application/json">,
  html: (): MediaType<"text/html"> => "text/html" as MediaType<"text/html">,
  xml: (): MediaType<"application/xml"> =>
    "application/xml" as MediaType<"application/xml">,
  of: <M extends string>(value: M): MediaType<M> => value as MediaType<M>,
} as const;
