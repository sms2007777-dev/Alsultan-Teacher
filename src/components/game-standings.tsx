import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getGameStandings } from "@/lib/direction-competition.functions";
import { ar } from "@/lib/direction-challenge";
import { Button } from "./ui/button";
import { useHydrated } from "@tanstack/react-router";

export function GameStandings({ competitionId }: { competitionId: string }) {
  const hydrated = useHydrated();
  const [challenge, setChallenge] = useState<"questions" | "ciphers">("questions");
  const [offset, setOffset] = useState(0);
  const getStandings = useServerFn(getGameStandings);
  const result = useQuery({ queryKey: ["game-standings", competitionId, challenge, offset], queryFn: () => getStandings({ data: { id: competitionId, challenge, offset } }) });
  return <section className="mt-6 rounded-2xl border border-border bg-card p-4 text-right" aria-label="لوحة المتصدرين">
    <h2 className="text-xl font-bold">النتائج والمتصدرون</h2><p className="mt-2 text-xs leading-6 text-muted-foreground">الأعلى نقاطًا أولًا، وعند التساوي يتقدم الأقل وقتًا في الإجابات. لكل تحدٍ ترتيب مستقل، وتظهر المشاركات المكتملة.</p>
    <div className="mt-3 flex flex-wrap gap-2"><Button disabled={!hydrated} size="sm" variant={challenge === "questions" ? "default" : "outline"} onClick={() => { setChallenge("questions"); setOffset(0); }}>نتائج الأسئلة</Button><Button disabled={!hydrated} size="sm" variant={challenge === "ciphers" ? "default" : "outline"} onClick={() => { setChallenge("ciphers"); setOffset(0); }}>نتائج الشفرات</Button><Button disabled={!hydrated} size="sm" variant="outline" onClick={() => void result.refetch()}>تحديث النتائج</Button></div>
    {result.isPending ? <p role="status" className="mt-4">جارٍ تحميل النتائج…</p> : result.isError ? <p role="alert" className="mt-4 text-destructive">تعذر تحميل النتائج؛ اضغط تحديث النتائج.</p> : <>
      <div className="mt-4 overflow-x-auto"><table className="w-full text-sm"><caption className="sr-only">ترتيب المشاركين بالنقاط والوقت</caption><thead><tr className="border-b border-border"><th className="p-2">الترتيب</th><th className="p-2">المشارك</th><th className="p-2">النقاط</th><th className="p-2">الوقت</th></tr></thead><tbody>{result.data.rows.map((row, index) => <tr key={row.id} className="border-b border-border"><td className="p-2 font-bold text-gold">{ar(offset + index + 1)}</td><td className="max-w-40 break-words p-2">{row.participant_name}</td><td className="p-2 font-bold">{ar(row.score)}</td><td className="whitespace-nowrap p-2">{ar((row.elapsed_ms / 1000).toFixed(2))} ث</td></tr>)}</tbody></table></div>
      {result.data.total === 0 && <p className="mt-4 text-sm text-muted-foreground">لا توجد مشاركات مكتملة بعد؛ كن أول المتصدرين!</p>}
      <p className="mt-3 text-xs text-muted-foreground">المشاركات: {ar(result.data.total)}</p>
      <div className="mt-3 flex gap-2"><Button size="sm" variant="outline" disabled={!hydrated || offset === 0} onClick={() => setOffset((value) => Math.max(0, value - 50))}>السابق</Button><Button size="sm" variant="outline" disabled={!hydrated || offset + 50 >= result.data.total} onClick={() => setOffset((value) => value + 50)}>التالي</Button></div>
    </>}
  </section>;
}