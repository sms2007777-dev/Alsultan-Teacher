import { angularDifference, normalizeCipher, type ChallengeQuestion } from "./direction-challenge";

export type Competition = { id: string; title: string; timed: boolean };
export type GameAnswer = number | string | { x: number; y: number } | null;
export type GameStanding = { id: string; participant_name: string; score: number; elapsed_ms: number };

export function correctGameAnswer(question: ChallengeQuestion, answer: GameAnswer): boolean {
  if (question.kind === "compass" || question.kind === "sun") return typeof answer === "number" && answer === question.answer;
  if (question.kind === "rotate") return typeof answer === "number" && angularDifference(answer, question.target) <= 12;
  if (question.kind === "path" || question.kind === "arrows") return typeof answer === "object" && answer !== null && answer.x === question.path.end.x && answer.y === question.path.end.y;
  return typeof answer === "string" && normalizeCipher(answer) === normalizeCipher(question.message);
}

export function compareStandings(a: GameStanding, b: GameStanding): number {
  return b.score - a.score || a.elapsed_ms - b.elapsed_ms || a.id.localeCompare(b.id);
}

export function competitionUrl(competition: Competition): string {
  return `https://sultan-vision-platform.lovable.app/play/directions?competition=${competition.id}`;
}

export function competitionDeadline(requestedAt: number, deadline: number, serverNow: number): number {
  // Subtract the full request transit time conservatively; a slow connection must
  // never grant more displayed time than the server has left.
  return requestedAt + Math.max(0, deadline - serverNow);
}