export type Theme = 'light' | 'dark';
export type Density = 'compact' | 'comfortable';

/**
 * Theme and density only flip attributes on <html>; tokens.css does the rest,
 * so switching never re-renders React trees.
 */
export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
}

export function applyDensity(density: Density): void {
  document.documentElement.dataset.density = density;
}
