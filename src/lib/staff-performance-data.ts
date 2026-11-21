import { queryOptions } from '@tanstack/react-query';
import { loadStaffPerformance } from './staff-performance.functions';
export const staffPerformanceQuery = (userId: string) => queryOptions({
  queryKey: ['staff-performance', userId],
  queryFn: () => loadStaffPerformance(),
});