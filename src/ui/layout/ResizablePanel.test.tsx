import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { useInteractionStore } from '@/state/interaction';
import { ResizablePanel, type Size } from './ResizablePanel';
import { flightDataConstrain, flightDataReadout } from './sizing';

function Harness({ initial = { w: 200, h: 200 } }: { initial?: Size }) {
  const [size, setSize] = useState(initial);
  return (
    <ResizablePanel
      label="Flight data"
      size={size}
      defaultSize={{ w: 172, h: 276 }}
      constrain={(s) => flightDataConstrain(s, 1000)}
      readout={flightDataReadout}
      onCommit={setSize}
    >
      {(s) => <span data-testid="size">{flightDataReadout(s)}</span>}
    </ResizablePanel>
  );
}

const panel = () => screen.getByRole('group', { name: 'Flight data, resizable' });
const handle = (o: string) => {
  const el = panel().querySelector<HTMLElement>(`[data-orientation="${o}"]`);
  if (!el) throw new Error(`no ${o} handle`);
  return el;
};

describe('ResizablePanel', () => {
  it('Alt+arrows resize by 8 px, Alt+Shift by 32 px, and announce', () => {
    render(<Harness />);
    fireEvent.keyDown(panel(), { key: 'ArrowRight', altKey: true });
    expect(screen.getByTestId('size').textContent).toBe('208 × 200');
    fireEvent.keyDown(panel(), { key: 'ArrowUp', altKey: true, shiftKey: true });
    expect(screen.getByTestId('size').textContent).toBe('208 × 232');
    expect(screen.getByText('Flight data 208 × 232')).toBeTruthy();
  });

  it('clamps to the panel limits', () => {
    render(<Harness initial={{ w: 144, h: 200 }} />);
    fireEvent.keyDown(panel(), { key: 'ArrowLeft', altKey: true });
    expect(screen.getByTestId('size').textContent).toBe('140 × 200');
  });

  it('drags from the top edge (grows upward), Esc cancels to the size at press', () => {
    render(<Harness />);
    const top = handle('edge-y');
    fireEvent.pointerDown(top, { button: 0, pointerId: 1, clientX: 0, clientY: 500 });
    fireEvent.pointerMove(top, { pointerId: 1, clientX: 0, clientY: 450 });
    expect(screen.getByTestId('size').textContent).toBe('200 × 250');
    expect(screen.getAllByText('200 × 250').length).toBeGreaterThan(1); // size readout chip
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByTestId('size').textContent).toBe('200 × 200');
  });

  it('commits on release and resets on double-click', () => {
    render(<Harness />);
    const right = handle('edge-x');
    fireEvent.pointerDown(right, { button: 0, pointerId: 1, clientX: 100, clientY: 0 });
    fireEvent.pointerMove(right, { pointerId: 1, clientX: 160, clientY: 0 });
    fireEvent.pointerUp(right, { pointerId: 1, clientX: 160, clientY: 0 });
    expect(screen.getByTestId('size').textContent).toBe('260 × 200');
    fireEvent.doubleClick(right);
    expect(screen.getByTestId('size').textContent).toBe('172 × 276');
  });

  it('is disabled while a hold-to-confirm is in progress', () => {
    render(<Harness />);
    act(() => useInteractionStore.getState().beginHold());
    fireEvent.keyDown(panel(), { key: 'ArrowRight', altKey: true });
    expect(screen.getByTestId('size').textContent).toBe('200 × 200');
    act(() => useInteractionStore.getState().endHold());
  });
});
