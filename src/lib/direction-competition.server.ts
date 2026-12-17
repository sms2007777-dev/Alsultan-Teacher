import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { createCipherQuestions, createDirectionQuestions, scoreAnswer, type ChallengeQuestion } from "./direction-challenge";
import { correctGameAnswer, type GameAnswer, type Competition } from "./direction-competition";

type StepReceipt = { score: number; elapsed: number; correctCount: number; correct: boolean; points: number; timedOut: boolean; deadline: number | null; serverNow: number };

async function tokenHash(token: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function competitionInfo(id: string): Promise<Competition> {
  const result = await supabaseAdmin.from("game_competitions").select("id,title,timed").eq("id", id).maybeSingle();
  if (result.error || !result.data) throw Error("رابط المسابقة غير متاح");
  return result.data;
}

export async function standings(id: string, challenge: string, offset: number) {
  await competitionInfo(id);
  const result = await supabaseAdmin.from("game_attempts").select("id,participant_name,score,elapsed_ms", { count: "exact" }).eq("competition_id", id).eq("challenge", challenge).not("completed_at", "is", null).order("score", { ascending: false }).order("elapsed_ms").order("id").range(offset, offset + 49);
  if (result.error) throw Error("تعذر تحميل النتائج؛ حاول مجددًا");
  return { rows: result.data, total: result.count ?? 0 };
}

export async function beginGame(id: string, name: string, challenge: "questions" | "ciphers") {
  const competition = await competitionInfo(id);
  const questions = challenge === "questions" ? createDirectionQuestions() : createCipherQuestions();
  const token = crypto.randomUUID();
  const result = await supabaseAdmin.from("game_attempts").insert({ competition_id: id, token_hash: await tokenHash(token), participant_name: name, challenge, questions: JSON.parse(JSON.stringify(questions)) }).select("id,question_started_at").single();
  if (result.error) throw Error("تعذر بدء المشاركة؛ حاول مجددًا");
  return { token, questions, timed: competition.timed, deadline: Date.parse(result.data.question_started_at) + (questions[0]?.seconds ?? 0) * 1000, serverNow: Date.now() };
}

export async function gameStep(token: string, index: number, action: "answer" | "next", answer: GameAnswer) {
  const hash = await tokenHash(token);
  const result = await supabaseAdmin.from("game_attempts").select("*").eq("token_hash", hash).maybeSingle();
  if (result.error || !result.data) throw Error("المشاركة غير متاحة؛ ابدأ من جديد");
  const attempt = result.data;
  if (Date.now() - Date.parse(attempt.created_at) > 24 * 60 * 60 * 1000) throw Error("انتهت صلاحية المشاركة؛ ابدأ من جديد");
  const questions = attempt.questions as unknown as ChallengeQuestion[];
  const question = questions[index];
  if (action === "answer" && attempt.question_index === index && attempt.phase !== "answer" && attempt.last_receipt) return attempt.last_receipt as unknown as StepReceipt;
  if (action === "next" && attempt.question_index === index + 1 && attempt.phase === "answer") return { score: attempt.score, elapsed: attempt.elapsed_ms, correctCount: attempt.correct_count, correct: false, points: 0, timedOut: false, deadline: Date.parse(attempt.question_started_at) + (questions[index + 1]?.seconds ?? 0) * 1000, serverNow: Date.now() };
  if (!question || attempt.question_index !== index || attempt.phase !== (action === "answer" ? "answer" : "feedback")) throw Error("تغيرت حالة السؤال؛ لا تكرر الإرسال");
  if (action === "next") {
    const startedAt = Date.now();
    const update = await supabaseAdmin.from("game_attempts").update({ question_index: index + 1, phase: "answer", question_started_at: new Date(startedAt).toISOString() }).eq("id", attempt.id).eq("phase", "feedback").eq("question_index", index).select("id").maybeSingle();
    if (update.error || !update.data) throw Error("تعذر فتح السؤال التالي؛ حاول مجددًا");
    return { score: attempt.score, elapsed: attempt.elapsed_ms, correctCount: attempt.correct_count, correct: false, points: 0, timedOut: false, deadline: startedAt + (questions[index + 1]?.seconds ?? 0) * 1000, serverNow: Date.now() };
  }
  const competition = await competitionInfo(attempt.competition_id);
  const duration = Math.max(0, Date.now() - Date.parse(attempt.question_started_at));
  // Arrival time is authoritative; the client never supplies points or elapsed time.
  const timedOut = competition.timed && duration >= question.seconds * 1000;
  const correct = !timedOut && correctGameAnswer(question, answer);
  const points = scoreAnswer(correct, Math.max(0, question.seconds - duration / 1000), question.seconds);
  const score = attempt.score + points;
  const elapsed = attempt.elapsed_ms + Math.round(competition.timed ? Math.min(duration, question.seconds * 1000) : duration);
  const correctCount = attempt.correct_count + (correct ? 1 : 0);
  const last = index + 1 === questions.length;
  const receipt: StepReceipt = { score, elapsed, correctCount, correct, points, timedOut, deadline: null, serverNow: Date.now() };
  const update = await supabaseAdmin.from("game_attempts").update({ score, elapsed_ms: elapsed, correct_count: correctCount, last_receipt: receipt, phase: last ? "done" : "feedback", completed_at: last ? new Date().toISOString() : null }).eq("id", attempt.id).eq("phase", "answer").eq("question_index", index).select("id").maybeSingle();
  if (update.error || !update.data) throw Error("تعذر حفظ الإجابة؛ حاول مجددًا");
  return receipt;
}