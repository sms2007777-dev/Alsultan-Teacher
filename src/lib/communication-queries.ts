import { queryOptions } from '@tanstack/react-query';
import { getCommunicationCenter } from './communication.functions';
export const communicationCenterOptions = queryOptions({ queryKey:['communication-center'], queryFn:()=>getCommunicationCenter(), staleTime:30000 });
