export type Appearance = 'system' | 'light' | 'dark';
export const APPEARANCE_KEY = 'sultan-appearance';
export function resolveAppearance(choice: Appearance, systemDark: boolean) {
  return choice === 'system' ? (systemDark ? 'dark' : 'light') : choice;
}
export function parseAppearance(value: string | null): Appearance {
  return value === 'dark' || value === 'light' ? value : 'system';
}