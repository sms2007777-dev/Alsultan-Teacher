import { describe, expect, it } from 'vitest';
import { studentDirectoryGroups, studentDirectoryInput, type DirectoryStudent } from './student-directory';
const row=(id:string,grade:string,name:string):DirectoryStudent=>({id,grade,student_name:name,full_name:`ولي أمر ${name}`,phone:'',updated_at:'2026-12-11',source_key:null});
describe('student directory',()=>{
  it('groups letter and numeric aliases without copying or losing students',()=>{
    const groups=studentDirectoryGroups([row('1','الخامس / ج','سعود'),row('2','خامس ٣','أحمد'),row('3','خامس ج','علي')]);
    expect(groups).toHaveLength(1);expect(groups[0]?.className).toBe('خامس ٣');expect(groups[0]?.students.map(s=>s.id).sort()).toEqual(['1','2','3']);
  });
  it('keeps each class independent and sorts grades',()=>{
    expect(studentDirectoryGroups([row('3','الخامس / ب','سعود'),row('1','الأول / أ','سعود'),row('2','الخامس / أ','سعود')]).map(g=>g.className)).toEqual(['أول ١','خامس ١','خامس ٢']);
  });
  const valid={id:null,expected:null,name:'سعود عبدالسلام',phone:'',grade:'سادس ١'};
  it('permits a student without a phone',()=>expect(studentDirectoryInput.safeParse(valid).success).toBe(true));
  it('permits local and international Saudi mobile formats',()=>{
    for(const phone of ['0500000000','966500000000','٠٥٠٠٠٠٠٠٠٠'])expect(studentDirectoryInput.safeParse({...valid,phone}).success).toBe(true);
  });
  it('rejects invalid or non-Saudi mobile numbers before saving',()=>{
    for(const phone of ['05','+12025550123'])expect(studentDirectoryInput.safeParse({...valid,phone}).success).toBe(false);
  });
  it('requires a name and class',()=>{
    expect(studentDirectoryInput.safeParse({...valid,name:''}).success).toBe(false);
    expect(studentDirectoryInput.safeParse({...valid,grade:''}).success).toBe(false);
  });
});