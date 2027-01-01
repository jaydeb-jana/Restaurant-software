import { useEffect } from 'react';

const baselineMinHeightMap = new WeakMap<HTMLTextAreaElement, number>();
const lastSnapshotMap = new WeakMap<HTMLTextAreaElement, { value: string; width: number }>();

function getBaselineMinHeight(el: HTMLTextAreaElement): number {
  const cached = baselineMinHeightMap.get(el);
  if (cached && cached > 0) return cached;

  const cs = window.getComputedStyle(el);
  const isBorderBox = cs.boxSizing === 'border-box';
  const borderV =
    (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
  const paddingV =
    (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
  const fontSize = parseFloat(cs.fontSize) || 14;
  const lineH = parseFloat(cs.lineHeight) || fontSize * 1.45;
  const rows = Math.max(1, Number(el.getAttribute('rows')) || 2);
  const computedMinH = parseFloat(cs.minHeight) || 0;
  const rowsMinH = Math.ceil(lineH * rows + paddingV + (isBorderBox ? borderV : 0));
  const baseline = Math.max(computedMinH, rowsMinH, 44);

  baselineMinHeightMap.set(el, baseline);
  return baseline;
}

function getScrollableAncestors(el: HTMLElement): Array<{ node: HTMLElement; top: number }> {
  const saved: Array<{ node: HTMLElement; top: number }> = [];
  let cur = el.parentElement;
  while (cur) {
    if (cur.scrollHeight > cur.clientHeight) {
      saved.push({ node: cur, top: cur.scrollTop });
    }
    cur = cur.parentElement;
  }
  return saved;
}

export function resizeTextareaToFit(el: HTMLTextAreaElement, force = false): void {
  if (el.dataset.noAutogrow === 'true') return;
  const width = el.offsetWidth;
  if (!el.isConnected || width === 0) return;

  const value = el.value;
  const prev = lastSnapshotMap.get(el);
  if (!force && prev && prev.value === value && prev.width === width) {
    return;
  }

  const cs = window.getComputedStyle(el);
  const isBorderBox = cs.boxSizing === 'border-box';
  const borderV =
    (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
  const paddingV =
    (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
  const baseline = getBaselineMinHeight(el);

  const ancestors = getScrollableAncestors(el);
  const winScrollY = window.scrollY;

  el.style.overflowY = 'hidden';
  el.style.resize = 'none';
  el.style.height = 'auto';

  const contentTarget = el.scrollHeight + (isBorderBox ? borderV : -paddingV);
  const nextHeight = Math.ceil(Math.max(baseline, contentTarget));
  el.style.height = `${nextHeight}px`;

  lastSnapshotMap.set(el, { value, width });

  if (window.scrollY !== winScrollY) {
    window.scrollTo({ top: winScrollY });
  }
  for (const item of ancestors) {
    if (item.node.scrollTop !== item.top) {
      item.node.scrollTop = item.top;
    }
  }
}

function resizeAllTextareas(root: ParentNode = document): void {
  const nodes = root.querySelectorAll<HTMLTextAreaElement>(
    'textarea:not([data-no-autogrow="true"])'
  );
  nodes.forEach((node) => resizeTextareaToFit(node));
}

export function AutoGrowTextareas() {
  useEffect(() => {
    let rafId = 0;
    const pendingNodes = new Set<HTMLTextAreaElement>();

    const flushPending = () => {
      rafId = 0;
      pendingNodes.forEach((node) => {
        if (node.isConnected) resizeTextareaToFit(node);
      });
      pendingNodes.clear();
    };

    const scheduleNodes = (nodes: Iterable<HTMLTextAreaElement>) => {
      for (const node of nodes) {
        if (node.dataset.noAutogrow !== 'true') {
          pendingNodes.add(node);
        }
      }
      if (pendingNodes.size > 0 && !rafId) {
        rafId = window.requestAnimationFrame(flushPending);
      }
    };

    let resizeRafId = 0;
    const handleWindowResize = () => {
      if (resizeRafId) return;
      resizeRafId = window.requestAnimationFrame(() => {
        resizeRafId = 0;
        resizeAllTextareas(document);
      });
    };

    const handleInput = (e: Event) => {
      if (e.target instanceof HTMLTextAreaElement) {
        resizeTextareaToFit(e.target, true);
      }
    };

    const handleFocusOrChange = (e: Event) => {
      if (e.target instanceof HTMLTextAreaElement) {
        scheduleNodes([e.target]);
      }
    };

    const handleReset = (e: Event) => {
      if (e.target instanceof HTMLFormElement) {
        const nodes = e.target.querySelectorAll<HTMLTextAreaElement>(
          'textarea:not([data-no-autogrow="true"])'
        );
        scheduleNodes(nodes);
      }
    };

    const observer = new MutationObserver((mutations) => {
      const added: HTMLTextAreaElement[] = [];
      for (const m of mutations) {
        if (m.type === 'childList' && m.addedNodes.length > 0) {
          for (const node of m.addedNodes) {
            if (node instanceof HTMLTextAreaElement) {
              added.push(node);
            } else if (node instanceof Element && node.childElementCount > 0) {
              node
                .querySelectorAll<HTMLTextAreaElement>('textarea:not([data-no-autogrow="true"])')
                .forEach((ta) => added.push(ta));
            }
          }
        }
      }
      if (added.length > 0) {
        scheduleNodes(added);
      }
    });

    resizeAllTextareas(document);

    document.addEventListener('input', handleInput, true);
    document.addEventListener('focus', handleFocusOrChange, true);
    document.addEventListener('change', handleFocusOrChange, true);
    document.addEventListener('reset', handleReset, true);
    window.addEventListener('resize', handleWindowResize);

    if (document.body) {
      observer.observe(document.body, {
        childList: true,
        subtree: true,
      });
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      if (resizeRafId) window.cancelAnimationFrame(resizeRafId);
      observer.disconnect();
      document.removeEventListener('input', handleInput, true);
      document.removeEventListener('focus', handleFocusOrChange, true);
      document.removeEventListener('change', handleFocusOrChange, true);
      document.removeEventListener('reset', handleReset, true);
      window.removeEventListener('resize', handleWindowResize);
    };
  }, []);

  return null;
}
