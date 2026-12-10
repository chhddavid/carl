// The module build/guides/plugin.ts builds from content/guides/.
declare module "virtual:carl-guides" {
  export interface Guide {
    readonly slug: string;
    readonly rank: number;
    readonly day: number;
    readonly cluster: string;
    readonly title: string;
    readonly description: string;
    readonly h1: string;
    readonly keyword: string;
    readonly related: readonly string[];
    readonly faq: readonly { readonly q: string; readonly a: string }[];
    readonly updated: string;
    readonly words: number;
    readonly html: string;
    readonly image: string;
  }

  export const guides: readonly Guide[];
  /** SVG figures by guide slug, then file name. */
  export const figures: Readonly<Record<string, Readonly<Record<string, string>>>>;
}
