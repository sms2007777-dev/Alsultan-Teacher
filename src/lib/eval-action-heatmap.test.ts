import { it, expect } from 'vitest';
import { evalStalled, heatCoverage, heatTone } from './eval-action-heatmap';
it('التغطية تحسب المتطلبات ذات الشواهد لا الملفات ولا الاعتماد',()=>{expect(heatCoverage(2,4)).toBe(50);expect(heatCoverage(1,3)).toBe(33);expect(heatCoverage(0,0)).toBe(0);});
it('الخانة غير المسندة تختلف عن صفر تغطية',()=>{expect(heatTone(0,0)).toBe('none');expect(heatTone(0,3)).toBe('zero');expect(heatTone(1,3)).toBe('low');expect(heatTone(2,3)).toBe('medium');expect(heatTone(3,3)).toBe('full');});
it('التوقف أكثر من سبعة أيام دون تغيير أو رفع أو إجراء',()=>{const now=Date.parse('2026-12-20T12:00:00Z');expect(evalStalled('in_progress',['2026-12-13T12:00:00Z'],now)).toBe(false);expect(evalStalled('submitted',['2026-12-13T11:59:59Z'],now)).toBe(true);expect(evalStalled('in_progress',['2026-12-01T12:00:00Z','2026-12-19T12:00:00Z'],now)).toBe(false);expect(evalStalled('completed',['2026-12-01T12:00:00Z'],now)).toBe(false);});
