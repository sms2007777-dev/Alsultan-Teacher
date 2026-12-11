import { describe, expect, it } from 'vitest';
import { fiducialCenters, FIDUCIAL, ESSAY, GRADE, GRID, PAGE, paginateEssays, paginateParts, buildEssayPageMap, resolveEssayPages, type EssayItem, type ExamPart } from './omr-layout';
import { classifyFills, settleBlanks, detectMarkers, readBubbles, readEssayGrades, rectify, READER_SCALE, type Raster } from './omr-reader';
const parts:ExamPart[]=['الرياضيات','العلوم','القراءة'].map((subject,i)=>({id:String(i),subject,question_count:15,answer_key:Array.from({length:15},(_,j)=>({answer:(i+j)%4,points:1,skill:'',outcome:''}))}));
function sheet(marks:Map<string,number[]>,scale=READER_SCALE,light=false):Raster{const width=PAGE.w*scale,height=PAGE.h*scale,data=new Uint8ClampedArray(width*height*4).fill(235);for(let i=3;i<data.length;i+=4)data[i]=255;const dot=(x:number,y:number,r:number,value:number)=>{for(let yy=Math.floor((y-r)*scale);yy<(y+r)*scale;yy++)for(let xx=Math.floor((x-r)*scale);xx<(x+r)*scale;xx++)if((xx/scale-x)**2+(yy/scale-y)**2<=r*r){const p=(yy*width+xx)*4;data[p]=data[p+1]=data[p+2]=value;}};for(const c of fiducialCenters())for(let y=(c.y-FIDUCIAL.size/2)*scale;y<(c.y+FIDUCIAL.size/2)*scale;y++)for(let x=(c.x-FIDUCIAL.size/2)*scale;x<(c.x+FIDUCIAL.size/2)*scale;x++){const p=(Math.round(y)*width+Math.round(x))*4;data[p]=data[p+1]=data[p+2]=0;}for(const item of paginateParts(parts,4,true)[0]!.items)for(const option of marks.get(`${item.partIndex}-${item.localIndex}`)??[]){const b=item.layout.bubbles[option]!;dot(b.x,b.y,GRID.bubble*.38,light?200:15);}return {width,height,data};}
describe('محرك قراءة التظليل',()=>{
 it('يقرأ الصحيح والفارغ والمزدوج والخفيف دون تخمين',()=>{const marks=new Map([['0-0',[0]],['1-0',[0,2]],['2-0',[1]]]);const answers=readBubbles(sheet(marks),parts,4,true,0);expect(answers.find(a=>a.partIndex===0&&a.localIndex===0)).toMatchObject({answer:0,state:'marked'});expect(answers.find(a=>a.partIndex===0&&a.localIndex===1)).toMatchObject({answer:null,state:'blank'});expect(answers.find(a=>a.partIndex===1&&a.localIndex===0)).toMatchObject({answer:null,state:'multiple'});expect(readBubbles(sheet(new Map([['2-0',[1]]]),READER_SCALE,true),parts,4,true,0).find(a=>a.partIndex===2&&a.localIndex===0)).toMatchObject({answer:null,state:'uncertain'});});
 it('يصحح الميلان والمنظور بالعلامات الأربع',()=>{const flat=sheet(new Map([['0-3',[2]]]),4),w=flat.width+300,h=flat.height+300,data=new Uint8ClampedArray(w*h*4).fill(255);for(let y=0;y<flat.height;y++)for(let x=0;x<flat.width;x++){const shear=Math.round(x*.08+y*.04),dst=((y+shear)*w+x+150)*4,src=(y*flat.width+x)*4;data.set(flat.data.subarray(src,src+4),dst);}const im={width:w,height:h,data};const answer=readBubbles(rectify(im,detectMarkers(im)),parts,4,true,0).find(a=>a.partIndex===0&&a.localIndex===3);expect(answer).toMatchObject({answer:2,state:'marked'});});
 it('لا يعتمد قراءة باهتة أو مزدوجة',()=>{expect(classifyFills([.16,.11,.1,.1]).state).toBe('uncertain');expect(classifyFills([.8,.7,0,0]).state).toBe('multiple');});
 it('يقرأ تظليل القلم الرصاص الفعلي مقارنة بفقاعات السؤال نفسه',()=>{expect(classifyFills([.246,.135,.131,.152])).toMatchObject({answer:0,state:'marked'});expect(classifyFills([.124,.133,.1,.259])).toMatchObject({answer:3,state:'marked'});expect(classifyFills([.136,.145,.13,.135]).state).toBe('uncertain');});
 it('السؤال الفارغ بمستوى الحروف المطبوعة يعد فارغًا، والتظليل الخفيف يبقى للمراجعة',()=>{const row=(n:number,fills:number[])=>({partIndex:0,localIndex:n,number:n+1,fills,...classifyFills(fills)});const read=[row(0,[.62,.11,.08,.1]),row(1,[.09,.11,.075,.1]),row(2,[.088,.107,.074,.101]),row(3,[.09,.62,.08,.1]),row(4,[.15,.11,.075,.1]),row(5,[.087,.106,.075,.099])];const out=settleBlanks(read);expect(out[1]!.state).toBe('blank');expect(out[2]!.state).toBe('blank');expect(out[4]!.state).toBe('uncertain');expect(out[0]).toMatchObject({answer:0,state:'marked'});});
});

const essays: EssayItem[] = [
  { id: 'a', number: 21, text: 'اشرح سبب المد الجزئي.', points: 5, subject: 'القراءة', lines: 5 },
  { id: 'b', number: 22, text: 'ما الفرق بين المد اللازم والعارض لفظًا واحدًا؟', points: 10, subject: 'القراءة', lines: 6 },
];
/** ورقة مقالي مصطنعة: المربعات السوداء ثم تظليل خانة الرقم المطلوب في كل سؤال. */
function essaySheet(grades: Map<number, { tens?: number | number[]; units?: number | number[]; half?: boolean }>, scale = READER_SCALE, questions = essays, page = 0): Raster {
  const width = PAGE.w * scale, height = PAGE.h * scale, data = new Uint8ClampedArray(width * height * 4).fill(235);
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  const dot = (x: number, y: number, r: number) => { for (let yy = Math.floor((y - r) * scale); yy < (y + r) * scale; yy++) for (let xx = Math.floor((x - r) * scale); xx < (x + r) * scale; xx++) if ((xx / scale - x) ** 2 + (yy / scale - y) ** 2 <= r * r) { const p = (yy * width + xx) * 4; data[p] = data[p + 1] = data[p + 2] = 15; } };
  const want = (v: number | number[] | undefined) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
  for (const c of fiducialCenters()) for (let y = (c.y - FIDUCIAL.size / 2) * scale; y < (c.y + FIDUCIAL.size / 2) * scale; y++) for (let x = (c.x - FIDUCIAL.size / 2) * scale; x < (c.x + FIDUCIAL.size / 2) * scale; x++) { const p = (Math.round(y) * width + Math.round(x)) * 4; data[p] = data[p + 1] = data[p + 2] = 0; }
  for (const block of paginateEssays(questions)[page]!.items) {
    const g = grades.get(block.index); if (!g) continue;
    for (const b of block.bubbles) {
      const hit = b.group === 'tens' ? want(g.tens).includes(b.digit ?? -1)
        : b.group === 'units' ? want(g.units).includes(b.digit ?? -1)
        : b.group === 'half' && g.half === true;
      if (hit) dot(b.x, b.y, GRADE.bubble * .38);
    }
  }
  return { width, height, data };
}
const gradeOf = (m: { tens: number | null; units: number | null; half: boolean }) => (m.tens ?? 0) * 10 + (m.units ?? 0) + (m.half ? .5 : 0);

describe('قراءة خانات الدرجة المقالية', () => {
  it('يقرأ صفحتي المقالي من الخريطة المقفلة دون إضافة درجات لأسئلة الصفحة الأخرى', () => {
    const questions = essays.map((q) => ({ ...q, lines: 15 }));
    const pages = resolveEssayPages(questions, buildEssayPageMap(parts, 4, true, questions));
    expect(pages).toHaveLength(2);
    const first = readEssayGrades(essaySheet(new Map([[0, { units: 4 }]]), READER_SCALE, questions, 0), questions, 0, pages);
    const second = readEssayGrades(essaySheet(new Map([[1, { units: 7, half: true }]]), READER_SCALE, questions, 1), questions, 1, pages);
    expect(first).toHaveLength(1); expect(first[0]).toMatchObject({ index: 0, units: 4, state: 'marked' });
    expect(second).toHaveLength(1); expect(second[0]).toMatchObject({ index: 1, units: 7, half: true, state: 'marked' });
    expect(() => readEssayGrades(essaySheet(new Map()), questions, 2, pages)).toThrow();
  });
  it('يقرأ الدرجة من عشرات وآحاد ونصف', () => {
    const out = readEssayGrades(essaySheet(new Map([[0, { tens: 1, units: 2 }], [1, { units: 5, half: true }]])), essays, 0);
    expect(out[0]).toMatchObject({ index: 0, tens: 1, units: 2, half: false, state: 'marked' });
    expect(out[1]).toMatchObject({ index: 1, tens: null, units: 5, half: true, state: 'marked' });
    expect(gradeOf(out[0]!)).toBe(12); expect(gradeOf(out[1]!)).toBe(5.5);
  });
  it('صفر في خانة العشرات درجة مقروءة لا فراغ', () => {
    const out = readEssayGrades(essaySheet(new Map([[0, { tens: 0, units: 3 }]])), essays, 0);
    expect(out[0]).toMatchObject({ tens: 0, units: 3, half: false, state: 'marked' });
    expect(gradeOf(out[0]!)).toBe(3);
  });
  it('السؤال بلا درجة يذهب للمراجعة ولا يٌخمَّن', () => {
    const out = readEssayGrades(essaySheet(new Map([[0, { units: 4 }]])), essays, 0);
    expect(out[1]).toMatchObject({ state: 'blank' });
    expect(out[0]).toMatchObject({ units: 4, state: 'marked' });
  });
  it('خانتان مظللتان في نفس المجموعة تذهبان للمراجعة', () => {
    const out = readEssayGrades(essaySheet(new Map([[0, { units: [4, 7] }]])), essays, 0);
    expect(out[0]).toMatchObject({ state: 'multiple' });
    expect(out[1]).toMatchObject({ state: 'blank' });
  });
});
