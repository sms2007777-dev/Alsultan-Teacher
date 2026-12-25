import {expect,it} from 'vitest';
import {resultDirectoryName} from './results-distribution-names';
it('يعرض هوية الرابط المقبول دون تغيير اسم المصدر أو الخطط',()=>{
 const a={wizard:{distribution:{matches:[{sourceName:'محمد احمد علي سالم',name:'محمد احمد علي'}]},plans:[{students:['محمد احمد علي سالم'],signature:'توقيع محفوظ'}]}};
 const before=JSON.stringify(a);
 expect(resultDirectoryName(a,'محمد احمد علي سالم')).toBe('محمد احمد علي');
 expect(JSON.stringify(a)).toBe(before);
});
it('لا يدمج اسمين مصدر للطالب نفسه أو روابط مصدر متكررة',()=>{
 const a={wizard:{distribution:{matches:[{sourceName:'محمد احمد علي سالم',name:'محمد احمد علي'},{sourceName:'محمد احمد علي سعيد',name:'محمد احمد علي'}]}}};
 expect(resultDirectoryName(a,'محمد احمد علي سالم')).toBe('محمد احمد علي سالم');
 expect(resultDirectoryName({wizard:{distribution:{matches:[{sourceName:'محمد',name:'محمد احمد'},{sourceName:'محمد',name:'محمد علي'}]}}},'محمد')).toBe('محمد');
});
it('يبقي الاسم بلا رابط كما هو',()=>expect(resultDirectoryName({},'محمد احمد علي سالم')).toBe('محمد احمد علي سالم'));
