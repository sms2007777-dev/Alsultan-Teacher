import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export function useAheadReview() {
  const [resolve, setResolve] = useState<((value: boolean | null) => void) | null>(null);
  const ask = () => new Promise<boolean | null>((done) => setResolve(() => done));
  const finish = (value: boolean | null) => { resolve?.(value); setResolve(null); };
  const dialog = <Dialog open={!!resolve} onOpenChange={(open) => { if (!open) finish(null); }}><DialogContent dir="rtl"><DialogHeader><DialogTitle>مراجعة مقدار التقدم</DialogTitle></DialogHeader><div className="flex flex-wrap gap-2"><Button onClick={() => finish(true)}>تقدم مناسب — موافق</Button><Button variant="outline" onClick={() => finish(false)}>تقدم كبير — غير موافق</Button><Button variant="ghost" onClick={() => finish(null)}>إلغاء</Button></div></DialogContent></Dialog>;
  return { ask, dialog };
}