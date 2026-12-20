import '@testing-library/jest-dom/vitest';

// jsdom lacks pointer capture; resize handles rely on it.
if (!Element.prototype.setPointerCapture) {
  Element.prototype.setPointerCapture = () => undefined;
  Element.prototype.releasePointerCapture = () => undefined;
  Element.prototype.hasPointerCapture = () => false;
}
