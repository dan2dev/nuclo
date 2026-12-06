/**
 * update() – the heart of nuclo's reactivity. Re-runs every registered
 * reactive part of the page: lists, when() blocks, function-valued
 * attributes and text.
 */
import { updateListRuntimes } from "../list/runtime";
import { notifyReactiveElements } from "./reactive-attributes";
import { notifyReactiveTextNodes } from "./reactive-text";
import { updateWhenRuntimes } from "../when";
import { pruneRegions } from "../region/runtime";
import { all, getScopeRoots, hasRoots, indexPending, regionsInUse, ELEMENT_KIND, LIST_KIND, TEXT_KIND, WHEN_KIND, type UpdateScope } from "./scope";
import { flushMountQueue } from "../element/lifecycle";

export function update(...scopeIds: string[]) {
	// File everything registered since the last pass under its scope roots,
	// now that the trees it was built in are attached.
	if (hasRoots) indexPending();
	const scope: UpdateScope | undefined = scopeIds.length > 0 ? { roots: getScopeRoots(scopeIds) } : undefined;

	// A full pass over an empty registry has nothing to do, so it is not
	// called at all: a page without regions or when() never even compiles
	// theirs. (A scoped pass always runs: it also drops the dead members its
	// roots still list.) Each check runs right before its pass, as an earlier
	// pass can register into a later one's registry (a new list() row's
	// reactive text).
	// First: a region or view whose tree left the document behind nuclo's back
	// is let go of before any when()/list() content runs and looks regions up.
	if (regionsInUse) pruneRegions();
	if (scope || all[LIST_KIND].size) updateListRuntimes(scope);
	if (scope || all[WHEN_KIND].size) updateWhenRuntimes(scope);
	if (scope || all[ELEMENT_KIND].size) notifyReactiveElements(scope);
	if (scope || all[TEXT_KIND].size) notifyReactiveTextNodes(scope);

	// Every pass above may have inserted new nodes (a new list() row or a
	// newly-true when() branch) into an already-connected host. Flush once,
	// after all of them ran, so onMount fires exactly once per update() with
	// the DOM already settled — not once per pass.
	flushMountQueue();
}
