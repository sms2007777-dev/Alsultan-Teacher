import { queryOptions } from '@tanstack/react-query';
import { loadCommunity } from './community-partnership.functions';
export const communityQuery=(year:string)=>queryOptions({queryKey:['community',year],queryFn:()=>loadCommunity({data:{year}}),refetchInterval:30000});