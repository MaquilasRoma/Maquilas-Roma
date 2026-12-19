import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ChecklistHistoryView, type ChecklistHistoryViewProps } from './components/ChecklistHistoryView';
import { ArrivalOdometerModal, type ArrivalOdometerModalProps } from './components/ArrivalOdometerModal';

const rootMap = new WeakMap<HTMLElement, Root>();

function renderInto(el: HTMLElement, element: React.ReactElement) {
  let root = rootMap.get(el);
  if (!root) {
    root = createRoot(el);
    rootMap.set(el, root);
  }
  root.render(element);
}

export function unmountBridgeRoot(el: HTMLElement | null) {
  if (!el) return;
  const root = rootMap.get(el);
  if (root) {
    rootMap.delete(el);
    try {
      root.unmount();
    } catch {}
  }
}

export function mountChecklistHistoryView(el: HTMLElement, props: ChecklistHistoryViewProps) {
  renderInto(el, <ChecklistHistoryView {...props} />);
}

export function mountArrivalOdometerModal(el: HTMLElement, props: ArrivalOdometerModalProps) {
  renderInto(el, <ArrivalOdometerModal {...props} />);
}
