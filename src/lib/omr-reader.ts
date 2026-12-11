import { FIDUCIAL, fiducialCenters, GRADE, GRID, LEGACY_QR, PAGE, QR, paginateEssays, paginateParts, parsePageSheetCode, type EssayItem, type ExamPart } from './omr-layout';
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
export function rectify(im: Raster, corners: Point[], fid: Point[] = fiducialCenters()): Raster {
  const map=homography(fid,corners),width=PAGE.w*READER_SCALE,height=PAGE.h*READER_SCALE;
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
/** نسبة سوادفقاعة واحدة (بالمليمتر على الورقة) مقارنة بورقتها نفسها. */
export function bubbleFill(im: Raster, x: number, y: number, diameter: number) {
  const cx = x * READER_SCALE, cy = y * READER_SCALE, r = diameter / 2 * READER_SCALE;
  let paper = 0; for (let j = 0; j < 16; j++) { const angle = j * Math.PI / 8; paper += gray(im, cx + Math.cos(angle) * r * 1.5, cy + Math.sin(angle) * r * 1.5); }
  paper /= 16; if (paper < 110) throw new Error('إضاءة الورقة غير كافية. أعد التصوير في إضاءة أوضح.');
  let black = 0, total = 0;
  for (let dy = -r * .7; dy <= r * .7; dy++) for (let dx = -r * .7; dx <= r * .7; dx++) if (dx * dx + dy * dy < r * r * .49) { total++; black += Math.max(0, (paper - gray(im, cx + dx, cy + dy)) / paper); }
  return Math.round(black / total * 1000) / 1000;
}
export function readBubbles(im:Raster,parts:ExamPart[],options:number,restart:boolean,pageIndex:number):ReadAnswer[] {
  const page=paginateParts(parts,options,restart)[pageIndex];if(!page)throw new Error('رقم الصفحة غير مطابق للاختبار.');
  const read=page.items.map(item=>{
    const fills=item.layout.bubbles.map(b=>bubbleFill(im,b.x,b.y,GRID.bubble));
    return {partIndex:item.partIndex,localIndex:item.localIndex,number:item.number,fills,...classifyFills(fills)};
  });
  return settleBlanks(read);
}
const quantile=(v:number[],q:number)=>{const s=[...v].sort((a,b)=>a-b);return s.length?s[Math.min(s.length-1,Math.floor(s.length*q))]!:0;};
/**
 * Printed option letters give every empty bubble a small, letter-specific darkness. A row whose
 * darkest bubble is no darker than that sheet's own empty level is blank, not "unclear";
 * anything above it stays for review, so a faint real mark is never dropped.
 */
export function settleBlanks(read:ReadAnswer[]):ReadAnswer[] {
  if(read.length<4)return read;
  const empty=quantile(read.flatMap(r=>r.fills),.5)*1.3;
  const base=read[0]!.fills.map((_,o)=>Math.min(empty,quantile(read.map(r=>r.fills[o]??0),.3)));
  return read.map(r=>r.state!=='uncertain'||r.fills.some((f,o)=>f-(base[o]??0)>=.03)?r:{...r,answer:null,state:'blank',confidence:1});
}
export type EssayMark = { index: number; tens: number | null; units: number | null; half: boolean; state: ReadAnswer["state"]; confidence: number };
/**
 * خانات الدرجة المقالية: الرقم المطبوع يجعل الفراغ رماديًا، فتُقارن كل خانة ببقية
 * خانات الصفحة نفسها قبل الحكم، وما ليس واضحًا يُحال للمراجعة بدل أن يُخمَّن.
 */
export function readEssayGrades(im: Raster, essays: EssayItem[], pageIndex: number, resolvedPages?: ReturnType<typeof paginateEssays>): EssayMark[] {
  const page = (resolvedPages ?? paginateEssays(essays))[pageIndex];
  if (!page) throw new Error('رقم صفحة الأسئلة المقالية غير مطابق للاختبار.');
  const groups = page.items.map((block) => ({
    block,
    tens: block.bubbles.filter((b) => b.group === "tens").map((b) => bubbleFill(im, b.x, b.y, GRADE.bubble)),
    units: block.bubbles.filter((b) => b.group === "units").map((b) => bubbleFill(im, b.x, b.y, GRADE.bubble)),
    half: block.bubbles.filter((b) => b.group === "half").map((b) => bubbleFill(im, b.x, b.y, GRADE.bubble)),
  }));
  const empty = quantile(groups.flatMap((g) => [...g.tens, ...g.units, ...g.half]), .5) * 1.3;
  const calm = (fills: number[]) => fills.map((f) => Math.max(0, f - empty));
  return groups.map(({ block, tens, units, half }) => {
    const t = classifyFills(calm(tens)), u = classifyFills(calm(units)), h = classifyFills(calm(half));
    const state: ReadAnswer["state"] = t.state === "multiple" || t.state === "uncertain" ? t.state
      : u.state === "multiple" || u.state === "uncertain" ? u.state
      : h.state === "multiple" || h.state === "uncertain" ? "uncertain"
      : t.state === "blank" && u.state === "blank" ? "blank" : "marked";
    return { index: block.index, tens: t.answer, units: u.answer, half: h.state === "marked", state, confidence: Math.min(t.confidence, u.confidence) };
  });
}
/** Raised when a sheet cannot be aligned; carries what was found so the page can show the user where. */
export class ScanError extends Error {
  constructor(message: string, readonly marks: { x: number; y: number; ok: boolean }[] = []) { super(message); }
}
const CORNER_NAMES = ['العلوية اليسرى (بجوار الرمز)', 'العلوية اليمنى', 'السفلية اليمنى', 'السفلية اليسرى'];
const qrCornersMm = (q: { x: number; y: number; size: number }): Point[] => [{ x: q.x, y: q.y }, { x: q.x + q.size, y: q.y }, { x: q.x + q.size, y: q.y + q.size }, { x: q.x, y: q.y + q.size }];
type Mat = number[];
const mul = (a: Mat, b: Mat): Mat => [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => a[r * 3]! * b[c]! + a[r * 3 + 1]! * b[3 + c]! + a[r * 3 + 2]! * b[6 + c]!));
function normaliser(points: Point[]) {
  const cx = points.reduce((s, p) => s + p.x, 0) / points.length, cy = points.reduce((s, p) => s + p.y, 0) / points.length;
  const d = points.reduce((s, p) => s + Math.hypot(p.x - cx, p.y - cy), 0) / points.length || 1, k = Math.SQRT2 / d;
  return { fwd: [k, 0, -k * cx, 0, k, -k * cy, 0, 0, 1], inv: [1 / k, 0, cx, 0, 1 / k, cy, 0, 0, 1] };
}
/** Least-squares homography (normalised DLT) for four or more correspondences. */
export function fitHomography(from: Point[], to: Point[]): Mat {
  const nf = normaliser(from), nt = normaliser(to);
  const a = from.map((p) => transform(nf.fwd, p)), b = to.map((p) => transform(nt.fwd, p));
  const ata = Array.from({ length: 8 }, () => new Array<number>(9).fill(0));
  a.forEach((p, i) => {
    const q = b[i]!;
    for (const [row, rhs] of [[[p.x, p.y, 1, 0, 0, 0, -q.x * p.x, -q.x * p.y], q.x], [[0, 0, 0, p.x, p.y, 1, -q.y * p.x, -q.y * p.y], q.y]] as const)
      for (let r = 0; r < 8; r++) { for (let c = 0; c < 8; c++) ata[r]![c]! += row[r]! * row[c]!; ata[r]![8]! += row[r]! * rhs; }
  });
  for (let col = 0; col < 8; col++) {
    let pivot = col; for (let r = col + 1; r < 8; r++) if (Math.abs(ata[r]![col]!) > Math.abs(ata[pivot]![col]!)) pivot = r;
    [ata[col], ata[pivot]] = [ata[pivot]!, ata[col]!];
    const v = ata[col]![col]!; if (Math.abs(v) < 1e-12) throw new Error('تعذر ضبط منظور الورقة.');
    for (let j = col; j <= 8; j++) ata[col]![j]! /= v;
    for (let r = 0; r < 8; r++) if (r !== col) { const k = ata[r]![col]!; for (let j = col; j <= 8; j++) ata[r]![j]! -= k * ata[col]![j]!; }
  }
  const h = mul(nt.inv, mul(ata.map((r) => r[8]!).concat(1), nf.fwd));
  return h.map((v) => v / h[8]!);
}
export function rectifyWith(im: Raster, map: Mat): Raster {
  const width = PAGE.w * READER_SCALE, height = PAGE.h * READER_SCALE, data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const p = transform(map, { x: x / READER_SCALE, y: y / READER_SCALE }), dst = (y * width + x) * 4;
    if (p.x < 0 || p.x >= im.width || p.y < 0 || p.y >= im.height) { data[dst] = data[dst + 1] = data[dst + 2] = 255; }
    else { const src = (Math.round(Math.min(im.height - 1, p.y)) * im.width + Math.round(Math.min(im.width - 1, p.x))) * 4; data[dst] = im.data[src]!; data[dst + 1] = im.data[src + 1]!; data[dst + 2] = im.data[src + 2]!; }
    data[dst + 3] = 255;
  }
  return { width, height, data };
}
/** Box-averaged grey copy with contrast stretched to 0–255, as RGBA for jsQR. */
function qrRaster(im: Raster, maxDim: number, crop?: { x: number; y: number; w: number; h: number }) {
  const c = crop ?? { x: 0, y: 0, w: im.width, h: im.height };
  const s = Math.min(1, maxDim / Math.max(c.w, c.h)), w = Math.max(1, Math.round(c.w * s)), h = Math.max(1, Math.round(c.h * s)), step = 1 / s;
  const g = new Float32Array(w * h); let lo = 255, hi = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let sum = 0, n = 0; const sx = c.x + x * step, sy = c.y + y * step;
    for (let dy = 0; dy < step; dy += Math.max(1, step / 3)) for (let dx = 0; dx < step; dx += Math.max(1, step / 3)) { sum += gray(im, sx + dx, sy + dy); n++; }
    const v = sum / n; g[y * w + x] = v; if (v < lo) lo = v; if (v > hi) hi = v;
  }
  const k = hi - lo > 20 ? 255 / (hi - lo) : 1, data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < g.length; i++) { const v = (g[i]! - lo) * k; data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v; data[i * 4 + 3] = 255; }
  return { data, w, h, s, c };
}
type JsQR = typeof import('jsqr').default;
/** Find the platform code anywhere in the photo; its corners also give page orientation. */
function findQr(im: Raster, jsQR: JsQR) {
  for (const maxDim of [1400, 2200, 3500]) {
    if (maxDim > 1400 && Math.max(im.width, im.height) <= maxDim / 1.5) break;
    const r = qrRaster(im, maxDim), qr = jsQR(r.data, r.w, r.h, { inversionAttempts: 'dontInvert' });
    if (qr && parsePageSheetCode(qr.data)) {
      const l = qr.location;
      return { data: qr.data, corners: [l.topLeftCorner, l.topRightCorner, l.bottomRightCorner, l.bottomLeftCorner].map((p) => ({ x: p.x / r.s, y: p.y / r.s })) };
    }
  }
  return null;
}
function otsu(values: Float32Array) {
  const hist = new Array<number>(256).fill(0); for (const v of values) hist[Math.max(0, Math.min(255, v | 0))]!++;
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i]!;
  let wB = 0, sB = 0, best = 0, t = 128;
  for (let i = 0; i < 256; i++) { wB += hist[i]!; if (!wB) continue; const wF = values.length - wB; if (!wF) break; sB += i * hist[i]!; const mB = sB / wB, mF = (sum - sB) / wF, between = wB * wF * (mB - mF) ** 2; if (between > best) { best = between; t = i; } }
  return t;
}
/**
 * Search for one solid printed square near where the current alignment predicts it.
 * The threshold is local, so warm light, shadows and the table colour do not hide it.
 */
function findMarkerNear(im: Raster, map: Mat, centre: Point, radiusMm: number): Point | null {
  const c = transform(map, centre), ex = transform(map, { x: centre.x + 1, y: centre.y }), ey = transform(map, { x: centre.x, y: centre.y + 1 });
  const ppm = (Math.hypot(ex.x - c.x, ex.y - c.y) + Math.hypot(ey.x - c.x, ey.y - c.y)) / 2;
  if (!(ppm > 1) || !Number.isFinite(c.x) || !Number.isFinite(c.y)) return null;
  const step = Math.max(1, ppm / 4), half = radiusMm * ppm, n = Math.ceil((2 * half) / step), x0 = c.x - half, y0 = c.y - half;
  if (x0 + 2 * half < 0 || y0 + 2 * half < 0 || x0 > im.width || y0 > im.height) return null;
  const v = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const px = x0 + x * step, py = y0 + y * step; v[y * n + x] = px < 0 || py < 0 || px >= im.width || py >= im.height ? 255 : gray(im, px, py); }
  const t = Math.min(otsu(v), 200), mask = new Uint8Array(n * n);
  for (let i = 0; i < v.length; i++) mask[i] = v[i]! < t ? 1 : 0;
  const side = (FIDUCIAL.size * ppm) / step, queue = new Int32Array(n * n);
  let best: { x: number; y: number; d: number } | null = null;
  for (let idx = 0; idx < mask.length; idx++) {
    if (!mask[idx]) continue;
    let head = 0, tail = 1, minX = n, maxX = 0, minY = n, maxY = 0, sx = 0, sy = 0, dark = 0; queue[0] = idx; mask[idx] = 0;
    while (head < tail) {
      const at = queue[head++]!, x = at % n, y = (at / n) | 0; sx += x; sy += y; dark += v[at]!;
      if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (x > 0 && mask[at - 1]) { mask[at - 1] = 0; queue[tail++] = at - 1; }
      if (x < n - 1 && mask[at + 1]) { mask[at + 1] = 0; queue[tail++] = at + 1; }
      if (y > 0 && mask[at - n]) { mask[at - n] = 0; queue[tail++] = at - n; }
      if (y < n - 1 && mask[at + n]) { mask[at + n] = 0; queue[tail++] = at + n; }
    }
    const bw = maxX - minX + 1, bh = maxY - minY + 1;
    if (bw < side * .5 || bh < side * .5 || bw > side * 1.8 || bh > side * 1.8 || bw / bh < .6 || bw / bh > 1.65 || tail / (bw * bh) < .62) continue;
    const mx = sx / tail, my = sy / tail, inner = dark / tail;
    let ring = 0; for (let j = 0; j < 16; j++) { const a = (j * Math.PI) / 8; ring += v[Math.max(0, Math.min(n - 1, Math.round(my + Math.sin(a) * side * 1.1))) * n + Math.max(0, Math.min(n - 1, Math.round(mx + Math.cos(a) * side * 1.1)))]!; }
    ring /= 16; if (ring - inner < 40 || inner > ring * .65) continue;
    const d = Math.hypot(mx - n / 2, my - n / 2); if (!best || d < best.d) best = { x: mx, y: my, d };
  }
  return best ? { x: x0 + best.x * step, y: y0 + best.y * step } : null;
}
/** Align from the code first, then lock onto the four corner squares one by one. */
function alignFromQr(im: Raster, qrCorners: Point[], version: number, fid: Point[]) {
  const QR_CORNERS_MM = qrCornersMm(version >= 3 ? QR : LEGACY_QR), found: (Point | null)[] = [null, null, null, null];
  let map = fitHomography(QR_CORNERS_MM, qrCorners);
  for (const i of [0, 1, 3, 2]) {
    const p = findMarkerNear(im, map, fid[i]!, i === 0 ? 16 : 40);
    if (!p) continue; found[i] = p;
    const from = [...QR_CORNERS_MM], to = [...qrCorners];
    found.forEach((f, k) => { if (f) { from.push(fid[k]!, fid[k]!); to.push(f, f); } });
    map = fitHomography(from, to);
  }
  const ok = found.filter(Boolean).length;
  const marks = fid.map((f, i) => ({ ...(found[i] ?? transform(map, f)), ok: !!found[i] }));
  if (ok === 4) return { map: homography(fid, found as Point[]), marks };
  if (ok === 3) return { map, marks };
  const missing = fid.flatMap((_, i) => (found[i] ? [] : [CORNER_NAMES[i]!]));
  throw new ScanError(`قُرئ رمز الطالب، لكن لم يظهر مربع الزاوية ${missing.join(' و')}. أبعد الجوال قليلًا حتى تظهر الورقة كاملة.`, marks);
}
/** Bilinear grey sample of a page region (mm) through an alignment, contrast-stretched for jsQR. */
function pageRegion(im: Raster, map: Mat, x0: number, y0: number, sizeMm: number, ppm: number) {
  const n = Math.round(sizeMm * ppm), g = new Float32Array(n * n); let lo = 255, hi = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const p = transform(map, { x: x0 + x / ppm, y: y0 + y / ppm }), px = Math.max(0, Math.min(im.width - 2, p.x)), py = Math.max(0, Math.min(im.height - 2, p.y)), ix = px | 0, iy = py | 0, fx = px - ix, fy = py - iy;
    const v = gray(im, ix, iy) * (1 - fx) * (1 - fy) + gray(im, ix + 1, iy) * fx * (1 - fy) + gray(im, ix, iy + 1) * (1 - fx) * fy + gray(im, ix + 1, iy + 1) * fx * fy;
    g[y * n + x] = v; if (v < lo) lo = v; if (v > hi) hi = v;
  }
  const k = hi - lo > 20 ? 255 / (hi - lo) : 1, data = new Uint8ClampedArray(n * n * 4);
  for (let i = 0; i < g.length; i++) { const v = (g[i]! - lo) * k; data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v; data[i * 4 + 3] = 255; }
  return { data, n };
}
export type SheetIdentity = NonNullable<ReturnType<typeof parsePageSheetCode>>;
export type ScanOptions = {
  /** Corner-square centres printed on this sheet (newer sheets raise the bottom pair). */
  fiducials?: (identity: SheetIdentity) => Point[];
  /** Possible corner layouts to try when the code is only legible after alignment. */
  candidates?: Point[][];
};
const UNREADABLE = 'تعذر قراءة رمز الطالب. قرّب الجوال قليلًا حتى يظهر الرمز أعلى الورقة بوضوح، مع ظهور المربعات الأربعة وثبات اليد.';
export async function scanRaster(im: Raster, options: ScanOptions = {}) {
  if (Math.min(im.width, im.height) < 700) throw new ScanError('دقة الصورة منخفضة. صوّر بكاميرا الجوال مباشرة أو ارفع مسحًا أوضح.');
  const jsQR = (await import('jsqr')).default;
  const identify = (text: string) => {
    const identity = parsePageSheetCode(text); if (!identity) throw new ScanError('رمز الورقة ليس من نماذج المنصة.');
    if (identity.contactId === 'KEY') throw new ScanError('هذه ورقة نموذج المعلم وليست ورقة طالب.');
    return identity;
  };
  const fidOf = (identity: SheetIdentity) => (identity.version >= 3 && options.fiducials ? options.fiducials(identity) : fiducialCenters());
  const qr = findQr(im, jsQR);
  if (qr) { const identity = identify(qr.data), { map } = alignFromQr(im, qr.corners, identity.version, fidOf(identity)); return { aligned: rectifyWith(im, map), identity }; }
  // Code not legible in the whole photo: align by the corner squares and read it from its known place.
  let corners: Point[];
  try { corners = detectMarkers(im); } catch { throw new ScanError(UNREADABLE); }
  const layouts = [fiducialCenters(), ...(options.candidates ?? [])].filter((f, i, all) => all.findIndex((g) => g[2]!.y === f[2]!.y) === i);
  for (const fid of layouts) for (let rotation = 0; rotation < 4; rotation++) {
    const ordered = corners.map((_, i) => corners[(i + rotation) % 4]!), map = homography(fid, ordered);
    for (const ppm of [8, 12]) {
      const crop = pageRegion(im, map, 12, 16, 46, ppm), code = jsQR(crop.data, crop.n, crop.n, { inversionAttempts: 'attemptBoth' });
      if (!code || !parsePageSheetCode(code.data)) continue;
      const identity = identify(code.data), real = fidOf(identity);
      return { aligned: rectifyWith(im, real[2]!.y === fid[2]!.y ? map : homography(real, ordered)), identity };
    }
  }
  throw new ScanError(UNREADABLE, corners.map((p) => ({ ...p, ok: true })));
}
