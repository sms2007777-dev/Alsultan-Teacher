import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

// التكاليف السارية لكل اسم (مأخوذة من قرارات التكليف)
export function useAssignmentTasks() {
  const [map, setMap] = useState<Map<string, string[]>>(new Map());
  useEffect(() => {
    void supabase.from("assignments").select("person_name, task, expires_on").then(({ data }) => {
      const today = new Date().toISOString().slice(0, 10);
      const m = new Map<string, string[]>();
      for (const a of data ?? []) {
        if (!a.task?.trim() || (a.expires_on && a.expires_on < today)) continue;
        const k = a.person_name.trim();
        m.set(k, [...new Set([...(m.get(k) ?? []), a.task.trim()])]);
      }
      setMap(m);
    });
  }, []);
  return (name: string) => map.get(name.trim()) ?? [];
}
