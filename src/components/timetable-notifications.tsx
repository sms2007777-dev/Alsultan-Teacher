import { useEffect, useState } from "react";
import { Bell, CheckCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

type Item = { id: string; title: string; body: string; is_read: boolean; created_at: string };

export function TimetableNotifications() {
  const [items, setItems] = useState<Item[]>([]);
  const [open, setOpen] = useState(false);
  async function load() { const { data } = await supabase.from("timetable_notifications").select("id,title,body,is_read,created_at").order("created_at", { ascending: false }).limit(20); setItems(data ?? []); }
  useEffect(() => { void load(); }, []);
  async function readAll() { const ids = items.filter((item) => !item.is_read).map((item) => item.id); if (ids.length) await supabase.from("timetable_notifications").update({ is_read: true }).in("id", ids); setItems((current) => current.map((item) => ({ ...item, is_read: true }))); }
  const unread = items.filter((item) => !item.is_read).length;
  return <div className="no-print relative">
    <Button variant="outline" size="icon" aria-label="إشعارات تغيير الجدول" onClick={() => setOpen((value) => !value)}><Bell className="h-4 w-4" />{unread > 0 && <span className="absolute -left-1 -top-1 rounded-full bg-destructive px-1.5 text-[10px] text-destructive-foreground">{unread}</span>}</Button>
    {open && <div className="absolute left-0 top-12 z-40 w-80 max-w-[calc(100vw-32px)] rounded-xl border border-border bg-card p-3 shadow-lg"><div className="mb-2 flex items-center justify-between"><strong className="text-sm">إشعارات الجدول</strong><Button variant="ghost" size="sm" disabled={!unread} onClick={() => void readAll()}><CheckCheck className="h-3 w-3" />تعليم كمقروء</Button></div><div className="max-h-72 space-y-2 overflow-y-auto">{items.map((item) => <div key={item.id} className={`rounded-lg p-2 text-xs ${item.is_read ? "bg-muted/40" : "bg-primary/10"}`}><strong>{item.title}</strong><p className="mt-1 leading-5">{item.body}</p><time className="text-[10px] text-muted-foreground">{new Date(item.created_at).toLocaleString("ar-SA")}</time></div>)}{!items.length && <p className="p-4 text-center text-xs text-muted-foreground">لا توجد إشعارات تغيير.</p>}</div></div>}
  </div>;
}
