import { queryOptions } from '@tanstack/react-query';
import { getRegistrations } from './student-registration.functions';
export const registrationOptions=(year:string)=>queryOptions({queryKey:['student-registrations',year],queryFn:()=>getRegistrations({data:{year}}),staleTime:0});
