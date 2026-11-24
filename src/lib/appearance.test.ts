import { describe, expect, it } from 'vitest';
import { parseAppearance, resolveAppearance } from './appearance';
describe('اختيار المظهر', () => {
  it('الافتراضي يتبع النظام', () => { expect(resolveAppearance(parseAppearance(null), true)).toBe('dark'); expect(resolveAppearance(parseAppearance(null), false)).toBe('light'); });
  it('يبقي اختيار المستخدم مستقلا عن النظام', () => { expect(resolveAppearance('light', true)).toBe('light'); expect(resolveAppearance('dark', false)).toBe('dark'); });
});