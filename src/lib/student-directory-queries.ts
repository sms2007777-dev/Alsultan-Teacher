import { queryOptions } from '@tanstack/react-query';
import { getStudentDirectory } from './student-directory.functions';
export const studentDirectoryOptions=queryOptions({queryKey:['student-directory'],queryFn:()=>getStudentDirectory(),staleTime:0});