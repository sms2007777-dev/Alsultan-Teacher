import { queryOptions } from '@tanstack/react-query';
import { loadSchoolPerformance } from './school-performance.functions';
export const schoolPerformanceQuery = (userId: string) => queryOptions({
  queryKey: ['school-performance', userId], queryFn: () => loadSchoolPerformance(),
});