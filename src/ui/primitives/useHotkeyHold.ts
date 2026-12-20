import { useEffect } from 'react';

/** Parsed "Ctrl+Shift+E": modifiers plus a KeyboardEvent.code. */
interface Combo {
  ctrl: boolean;
  shift: boolean;
  alt: boolean;
  code: string;
}

export function parseCombo(combo: string): Combo {
  const parts = combo.split('+').map((p) => p.trim());
  const key = parts[parts.length - 1] ?? '';
  const code = /^[a-z]$/i.test(key)
    ? `Key${key.toUpperCase()}`
    : /^\d$/.test(key)
      ? `Digit${key}`
      : key === 'Space'
        ? 'Space'
        : key;
  return {
    ctrl: parts.includes('Ctrl'),
    shift: parts.includes('Shift'),
    alt: parts.includes('Alt'),
    code,
  };
}

export function matchesCombo(e: KeyboardEvent, c: Combo): boolean {
  return (
    e.code === c.code &&
    (e.ctrlKey || e.metaKey) === c.ctrl &&
    e.shiftKey === c.shift &&
    e.altKey === c.alt
  );
}

/** ARIA form of "Ctrl+Shift+E": "Control+Shift+E". */
export const ariaCombo = (combo: string) => combo.replace(/\bCtrl\b/g, 'Control');

/**
 * Keyboard hold for safety commands (GLB-14: "Safety commands always need a
 * hold, even from the keyboard"): pressing the combo begins the hold,
 * releasing any of its keys cancels it.
 */
export function useHotkeyHold(
  combo: string | undefined,
  begin: () => void,
  cancel: () => void,
  disabled = false,
) {
  useEffect(() => {
    if (!combo || disabled) return undefined;
    const c = parseCombo(combo);
    const down = (e: KeyboardEvent) => {
      if (!matchesCombo(e, c)) return;
      e.preventDefault();
      begin();
    };
    const up = (e: KeyboardEvent) => {
      const released =
        e.code === c.code ||
        (c.ctrl && (e.key === 'Control' || e.key === 'Meta')) ||
        (c.shift && e.key === 'Shift') ||
        (c.alt && e.key === 'Alt');
      if (released) cancel();
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', cancel);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', cancel);
    };
  }, [combo, begin, cancel, disabled]);
}
