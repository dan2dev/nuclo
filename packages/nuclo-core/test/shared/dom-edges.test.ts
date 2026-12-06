/// <reference path="../../types/index.d.ts" />
import { describe, it, expect, beforeEach } from 'vitest';
import {
  createMarkerPair,
  clearBetweenMarkers,
  safeRemoveChild,
} from '../../src/shared/dom';

describe('utility/dom edge & failure branches', () => {
  let container: HTMLElement;

  beforeEach(() => {
    document.body.innerHTML = '';
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  describe('safeRemoveChild behavior', () => {
    it('returns false for node without parent', () => {
      const lone = document.createElement('p');
      expect(safeRemoveChild(lone)).toBe(false);
    });

    it('removes a child node and returns true then false on second attempt', () => {
      const child = document.createElement('div');
      container.appendChild(child);
      expect(safeRemoveChild(child)).toBe(true);
      expect(safeRemoveChild(child)).toBe(false);
    });
  });

  describe('marker utilities', () => {
    it('createMarkerPair returns start & end comments with end marker suffix', () => {
      const { start, end } = createMarkerPair('section', 0);
      expect(start).toBeInstanceOf(Comment);
      expect(end).toBeInstanceOf(Comment);
      expect(start.textContent).toBe('section-start-0');
      expect(end.textContent).toBe('section-end');
    });

    it('createMarkerPair with different ids produces unique start markers', () => {
      const { start: a } = createMarkerPair('test', 0);
      const { start: b } = createMarkerPair('test', 1);
      expect(a).not.toBe(b);
      expect(a.textContent).not.toBe(b.textContent);
    });

    it('clearBetweenMarkers removes only nodes between markers (including text)', () => {
      const { start, end } = createMarkerPair('blk', 0);
      container.appendChild(start);
      const mid1 = document.createElement('span');
      mid1.textContent = 'one';
      const mid2 = document.createTextNode('two');
      const mid3 = document.createElement('i');
      mid3.textContent = 'three';
      container.appendChild(mid1);
      container.appendChild(mid2);
      container.appendChild(mid3);
      container.appendChild(end);

      expect(container.childNodes.length).toBe(5);
      clearBetweenMarkers(start, end);
      // Only start + end remain
      expect(container.childNodes.length).toBe(2);
      expect(container.childNodes[0]).toBe(start);
      expect(container.childNodes[1]).toBe(end);
    });

    it('clearBetweenMarkers no-ops when nothing between markers', () => {
      const { start, end } = createMarkerPair('solo', 0);
      container.appendChild(start);
      container.appendChild(end);
      clearBetweenMarkers(start, end);
      expect(container.childNodes.length).toBe(2);
    });
  });

  describe('mixed scenario: markers & insertion interplay', () => {
    it('can insert new nodes before marker end after clearing', () => {
      const { start, end } = createMarkerPair('mix', 0);
      container.appendChild(start);
      container.appendChild(end);

      // Populate region
      const temp = document.createElement('div');
      temp.textContent = 'temp';
      container.insertBefore(temp, end);
      expect(container.childNodes.length).toBe(3);

      clearBetweenMarkers(start, end);
      expect(container.childNodes.length).toBe(2);

      const n1 = document.createElement('strong');
      n1.textContent = 'S1';
      const n2 = document.createElement('strong');
      n2.textContent = 'S2';
      end.before(n1, n2);

      const texts = Array.from(container.childNodes).map(n => n.textContent);
      // start marker (comment text), S1, S2, end marker (comment text)
      expect(texts.length).toBe(4);
      expect(texts[1]).toBe('S1');
      expect(texts[2]).toBe('S2');
    });
  });
});