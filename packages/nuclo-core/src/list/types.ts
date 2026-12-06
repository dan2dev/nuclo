import type { ListTemplate, RowLeaves, TemplateNode } from "./template";

export interface ListItemRecord<TItem, TTagName extends ElementTagName = ElementTagName> {
  item: TItem;
  element: ExpandedElement<TTagName>;
  /**
   * Template rows own their dynamic leaves (reactive text / className)
   * instead of registering them globally; update() flushes them via the
   * list runtime. Null for rows built through the normal path.
   */
  dyn: RowLeaves | null;
}

export interface ListRuntime<TItem, TTagName extends ElementTagName = ElementTagName> {
  itemsProvider: ListItemsProvider<TItem>;
  renderItem: ListRenderFunction<TItem, TTagName>;
  startMarker: Comment;
  endMarker: Comment;
  records: ListItemRecord<TItem, TTagName>[];
  host: ExpandedElement<TTagName>;
  /**
   * The items of the last sync, kept only while they differ from the records'
   * own (a render returned no row for some item). Null: the records are the
   * snapshot.
   */
  lastSyncedItems: readonly TItem[] | null;
  /**
   * Row-template state: undefined = not analyzed yet, null = unsupported
   * shape (build rows normally forever), object = clone-and-patch active.
   */
  template: ListTemplate | null | undefined;
  /**
   * Slot program of the template this list's rows were cloned from. Set once
   * with `template` and kept after the template deactivates: rows built from
   * it (`dyn !== null`) are still cleaned up by it when they leave.
   */
  rowShape: TemplateNode | null;
  /** The rows' handlers (TemplateNode.held) run from the host's listener (see delegate()). */
  delegate: boolean;
  /** Delegated events whose handlers wait for them on row elements (see dispatchRow()). */
  waiting: Waiting[] | null;
  /** Index of the record the last delegated event was in (looked at first by the next one). */
  hit: number;
}

/** A delegated event and the listener running its handlers, last put on `at` (see dispatchRow()). */
export interface Waiting {
  event: Event;
  at: Node;
  run: (this: Node, event: Event) => void;
}
