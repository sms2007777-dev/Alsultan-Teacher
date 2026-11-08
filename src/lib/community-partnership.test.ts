import { describe,it,expect } from 'vitest';
import { COMMUNITY_SECTIONS, communityStats, blankCommunity } from './community-partnership';
describe('community partnership',()=>{
 it('retains 18 numbered sections and separate meetings',()=>{expect(COMMUNITY_SECTIONS.filter(s=>s.id!=='meetings')).toHaveLength(18);expect(new Set(COMMUNITY_SECTIONS.map(s=>s.id)).size).toBe(19);});
 it('computes actual response totals and yes percentage',()=>{const stats=communityStats([{answers:{'13':'yes'}},{answers:{'13':'no'}},{answers:{'13':'sometimes'}},{answers:{'13':'yes'}}]);expect(stats[12]?.percent).toBe(50);expect(stats[12]?.total).toBe(4);});
 it('keeps open responses out of numeric scoring',()=>{const stats=communityStats([{answers:{'5':'ورش الأسرة'}}]);expect(stats[4]?.text).toEqual(['ورش الأسرة']);expect(stats[4]?.percent).toBeNull();});
 it('starts school diagnosis without invented school facts',()=>{const s=COMMUNITY_SECTIONS.find(x=>x.id==='diagnosis');if(!s)throw Error('missing section');expect(blankCommunity(s).values).toEqual({});});
});