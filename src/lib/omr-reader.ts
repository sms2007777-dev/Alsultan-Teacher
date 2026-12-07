import { fiducialCenters, GRID, PAGE, paginateParts, parsePageSheetCode, type ExamPart } from './omr-layout';
export type Raster = { width: number; height: number; data: Uint8ClampedArray };
export type Point = { x: number; y: number };
export type ReadAnswer = { partIndex: number; localIndex: number; number: number; answer: number | null; state: 'marked' | 'blank' | 'multiple' | 'uncertain'; confidence: number; fills: number[] };
export const READER_SCALE = 6;
const gray = (im: Raster, x: number, y: number) => {
  const i = (Math.max(0, Math.min(im.height - 1, Math.round(y))) * im.width + Math.max(0, Math.min(im.width - 1, Math.round(x)))) * 4;
  return .299 * im.data[i]! + .587 * im.data[i + 1]! + .114 * im.data[i + 2]!;
};
/** Four dense black square components, not QR/text. Work on a bounded detection raster. */
export function detectMarkers(im: Raster): Point[] {
  const scale = Math.min(1, 1000 / im.width, 1400 / im.height);
  const w = Math.round(im.width * scale), h = Math.round(im.height * scale);
  const mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) mask[y*w+x] = gray(im,x/scale,y/scale)<95 ? 1 : 0;
  const candidates: { x:number;y:number;size:number }[]=[];
  const queue = new Int32Array(w*h);
  for (let idx=0;idx<mask.length;idx++) {
    if (mask[idx]!==1) continue;
    let head=0,tail=1;queue[0]=idx;mask[idx]=0;
    let minX=w,maxX=0,minY=h,maxY=0,sumX=0,sumY=0;
    while(head<tail) {
      const at=queue[head++]!,x=at%w,y=Math.floor(at/w);sumX+=x;sumY+=y;
      minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);
      for(const next of [x>0?at-1:-1,x<w-1?at+1:-1,y>0?at-w:-1,y<h-1?at+w:-1]) if(next>=0 && mask[next]===1){mask[next]=0;queue[tail++]=next;}
    }
    const bw=maxX-minX+1,bh=maxY-minY+1;
    if(bw>w*.005 && bh>h*.004 && bw<w*.09 && bh<h*.09 && bw/bh>.5 && bw/bh<2 && tail/(bw*bh)>.64) candidates.push({x:sumX/tail,y:sumY/tail,size:tail});
  }
  const corners=[{x:0,y:0},{x:w,y:0},{x:w,y:h},{x:0,y:h}];
  return corners.map((c,i)=>{
    const choices=candidates.filter(p=> (i===0||i===3?p.x<w/2:p.x>w/2) && (i<2?p.y<h/2:p.y>h/2));
    choices.sort((a,b)=>Math.hypot(a.x-c.x,a.y-c.y)-Math.hypot(b.x-c.x,b.y-c.y));
    const p=choices[0];if(!p)throw new Error('لم تظهر المربعات السوداء الأربعة في زوايا الورقة. صوّر الورقة كاملة من الأعلى مع ظهور الزوايا الأربع.');
    return {x:p.x/scale,y:p.y/scale};
  });
}
/** Homography from canonical mm centres to camera coordinates (Gaussian elimination). */
export function homography(from: readonly Point[], to: readonly Point[]) {
  const rows:number[][]=[];
  for(let i=0;i<4;i++) {const a=from[i]!,b=to[i]!;rows.push([a.x,a.y,1,0,0,0,-b.x*a.x,-b.x*a.y,b.x],[0,0,0,a.x,a.y,1,-b.y*a.x,-b.y*a.y,b.y]);}
  for(let col=0;col<8;col++) {
    let pivot=col;for(let r=col+1;r<8;r++)if(Math.abs(rows[r]![col]!)>Math.abs(rows[pivot]![col]!))pivot=r;
    [rows[col],rows[pivot]]=[rows[pivot]!,rows[col]!];
    const value=rows[col]![col]!;if(Math.abs(value)<1e-8)throw new Error('تعذر ضبط منظور الورقة.');
    for(let j=col;j<=8;j++)rows[col]![j]=rows[col]![j]!/value;
    for(let r=0;r<8;r++)if(r!==col){const k=rows[r]![col]!;for(let j=col;j<=8;j++)rows[r]![j]=rows[r]![j]!-k*rows[col]![j]!;}
  }
  return rows.map(r=>r[8]!).concat(1);
}
export function transform(h: number[], p: Point) { const d=h[6]!*p.x+h[7]!*p.y+1;return {x:(h[0]!*p.x+h[1]!*p.y+h[2]!)/d,y:(h[3]!*p.x+h[4]!*p.y+h[5]!)/d}; }
export function rectify(im: Raster, corners: Point[]): Raster {
  const map=homography(fiducialCenters(),corners),width=PAGE.w*READER_SCALE,height=PAGE.h*READER_SCALE;
  const data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const p=transform(map,{x:x/READER_SCALE,y:y/READER_SCALE});const dst=(y*width+x)*4;
    if(p.x<0||p.x>=im.width||p.y<0||p.y>=im.height){data[dst]=255;data[dst+1]=255;data[dst+2]=255;}
    else {const src=(Math.round(Math.min(im.height-1,p.y))*im.width+Math.round(Math.min(im.width-1,p.x)))*4;data[dst]=im.data[src]!;data[dst+1]=im.data[src+1]!;data[dst+2]=im.data[src+2]!;}data[dst+3]=255;
  }
  return {width,height,data};
}
/**
 * Pencil marks are judged relative to the other bubbles of the same question, so printed
 * outlines, paper tone and lighting do not hide them; ambiguous gaps go to review, never guessed.
 */
export function classifyFills(fills:number[]):Pick<ReadAnswer,'answer'|'state'|'confidence'> {
  const order=fills.map((v,i)=>({v,i})).sort((a,b)=>b.v-a.v);
  const top=order[0],second=order[1],third=order[2];
  if(!top)return {answer:null,state:'blank',confidence:0};
  const rest=second?.v??0,base=third?.v??rest;
  const clear=(hi:number,lo:number)=>hi-lo>=.07&&hi>=lo*1.5;
  if(second&&second.v>=.2&&clear(second.v,base))return {answer:null,state:'multiple',confidence:0};
  if(top.v>=.2&&clear(top.v,rest))return {answer:top.i,state:'marked',confidence:Math.min(1,Math.round((top.v-rest)/top.v*1000)/1000)};
  if(top.v>=.08)return {answer:null,state:'uncertain',confidence:0};
  return {answer:null,state:'blank',confidence:Math.max(0,1-top.v)};
}
export function readBubbles(im:Raster,parts:ExamPart[],options:number,restart:boolean,pageIndex:number):ReadAnswer[] {
  const page=paginateParts(parts,options,restart)[pageIndex];if(!page)throw new Error('رقم الصفحة غير مطابق للاختبار.');
  return page.items.map(item=>{
    const fills=item.layout.bubbles.map(b=>{
      const cx=b.x*READER_SCALE,cy=b.y*READER_SCALE,r=GRID.bubble/2*READER_SCALE;
      let paper=0;for(let j=0;j<16;j++){const angle=j*Math.PI/8;paper+=gray(im,cx+Math.cos(angle)*r*1.5,cy+Math.sin(angle)*r*1.5);}
      paper/=16;if(paper<110)throw new Error('إضاءة الورقة غير كافية. أعد التصوير في إضاءة أوضح.');
      let black=0,total=0;
      for(let dy=-r*.7;dy<=r*.7;dy++)for(let dx=-r*.7;dx<=r*.7;dx++)if(dx*dx+dy*dy<r*r*.49){total++;black+=Math.max(0,(paper-gray(im,cx+dx,cy+dy))/paper);}
      return Math.round(black/total*1000)/1000;
    });
    return {partIndex:item.partIndex,localIndex:item.localIndex,number:item.number,fills,...classifyFills(fills)};
  });
}
export async function scanRaster(im:Raster) {
  if(Math.min(im.width,im.height)<700)throw new Error('دقة الصورة منخفضة. استخدم صورة أو مسحًا أوضح.');
  const corners=detectMarkers(im),jsQR=(await import('jsqr')).default;
  for(let rotation=0;rotation<4;rotation++) {
    const aligned=rectify(im,corners.map((_,i)=>corners[(i+rotation)%4]!));
    // Restrict QR search to the known print region, after perspective correction.
    const left=16*READER_SCALE,top=20*READER_SCALE,size=34*READER_SCALE,qrData=new Uint8ClampedArray(size*size*4);
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){const src=((top+y)*aligned.width+left+x)*4,dst=(y*size+x)*4;qrData.set(aligned.data.subarray(src,src+4),dst);}
    const qr=jsQR(qrData,size,size,{inversionAttempts:'dontInvert'});if(!qr)continue;
    const identity=parsePageSheetCode(qr.data);if(!identity)throw new Error('رمز الورقة ليس من نماذج المنصة.');
    if(identity.contactId==='KEY')throw new Error('هذه ورقة نموذج المعلم وليست ورقة طالب.');
    return {aligned,identity};
  }
  throw new Error('تعذر قراءة رمز الطالب. أعد التصوير أو ارفع مسحًا أوضح.');
}
