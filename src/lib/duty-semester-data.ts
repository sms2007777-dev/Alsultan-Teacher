import { queryOptions } from '@tanstack/react-query';
import { loadDutySemester } from './duty-semester.functions';
export type DutySemesterData = Awaited<ReturnType<typeof loadDutySemester>>;
export const dutySemesterQuery=(userId:string)=>queryOptions({queryKey:['duty-semester',userId],queryFn:()=>loadDutySemester(),staleTime:Infinity,refetchOnWindowFocus:false});