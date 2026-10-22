import { useEffect, useRef, useState } from "react";
import { Eraser } from "lucide-react";

// لوحة توقيع يدوي بالإصبع أو الفأرة؛ تعيد صورة PNG عند كفاية الرسم.
export function SignaturePad({ onChange }: { onChange: (dataUrl: string | null) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const ink = useRef(0);
  const [empty, setEmpty] = useState(true);

  useEffect(() => {
    const c = ref.current!; const ratio = window.devicePixelRatio || 1;
    c.width = c.offsetWidth * ratio; c.height = c.offsetHeight * ratio;
    const ctx = c.getContext("2d")!; ctx.scale(ratio, ratio);
    ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = "#173c78"; ctx.lineWidth = 2.6;
  }, []);

  const pos = (e: React.PointerEvent) => { const r = ref.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const down = (e: React.PointerEvent) => { e.preventDefault(); ref.current!.setPointerCapture(e.pointerId); drawing.current = true; last.current = pos(e); };
  const move = (e: React.PointerEvent) => {
    if (!drawing.current || !last.current) return;
    const p = pos(e); const ctx = ref.current!.getContext("2d")!;
    ctx.beginPath(); ctx.moveTo(last.current.x, last.current.y); ctx.lineTo(p.x, p.y); ctx.stroke();
    ink.current += Math.hypot(p.x - last.current.x, p.y - last.current.y); last.current = p;
  };
  const up = () => {
    if (!drawing.current) return; drawing.current = false; last.current = null;
    const ok = ink.current > 120; setEmpty(!ok);
    onChange(ok ? ref.current!.toDataURL("image/png") : null);
  };
  const clear = () => {
    const c = ref.current!; c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
    ink.current = 0; setEmpty(true); onChange(null);
  };

  return (
    <div>
      <div className="relative rounded-xl border-2 border-gold bg-background">
        <canvas ref={ref} aria-label="لوحة التوقيع" className="h-44 w-full touch-none cursor-crosshair rounded-xl"
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up} onPointerCancel={up} />
        {empty && <span className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-muted-foreground">ارسم توقيعك هنا بإصبعك</span>}
        <div className="pointer-events-none absolute inset-x-6 bottom-8 border-b border-dashed border-border" />
      </div>
      <button type="button" onClick={clear} className="mt-2 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><Eraser className="h-3.5 w-3.5" />مسح وإعادة</button>
    </div>
  );
}
