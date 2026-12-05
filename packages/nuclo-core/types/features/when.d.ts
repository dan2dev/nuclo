declare global {
  // When/conditional rendering types
  export type WhenCondition = boolean | (() => boolean);
  export type WhenContent<TTagName extends ElementTagName = ElementTagName> =
    NodeModLike<TTagName>;

  export interface WhenBuilder<TTagName extends ElementTagName = ElementTagName>
    extends AnyParentNodeModifier {
    (parent: ExpandedElement<TTagName>, index: number): Comment;
    when<TNext extends ElementTagName = TTagName>(
      condition: WhenCondition,
      ...content: NoInfer<WhenContent<TNext>>[]
    ): WhenBuilder<TNext>;
    else<TNext extends ElementTagName = TTagName>(
      ...content: NoInfer<WhenContent<TNext>>[]
    ): WhenBuilder<TNext>;
  }

  export function when<TTagName extends ElementTagName = ElementTagName>(
    condition: WhenCondition,
    ...content: NoInfer<WhenContent<TTagName>>[]
  ): WhenBuilder<TTagName>;
}

export {};
