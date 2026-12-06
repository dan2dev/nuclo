/// <reference path="../../types/index.d.ts" />
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { applyModifiers } from '../../src/element/factory';
import { createMarkerPair } from '../../src/shared/dom';
import { renderContentItems } from '../../src/when/runtime';

/**
 * Synthetic / contrived tests to exercise difficult defensive branches:
 * 1. applyModifiers branch where produced node already has the correct parent (skips append)
 * 2. renderContentItems insert failure (parent.insertBefore throwing): logged, not thrown
 *
 * NOTE: These tests intentionally monkey‑patch DOM behaviors to trigger
 * guarded error branches that are unlikely in normal usage.
 */

describe('synthetic DOM failure / defensive branch coverage', () => {
  let host: HTMLDivElement;
  let originalConsoleError: any;
  let consoleSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    document.body.innerHTML = '';
    host = document.createElement('div');
    document.body.appendChild(host);
    originalConsoleError = console.error;
    consoleSpy = vi.fn();
    console.error = consoleSpy as any;
  });

  afterEach(() => {
    console.error = originalConsoleError;
  });

  describe('applyModifiers already-parented node scenario', () => {
    it('does not re-append node when produced node is already a child of host', () => {
      const existing = document.createElement('span');
      existing.textContent = 'existing';
      host.appendChild(existing);

      const appendedCountBefore = host.childNodes.length;
      const mods: Array<NodeModFn<'div'>> = [
        (_parent: any) => existing // already has parent -> should skip append branch (length > 0 so treated as NodeModFn)
      ];

      applyModifiers(host, mods, 5);
      // The already-parented node is not re-appended
      expect(host.childNodes.length).toBe(appendedCountBefore); // no new child appended
      expect(host.firstChild).toBe(existing);
    });
  });

  describe('DOM utility failure simulations', () => {
    it('renderContentItems handles parent.insertBefore throwing (logged, not thrown)', () => {
      const ref = document.createComment('ref');
      host.appendChild(ref);
      const originalInsert = host.insertBefore.bind(host);
      const failing = vi.fn(() => {
        throw new Error('insert-before-failure');
      });
      (host as any).insertBefore = failing;

      const a = document.createElement('div');
      a.textContent = 'A';
      const b = document.createElement('div');
      b.textContent = 'B';

      expect(() => renderContentItems([a, b], host, 0, ref)).not.toThrow();
      expect(failing).toHaveBeenCalledTimes(2);
      expect(a.parentNode).toBeNull();
      expect(b.parentNode).toBeNull();
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('Failed to insert node before reference'),
        expect.any(Error),
      );

      // restore
      (host as any).insertBefore = originalInsert;
    });

    it('renderContentItems no-ops gracefully when items array empty', () => {
      const { start, end } = createMarkerPair('empty', 0);
      host.appendChild(start);
      host.appendChild(end);
      expect(() => renderContentItems([], host, 0, end)).not.toThrow();
      expect(host.childNodes.length).toBe(2);
    });
  });

  describe('combined synthetic scenario', () => {
    it('fails insert then succeeds after restoring insertBefore', () => {
      const ref = document.createComment('combo-ref');
      host.appendChild(ref);

      const originalInsert = host.insertBefore.bind(host);
      (host as any).insertBefore = vi.fn(() => {
        throw new Error('first-wave-fail');
      });

      const n1 = document.createElement('i');
      n1.textContent = 'N1';
      const n2 = document.createElement('i');
      n2.textContent = 'N2';

      // First attempt (failure)
      renderContentItems([n1, n2], host, 0, ref);
      expect(n1.parentNode).toBeNull();
      expect(n2.parentNode).toBeNull();

      // Restore and try again
      (host as any).insertBefore = originalInsert;
      renderContentItems([n1, n2], host, 0, ref);
      expect(n1.parentNode).toBe(host);
      expect(n2.parentNode).toBe(host);

      // Ensure order: n1, n2, ref
      const children = Array.from(host.childNodes);
      expect(children[0]).toBe(n1);
      expect(children[1]).toBe(n2);
      expect(children[2]).toBe(ref);
    });
  });
});
