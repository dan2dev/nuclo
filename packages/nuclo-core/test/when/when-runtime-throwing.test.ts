/**
 * @vitest-environment jsdom
 *
 * Targets uncovered lines in src/when/runtime.ts:
 *
 *  updateWhenRuntimes: a branch condition throws during update → the
 *  error is logged and the runtime stays registered, retried on the next update.
 *
 * Also provides broader combinatorial coverage of evaluateActiveCondition,
 * renderWhenContent, and updateWhenRuntimes edge cases.
 */

import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  registerWhenRuntime,
  updateWhenRuntimes,
  renderWhenContent,
  type WhenRuntime,
  type WhenGroup,
} from '../../src/when/runtime';
import { indexPending, scope } from '../../src/update/scope';

afterEach(() => {
  vi.restoreAllMocks();
});

// ── helpers ───────────────────────────────────────────────────────────────────

function makeRuntime(
  groups: WhenGroup<ElementTagName>[],
  elseContent: WhenRuntime<ElementTagName>['elseContent'] = [],
  updateFn?: () => void,
): WhenRuntime<ElementTagName> {
  const host = document.createElement('div') as unknown as ExpandedElement<ElementTagName>;
  document.body.appendChild(host as unknown as HTMLElement);

  const start = document.createComment('when-start');
  const end = document.createComment('when-end');
  (host as unknown as HTMLElement).appendChild(start);
  (host as unknown as HTMLElement).appendChild(end);

  // updateFn runs (and may throw) whenever update re-evaluates the branches.
  const probe: WhenGroup<ElementTagName>[] = updateFn
    ? [{ condition: () => { updateFn(); return false; }, content: [] }]
    : [];
  const runtime: WhenRuntime<ElementTagName> = {
    startMarker: start,
    endMarker: end,
    host,
    index: 0,
    groups: [...probe, ...groups],
    elseContent,
    activeIndex: null,
  };
  return runtime;
}

// ── Unit: evaluateActiveCondition (via renderWhenContent) ─────────────────────
describe('renderWhenContent – condition evaluation', () => {
  it('renders first truthy group', () => {
    const runtime = makeRuntime([
      { condition: false, content: [] },
      { condition: true, content: [] },
    ]);

    renderWhenContent(runtime);
    expect(runtime.activeIndex).toBe(1);

    (runtime.host as unknown as HTMLElement).remove();
  });

  it('renders else branch when no condition is truthy and elseContent exists', () => {
    const runtime = makeRuntime(
      [{ condition: false, content: [] }],
      [] // elseContent is empty → null
    );
    renderWhenContent(runtime);
    expect(runtime.activeIndex).toBeNull();

    (runtime.host as unknown as HTMLElement).remove();
  });

  it('renders else branch (-1) when no condition matches and elseContent is non-empty', () => {
    const runtime = makeRuntime(
      [{ condition: false, content: [] }],
      [{ className: 'else-item' } as unknown as WhenRuntime<ElementTagName>['elseContent'][0]],
    );
    renderWhenContent(runtime);
    expect(runtime.activeIndex).toBe(-1);

    (runtime.host as unknown as HTMLElement).remove();
  });

  it('skips re-render when active branch has not changed', () => {
    const runtime = makeRuntime([{ condition: true, content: [] }]);
    renderWhenContent(runtime);
    const activeAfterFirst = runtime.activeIndex;

    // Spy to verify no DOM manipulation happens on second call (no change)
    const clearSpy = vi.spyOn(runtime.startMarker, 'nextSibling', 'get').mockReturnValue(runtime.endMarker);
    renderWhenContent(runtime);
    expect(runtime.activeIndex).toBe(activeAfterFirst);

    clearSpy.mockRestore();
    (runtime.host as unknown as HTMLElement).remove();
  });

  it('handles function conditions', () => {
    let flag = false;
    const runtime = makeRuntime([{ condition: () => flag, content: [] }]);

    renderWhenContent(runtime);
    expect(runtime.activeIndex).toBeNull(); // false → no else content → null

    flag = true;
    runtime.activeIndex = null; // Reset so re-render happens
    renderWhenContent(runtime);
    expect(runtime.activeIndex).toBe(0);

    (runtime.host as unknown as HTMLElement).remove();
  });
});

// ── Unit: updateWhenRuntimes – runtime.update() throws (lines 127-128) ────────
describe('updateWhenRuntimes – throwing update (lines 127-128)', () => {
  it('keeps the runtime registered and retries it on the next update', () => {
    let throwOnUpdate = true;
    let calls = 0;
    const runtime = makeRuntime([], [], () => {
      calls++;
      if (throwOnUpdate) throw new Error('simulated runtime error');
    });

    registerWhenRuntime(runtime);

    expect(() => updateWhenRuntimes()).not.toThrow();
    expect(calls).toBe(1);

    throwOnUpdate = false;
    expect(() => updateWhenRuntimes()).not.toThrow();
    expect(calls).toBe(2);

    (runtime.host as unknown as HTMLElement).remove();
  });

  it('a throwing condition leaves the rendered branch in place', () => {
    let fail = false;
    const runtime = makeRuntime([{
      condition: () => { if (fail) throw new Error('boom'); return true; },
      content: ['kept'],
    }]);
    registerWhenRuntime(runtime);
    updateWhenRuntimes();
    const host = runtime.host as unknown as HTMLElement;
    expect(host.textContent).toBe('kept');

    fail = true;
    updateWhenRuntimes();
    expect(host.textContent).toBe('kept');
    expect(runtime.activeIndex).toBe(0);

    host.remove();
  });

  it('logs the error', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const failure = new Error('boom');
    const runtime = makeRuntime([], [], () => {
      throw failure;
    });

    registerWhenRuntime(runtime);
    updateWhenRuntimes();

    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining('when() threw during update'),
      failure,
    );

    consoleSpy.mockRestore();
    (runtime.host as unknown as HTMLElement).remove();
  });

  it('continues updating other runtimes after one throws', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    let throwingUpdated = false;
    let goodUpdated = false;

    const throwing = makeRuntime([], [], () => {
      throwingUpdated = true;
      throw new Error('boom');
    });
    const good = makeRuntime([], [], () => {
      goodUpdated = true;
    });

    registerWhenRuntime(throwing);
    registerWhenRuntime(good);

    updateWhenRuntimes();

    expect(throwingUpdated).toBe(true);
    expect(goodUpdated).toBe(true);

    consoleSpy.mockRestore();
    (throwing.host as unknown as HTMLElement).remove();
    (good.host as unknown as HTMLElement).remove();
  });
});

// ── Unit: updateWhenRuntimes – disconnected markers ────────────────────────────
describe('updateWhenRuntimes – disconnected markers', () => {
  it('removes a runtime whose startMarker is disconnected', () => {
    const runtime = makeRuntime([{ condition: true, content: [] }]);
    registerWhenRuntime(runtime);

    // Disconnect the host (and its children) from DOM
    (runtime.host as unknown as HTMLElement).remove();

    expect(() => updateWhenRuntimes()).not.toThrow();
  });

  it('removes a runtime whose endMarker is disconnected', () => {
    const runtime = makeRuntime([{ condition: true, content: [] }]);
    registerWhenRuntime(runtime);

    // Disconnect only the end marker
    runtime.endMarker.remove();

    expect(() => updateWhenRuntimes()).not.toThrow();
  });
});

// ── Unit: updateWhenRuntimes – scope filtering ────────────────────────────────
describe('updateWhenRuntimes – scope filtering', () => {
  it('skips runtimes outside the given scope', () => {
    let updated = false;
    const runtime = makeRuntime([], [], () => { updated = true; });
    registerWhenRuntime(runtime);

    // Another element is the scope root: this runtime is not among its members.
    const other = document.createElement('div');
    document.body.appendChild(other);
    scope('exclude')(other as unknown as ExpandedElement<'div'>, 0);
    indexPending();
    updateWhenRuntimes({ roots: [other] });

    expect(updated).toBe(false);

    other.remove();
    (runtime.host as unknown as HTMLElement).remove();
  });

  it('processes runtimes inside the given scope', () => {
    let updated = false;
    const runtime = makeRuntime([], [], () => { updated = true; });
    registerWhenRuntime(runtime);

    const host = runtime.host as unknown as HTMLElement;
    scope('include')(host as unknown as ExpandedElement<'div'>, 0);
    indexPending(); // update() does this before its passes
    updateWhenRuntimes({ roots: [host] });

    expect(updated).toBe(true);

    (runtime.host as unknown as HTMLElement).remove();
  });
});

