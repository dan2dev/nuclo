/**
 * @vitest-environment jsdom
 */

/// <reference path="../../types/index.d.ts" />
import { describe, it, expect, beforeEach } from 'vitest';
import {
  createMarkerPair,
  clearBetweenMarkers,
  safeRemoveChild
} from '../../src/shared/dom';

describe('DOM Markers', () => {
  let container: HTMLElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  describe('createMarkerPair', () => {
    it('should create start and end comment markers', () => {
      const { start, end } = createMarkerPair('test', 0);

      expect(start).toBeInstanceOf(Comment);
      expect(end).toBeInstanceOf(Comment);
      expect(start.textContent).toBe('test-start-0');
      expect(end.textContent).toBe('test-end');
    });

    it('should create unique marker pairs when given different ids', () => {
      const pair1 = createMarkerPair('test', 0);
      const pair2 = createMarkerPair('test', 1);

      expect(pair1.start).not.toBe(pair2.start);
      expect(pair1.end).not.toBe(pair2.end);
      expect(pair1.start.textContent).not.toBe(pair2.start.textContent);
    });

    it('should handle different marker names', () => {
      const { start: start1, end: end1 } = createMarkerPair('list', 0);
      const { start: start2, end: end2 } = createMarkerPair('component', 0);

      expect(start1.textContent).toBe('list-start-0');
      expect(end1.textContent).toBe('list-end');
      expect(start2.textContent).toBe('component-start-0');
      expect(end2.textContent).toBe('component-end');
    });

    it('should handle empty marker names', () => {
      const { start, end } = createMarkerPair('', 0);

      expect(start.textContent).toBe('-start-0');
      expect(end.textContent).toBe('-end');
    });
  });

  describe('clearBetweenMarkers', () => {
    it('should clear content between markers', () => {
      const { start, end } = createMarkerPair('test', 0);
      const element1 = document.createElement('span');
      const element2 = document.createElement('div');
      
      container.appendChild(start);
      container.appendChild(element1);
      container.appendChild(element2);
      container.appendChild(end);
      
      expect(container.childNodes).toHaveLength(4);
      
      clearBetweenMarkers(start, end);
      
      expect(container.childNodes).toHaveLength(2);
      expect(container.childNodes[0]).toBe(start);
      expect(container.childNodes[1]).toBe(end);
    });

    it('should handle no content between markers', () => {
      const { start, end } = createMarkerPair('test', 0);
      
      container.appendChild(start);
      container.appendChild(end);
      
      expect(() => {
        clearBetweenMarkers(start, end);
      }).not.toThrow();
      
      expect(container.childNodes).toHaveLength(2);
    });

    it('should handle text nodes between markers', () => {
      const { start, end } = createMarkerPair('test', 0);
      const textNode = document.createTextNode('Hello');
      
      container.appendChild(start);
      container.appendChild(textNode);
      container.appendChild(end);
      
      clearBetweenMarkers(start, end);
      
      expect(container.childNodes).toHaveLength(2);
      expect(container.textContent).toBe('');
    });

    it('should handle mixed node types between markers', () => {
      const { start, end } = createMarkerPair('test', 0);
      const element = document.createElement('span');
      const textNode = document.createTextNode('Text');
      const commentNode = document.createComment('Comment');
      
      container.appendChild(start);
      container.appendChild(element);
      container.appendChild(textNode);
      container.appendChild(commentNode);
      container.appendChild(end);
      
      expect(container.childNodes).toHaveLength(5);
      
      clearBetweenMarkers(start, end);
      
      expect(container.childNodes).toHaveLength(2);
    });

    it('should handle nested elements between markers', () => {
      const { start, end } = createMarkerPair('test', 0);
      const parent = document.createElement('div');
      const child = document.createElement('span');
      parent.appendChild(child);
      
      container.appendChild(start);
      container.appendChild(parent);
      container.appendChild(end);
      
      clearBetweenMarkers(start, end);
      
      expect(container.childNodes).toHaveLength(2);
    });

    it('should handle markers not in same parent', () => {
      const { start, end } = createMarkerPair('test', 0);
      const otherContainer = document.createElement('div');
      
      container.appendChild(start);
      otherContainer.appendChild(end);
      
      expect(() => {
        clearBetweenMarkers(start, end);
      }).not.toThrow();
    });

    it('should handle disconnected markers', () => {
      const { start, end } = createMarkerPair('test', 0);
      
      expect(() => {
        clearBetweenMarkers(start, end);
      }).not.toThrow();
    });
  });

  describe('safeRemoveChild', () => {
    it('should remove nodes with parent', () => {
      const child = document.createElement('span');
      container.appendChild(child);
      
      expect(container.children).toHaveLength(1);
      safeRemoveChild(child);
      expect(container.children).toHaveLength(0);
    });

    it('should handle nodes without parent gracefully', () => {
      const orphan = document.createElement('span');
      
      expect(() => {
        safeRemoveChild(orphan);
      }).not.toThrow();
    });

    it('should remove text nodes', () => {
      const textNode = document.createTextNode('Hello');
      container.appendChild(textNode);
      
      expect(container.childNodes).toHaveLength(1);
      safeRemoveChild(textNode);
      expect(container.childNodes).toHaveLength(0);
    });

    it('should remove comment nodes', () => {
      const commentNode = document.createComment('Comment');
      container.appendChild(commentNode);
      
      expect(container.childNodes).toHaveLength(1);
      safeRemoveChild(commentNode);
      expect(container.childNodes).toHaveLength(0);
    });

    it('should handle nested elements', () => {
      const parent = document.createElement('div');
      const child = document.createElement('span');
      parent.appendChild(child);
      container.appendChild(parent);
      
      expect(container.children).toHaveLength(1);
      safeRemoveChild(parent);
      expect(container.children).toHaveLength(0);
    });

    it('should remove from document fragments', () => {
      const fragment = document.createDocumentFragment();
      const element = document.createElement('div');
      fragment.appendChild(element);
      
      expect(fragment.children).toHaveLength(1);
      safeRemoveChild(element);
      expect(fragment.children).toHaveLength(0);
    });

    it('should handle elements with event listeners', () => {
      const button = document.createElement('button');
      let clicked = false;
      button.addEventListener('click', () => { clicked = true; });
      
      container.appendChild(button);
      button.click();
      expect(clicked).toBe(true);
      
      safeRemoveChild(button);
      expect(container.children).toHaveLength(0);
    });

    it('should handle elements with complex DOM structure', () => {
      const wrapper = document.createElement('div');
      wrapper.innerHTML = `
        <h1>Title</h1>
        <div class="content">
          <p>Paragraph 1</p>
          <p>Paragraph 2</p>
          <ul>
            <li>Item 1</li>
            <li>Item 2</li>
          </ul>
        </div>
      `;
      
      container.appendChild(wrapper);
      expect(container.children).toHaveLength(1);
      
      safeRemoveChild(wrapper);
      expect(container.children).toHaveLength(0);
    });
  });

  describe('integration scenarios', () => {
    it('should support marker-based content replacement', () => {
      const { start, end } = createMarkerPair('content', 0);
      const oldContent = document.createTextNode('Old content');
      
      container.appendChild(start);
      container.appendChild(oldContent);
      container.appendChild(end);
      
      expect(container.childNodes).toHaveLength(3);
      expect(container.textContent).toBe('Old content');
      
      // Clear old content
      clearBetweenMarkers(start, end);
      
      // Add new content
      const newContent = document.createElement('span');
      newContent.textContent = 'New content';
      end.before(newContent);
      
      expect(container.childNodes).toHaveLength(3);
      expect(container.querySelector('span')?.textContent).toBe('New content');
    });

    it('should support multiple marker pairs in same container', () => {
      const { start: start1, end: end1 } = createMarkerPair('section1', 0);
      const { start: start2, end: end2 } = createMarkerPair('section2', 0);
      
      container.appendChild(start1);
      container.appendChild(document.createElement('div'));
      container.appendChild(end1);
      container.appendChild(start2);
      container.appendChild(document.createElement('span'));
      container.appendChild(end2);
      
      expect(container.childNodes).toHaveLength(6);
      
      // Clear first section
      clearBetweenMarkers(start1, end1);
      expect(container.childNodes).toHaveLength(5);
      
      // Clear second section
      clearBetweenMarkers(start2, end2);
      expect(container.childNodes).toHaveLength(4);
    });

    it('should handle complex marker operations', () => {
      const { start, end } = createMarkerPair('dynamic', 0);
      
      container.appendChild(start);
      container.appendChild(end);
      
      // Add content multiple times
      for (let i = 0; i < 5; i++) {
        clearBetweenMarkers(start, end);
        
        const elements = [];
        for (let j = 0; j < 3; j++) {
          const el = document.createElement('div');
          el.textContent = `Iteration ${i}, Element ${j}`;
          elements.push(el);
        }
        
        end.before(...elements);
        
        expect(container.children).toHaveLength(3);
      }
      
      expect(container.children[0].textContent).toBe('Iteration 4, Element 0');
      expect(container.children[1].textContent).toBe('Iteration 4, Element 1');
      expect(container.children[2].textContent).toBe('Iteration 4, Element 2');
    });

    it('should handle cleanup scenarios', () => {
      const { start, end } = createMarkerPair('cleanup', 0);
      const elements = [];
      
      container.appendChild(start);
      for (let i = 0; i < 10; i++) {
        const el = document.createElement('div');
        el.textContent = `Element ${i}`;
        elements.push(el);
        container.appendChild(el);
      }
      container.appendChild(end);
      
      expect(container.childNodes).toHaveLength(12);
      
      // Remove all content between markers
      clearBetweenMarkers(start, end);
      expect(container.childNodes).toHaveLength(2);
      
      // Clean up markers themselves
      safeRemoveChild(start);
      safeRemoveChild(end);
      expect(container.childNodes).toHaveLength(0);
    });

    it('should handle performance with many operations', () => {
      const { start, end } = createMarkerPair('perf', 0);
      
      container.appendChild(start);
      container.appendChild(end);
      
      // Perform many insert/clear cycles
      for (let i = 0; i < 100; i++) {
        const elements = [];
        for (let j = 0; j < 10; j++) {
          const el = document.createElement('span');
          el.textContent = `${i}-${j}`;
          elements.push(el);
        }
        
        end.before(...elements);
        clearBetweenMarkers(start, end);
      }
      
      expect(container.childNodes).toHaveLength(2); // Just markers
    });
  });
});