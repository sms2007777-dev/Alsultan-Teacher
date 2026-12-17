import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { setResponseHeader } from "@tanstack/react-start/server";

const competitionInput = z.object({ id: z.string().uuid() });
export const getGameCompetition = createServerFn({ method: "GET" }).inputValidator((data: unknown) => competitionInput.parse(data)).handler(async ({ data }) => {
  setResponseHeader("Cache-Control", "no-store");
  const { competitionInfo } = await import("./direction-competition.server");
  return competitionInfo(data.id);
});
export const getGameStandings = createServerFn({ method: "GET" }).inputValidator((data: unknown) => competitionInput.extend({ challenge: z.enum(["questions", "ciphers"]), offset: z.number().int().min(0).max(1000000) }).parse(data)).handler(async ({ data }) => {
  setResponseHeader("Cache-Control", "no-store");
  const { standings } = await import("./direction-competition.server");
  return standings(data.id, data.challenge, data.offset);
});
export const startCompetitionGame = createServerFn({ method: "POST" }).inputValidator((data: unknown) => competitionInput.extend({ name: z.string().trim().min(1).max(40), challenge: z.enum(["questions", "ciphers"]) }).parse(data)).handler(async ({ data }) => {
  setResponseHeader("Cache-Control", "no-store");
  const { beginGame } = await import("./direction-competition.server");
  return beginGame(data.id, data.name, data.challenge);
});
export const saveCompetitionStep = createServerFn({ method: "POST" }).inputValidator((data: unknown) => z.object({ token: z.string().uuid(), index: z.number().int().min(0).max(9), action: z.enum(["answer", "next"]), answer: z.union([z.number().finite(), z.string().max(200), z.object({ x: z.number().int().min(0).max(5), y: z.number().int().min(0).max(5) }), z.null()]) }).parse(data)).handler(async ({ data }) => {
  setResponseHeader("Cache-Control", "no-store");
  const { gameStep } = await import("./direction-competition.server");
  return gameStep(data.token, data.index, data.action, data.answer);
});
export const createGameCompetition = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((data: unknown) => z.object({ title: z.string().trim().min(1).max(100), timed: z.boolean() }).parse(data)).handler(async ({ data, context }) => {
  const access = await context.supabase.rpc("can_manage_participation");
  if (access.error || !access.data) throw Error("إنشاء المسابقات متاح لصاحب المنصة فقط");
  const result = await context.supabase.from("game_competitions").insert({ ...data, owner_id: context.userId }).select("id,title,timed").single();
  if (result.error) throw Error("تعذر إنشاء المسابقة");
  return result.data;
});
export const listGameCompetitions = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).inputValidator((data: unknown) => z.object({ offset: z.number().int().min(0) }).parse(data)).handler(async ({ data, context }) => {
  const access = await context.supabase.rpc("can_manage_participation");
  if (access.error || !access.data) throw Error("غير مصرح");
  const result = await context.supabase.from("game_competitions").select("id,title,timed", { count: "exact" }).eq("owner_id", context.userId).order("created_at", { ascending: false }).order("id").range(data.offset, data.offset + 19);
  if (result.error) throw Error("تعذر تحميل المسابقات");
  return { rows: result.data, total: result.count ?? 0 };
});