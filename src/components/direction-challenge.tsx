import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { ArrowLeft, Check, CheckCircle2, Compass, Home, KeyRound, RotateCcw, Timer, Trophy, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  ALPHABET,
  ar,
  angularDifference,
  createCipherQuestions,
  createDirectionQuestions,
  degree,
  directionAt,
  moveText,
  normalizeCipher,
  pathInstruction,
  pathPoints,
  rankFor,
  scoreAnswer,
  participantName,
  answerElapsed,
  weakestAdvice,
  type ChallengeQuestion,
  type PathChallenge,
  type Point,
  type QuestionCategory,
} from "@/lib/direction-challenge";
import { createGameSound, playTimeUp } from "@/lib/direction-sound";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { startCompetitionGame, saveCompetitionStep } from "@/lib/direction-competition.functions";
import { competitionDeadline, type Competition, type GameAnswer } from "@/lib/direction-competition";
import { GameStandings } from "./game-standings";
import { useHydrated } from "@tanstack/react-router";

type Challenge = "questions" | "ciphers";
type Screen = "home" | "play" | "result";
type BestScores = Record<Challenge, number>;
type Feedback = { correct: boolean; points: number; timedOut: boolean };
const STORAGE_KEY = "direction-challenge-best-v1";
const initialBest: BestScores = { questions: 0, ciphers: 0 };
const samePoint = (a: Point | null, b: Point) => Boolean(a && a.x === b.x && a.y === b.y);

export function DirectionChallenge({ timed = true, competition }: { timed?: boolean; competition?: Competition }) {
  const hydrated = useHydrated();
  const queryClient = useQueryClient();
  const startGame = useServerFn(startCompetitionGame);
  const saveStep = useServerFn(saveCompetitionStep);
  const startMutation = useMutation({ mutationFn: startGame });
  const stepMutation = useMutation({ mutationFn: saveStep });
  const sessionToken = useRef("");
  const [saveError, setSaveError] = useState("");
  const pendingAnswer = useRef<{ correct: boolean; timedOut: boolean; answer: GameAnswer } | null>(null);
  const autoAdvanced = useRef(-1);
  const localDeadline = useRef(0);
  const soundPlayedAt = useRef(-1);
  const [screen, setScreen] = useState<Screen>("home");
  const [challenge, setChallenge] = useState<Challenge>("questions");
  const [questions, setQuestions] = useState<ChallengeQuestion[]>([]);
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [mistakes, setMistakes] = useState<Partial<Record<QuestionCategory, number>>>({});
  const [best, setBest] = useState<BestScores>(initialBest);
  const [remaining, setRemaining] = useState(0);
  const [answered, setAnswered] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [choice, setChoice] = useState<number | null>(null);
  const [selected, setSelected] = useState<Point | null>(null);
  const [angle, setAngle] = useState(0);
  const [answerText, setAnswerText] = useState("");
  const [attempts, setAttempts] = useState(0);
  const [notice, setNotice] = useState("");
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const questionStartedAt = useRef(0);
  const sound = useRef<AudioContext | null>(null);
  const remainingRef = useRef(0);
  const answeredRef = useRef(false);
  const current = questions[index];

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<BestScores> | null;
      if (saved) setBest({ questions: Number(saved.questions) || 0, ciphers: Number(saved.ciphers) || 0 });
    } catch { /* اللعبة تعمل حتى عندما يمنع المتصفح التخزين المحلي */ }
  }, []);

  useEffect(() => () => { void sound.current?.close().catch(() => undefined); }, []);

  const resetAnswer = useCallback(() => {
    answeredRef.current = false;
    setAnswered(false);
    setFeedback(null);
    setChoice(null);
    setSelected(null);
    setAngle(0);
    setAnswerText("");
    setAttempts(0);
    setNotice("");
  }, []);

  async function start(nextChallenge: Challenge) {
    const cleanedName = participantName(name);
    if (!cleanedName) { setNameError("اكتب اسمك قبل المشاركة"); return; }
    setName(cleanedName);
    setNameError("");
    if (!sound.current) sound.current = createGameSound();
    else void sound.current.resume().catch(() => undefined);
    setElapsed(0);
    setSaveError("");
    autoAdvanced.current = -1;
    soundPlayedAt.current = -1;
    let nextQuestions: ChallengeQuestion[];
    try {
      if (competition) {
        const requestedAt = Date.now();
        const result = await startMutation.mutateAsync({ data: { id: competition.id, name: cleanedName, challenge: nextChallenge } });
        localDeadline.current = competitionDeadline(requestedAt, result.deadline, result.serverNow);
        sessionToken.current = result.token;
        nextQuestions = result.questions;
      } else nextQuestions = nextChallenge === "questions" ? createDirectionQuestions() : createCipherQuestions();
    } catch { setSaveError("تعذر بدء المشاركة؛ تحقق من الاتصال وحاول مجددًا"); return; }
    setChallenge(nextChallenge);
    setQuestions(nextQuestions);
    setIndex(0);
    setScore(0);
    setCorrectCount(0);
    setMistakes({});
    resetAnswer();
    setScreen("play");
  }

  const completeAnswer = useCallback(async (correct: boolean, timedOut = false, answer: GameAnswer = null) => {
    if (!current || answeredRef.current) return;
    answeredRef.current = true;
    pendingAnswer.current = { correct, timedOut, answer };
    setSaveError("");
    if (timedOut && soundPlayedAt.current !== index) { playTimeUp(sound.current); soundPlayedAt.current = index; }
    setAnswered(true);
    let points = scoreAnswer(correct, remainingRef.current, current.seconds);
    if (competition) {
      try {
        const result = await stepMutation.mutateAsync({ data: { token: sessionToken.current, index, action: "answer", answer } });
        correct = result.correct;
        timedOut = result.timedOut || timedOut;
        if (timedOut && soundPlayedAt.current !== index) { playTimeUp(sound.current); soundPlayedAt.current = index; }
        points = result.points;
        setScore(result.score);
        setElapsed(result.elapsed);
        setCorrectCount(result.correctCount);
        void queryClient.invalidateQueries({ queryKey: ["game-standings", competition.id] });
      } catch {
        answeredRef.current = false;
        setSaveError("تعذر حفظ الإجابة؛ تحقق من الاتصال واضغط إعادة حفظ الإجابة");
        return;
      }
    } else {
      setElapsed((value) => value + answerElapsed(questionStartedAt.current, Date.now(), timed ? current.seconds : Infinity));
      setScore((value) => value + points);
      if (correct) setCorrectCount((value) => value + 1);
    }
    setFeedback({ correct, points, timedOut });
    if (!correct) setMistakes((value) => ({ ...value, [current.category]: (value[current.category] ?? 0) + 1 }));
  }, [current, timed, competition, index, stepMutation.mutateAsync, queryClient]);

  useEffect(() => {
    if (screen !== "play" || !current || answered) return;
    const endAt = competition ? localDeadline.current : Date.now() + current.seconds * 1000;
    questionStartedAt.current = endAt - current.seconds * 1000;
    remainingRef.current = Math.max(0, Math.min(current.seconds, (endAt - Date.now()) / 1000));
    setRemaining(remainingRef.current);
    const timer = window.setInterval(() => {
      const left = Math.max(0, (endAt - Date.now()) / 1000);
      remainingRef.current = left;
      setRemaining(left);
      if (timed && left <= 0) {
        window.clearInterval(timer);
        completeAnswer(false, true);
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [answered, completeAnswer, current, screen, timed, competition]);

  const nextQuestion = useCallback(async () => {
    if (index + 1 >= questions.length) {
      const previous = best[challenge];
      if (score > previous) {
        const nextBest = { ...best, [challenge]: score };
        setBest(nextBest);
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(nextBest)); } catch { /* أفضل نتيجة اختيارية */ }
      }
      setScreen("result");
      return;
    }
    if (competition) {
      try { const requestedAt = Date.now(); const result = await stepMutation.mutateAsync({ data: { token: sessionToken.current, index, action: "next", answer: null } }); localDeadline.current = competitionDeadline(requestedAt, result.deadline ?? result.serverNow, result.serverNow); }
      catch { setSaveError("تعذر فتح السؤال التالي؛ تحقق من الاتصال واضغط السؤال التالي مجددًا"); return; }
    }
    setSaveError("");
    resetAnswer();
    setIndex((value) => value + 1);
  }, [best, challenge, index, questions.length, resetAnswer, score, competition, stepMutation.mutateAsync]);

  useEffect(() => {
    if (feedback?.timedOut && autoAdvanced.current !== index) {
      autoAdvanced.current = index;
      void nextQuestion();
    }
  }, [feedback, index, nextQuestion]);

  function answerChoice(value: number) {
    if (!current || (current.kind !== "compass" && current.kind !== "sun") || answered) return;
    setChoice(value);
    void completeAnswer(value === current.answer, false, value);
  }

  function answerCell(point: Point) {
    if (!current || (current.kind !== "path" && current.kind !== "arrows") || answered) return;
    setSelected(point);
    void completeAnswer(samePoint(point, current.path.end), false, point);
  }

  function answerRotation() {
    if (!current || current.kind !== "rotate" || answered) return;
    void completeAnswer(angularDifference(angle, current.target) <= 12, false, angle);
  }

  function answerCipher() {
    if (!current || (current.kind !== "numberCipher" && current.kind !== "caesar" && current.kind !== "coordinate") || answered) return;
    if (normalizeCipher(answerText) === normalizeCipher(current.message)) { void completeAnswer(true, false, answerText); return; }
    if (attempts === 0) {
      setAttempts(1);
      setNotice("ليست صحيحة بعد، راجع الجدول وحاول مرة أخيرة.");
      return;
    }
    void completeAnswer(false, false, answerText);
  }

  if (screen === "home") return <main dir="rtl" lang="ar" className="mx-auto w-full max-w-[520px] px-4 py-8 sm:py-12">
    <section className="text-center">
      <span className="inline-flex items-center gap-2 rounded-full border border-tech/30 bg-tech-soft px-4 py-2 text-xs font-bold text-tech"><Compass className="size-4" />جلسة الاتجاهات وتحديد المسارات</span>
      <h1 className="mt-5 font-display text-4xl font-black leading-tight text-foreground sm:text-5xl">تحدي الاتجاهات</h1>
      {competition && <p className="mt-3 font-bold text-tech">{competition.title}</p>}
      <p className="mx-auto mt-4 max-w-md text-sm leading-7 text-muted-foreground">{timed ? "لكل سؤال مؤقت؛ عند انتهائه يُحسب السؤال خطأ وينتقل للتالي مع صوت تنبيه." : "هذه المشاركة بدون مؤقت أو حد زمني للأسئلة."} كلما أجبت أسرع زادت نقاطك، وبعد كل إجابة تعرف السبب.</p>
    </section>
    <div className="mt-6 text-right"><label htmlFor="participant-name" className="text-sm font-bold">اسم المشارك</label><Input id="participant-name" disabled={!hydrated} value={name} maxLength={40} autoComplete="name" onChange={(event) => { setName(event.target.value); setNameError(""); }} placeholder="اكتب اسمك قبل اختيار التحدي" className="mt-2 h-[52px]" aria-invalid={Boolean(nameError)} aria-describedby={nameError ? "participant-name-error" : undefined} />{nameError && <p id="participant-name-error" role="alert" className="mt-2 text-sm text-destructive">{nameError}</p>}</div>
    <div className="mt-8 space-y-4">
      <ChallengeButton icon={<Compass />} title="تحدي الأسئلة" description="١٠ أسئلة: بوصلة، شمس، مسار، زوايا" best={best.questions} disabled={!hydrated || startMutation.isPending} onClick={() => void start("questions")} />
      <ChallengeButton icon={<KeyRound />} title="تحدي الشفرات" description="٤ رسائل مشفّرة تفكّها بنفسك" best={best.ciphers} disabled={!hydrated || startMutation.isPending} onClick={() => void start("ciphers")} />
    </div>
    {saveError && <p role="alert" className="mt-3 text-sm text-destructive">{saveError}</p>}
    <p className="mt-7 text-center text-xs leading-6 text-muted-foreground">{competition ? "بالمشاركة توافق على ظهور اسمك ونقاطك ووقت إجاباتك لجميع من يملك رابط هذه المسابقة. لا تحتاج إلى تسجيل دخول." : "تجربة تدريبية؛ تُحفظ أفضل نتيجة على هذا الجهاز فقط، ولا تحتاج إلى تسجيل دخول."}</p>
    {competition && <GameStandings competitionId={competition.id} />}
  </main>;

  if (screen === "result") return <main dir="rtl" lang="ar" className="mx-auto w-full max-w-[520px] px-4 py-8 sm:py-12">
    <section className="rounded-[var(--radius-card)] border border-border bg-card p-6 text-center shadow-brand sm:p-8">
      <span className="inline-flex items-center gap-2 rounded-full bg-gold-soft px-4 py-2 text-xs font-bold text-gold"><Trophy className="size-4" />انتهى التحدي</span>
      <p className="mt-4 text-lg font-bold">{name}</p>
      <p className="mt-2 text-sm text-muted-foreground">وقت الإجابات: {ar((elapsed / 1000).toFixed(2))} ثانية</p>
      <div className="mt-6 font-display text-6xl font-black text-primary">{ar(score)}</div>
      <div className="mt-2 text-sm text-muted-foreground">نقطة</div>
      <h1 className="mt-4 font-display text-3xl font-black">{rankFor(challenge, score, questions.length)}</h1>
      <div className="mt-6 grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-background p-4"><div className="text-xs text-muted-foreground">إجابات صحيحة</div><div className="mt-2 text-xl font-bold">{ar(correctCount)} من {ar(questions.length)}</div></div>
        <div className="rounded-2xl bg-background p-4"><div className="text-xs text-muted-foreground">أفضل نتيجة</div><div className="mt-2 text-xl font-bold">{ar(Math.max(score, best[challenge]))}</div></div>
      </div>
      <div className="mt-5 rounded-2xl border border-border bg-background p-4 text-right"><h2 className="text-sm font-bold">نصيحتك للتحسن</h2><p className="mt-2 text-sm leading-7 text-muted-foreground">{weakestAdvice(mistakes)}</p></div>
      <p className="mt-5 text-sm leading-7 text-muted-foreground">قارن نتيجتك بزملائك في القاعة: صاحب أعلى نتيجة يصبح «بوصلة اليوم».</p>
      <Button className="mt-6 h-[52px] w-full text-base" onClick={() => setScreen("home")}><RotateCcw />العب مرة أخرى</Button>
    </section>
    {competition && <GameStandings competitionId={competition.id} />}
  </main>;

  if (!current) return null;
  const progress = Math.max(0, Math.min(100, (remaining / current.seconds) * 100));
  const solution = "message" in current ? current.message : null;

  return <main dir="rtl" lang="ar" className="mx-auto w-full max-w-[520px] px-4 py-5 sm:py-8">
    <div className="mb-4 flex items-center justify-between gap-3">
      <Button variant="ghost" size="sm" onClick={() => setScreen("home")}><Home />الرئيسية</Button>
      <div className="text-sm font-bold">السؤال {ar(index + 1)} من {ar(questions.length)}</div>
      <div className="rounded-full bg-gold-soft px-3 py-1.5 text-sm font-bold text-gold">{ar(score)} نقطة</div>
    </div>
    {timed && <><div className="rounded-full bg-muted p-1" role="progressbar" aria-label="الوقت المتبقي" aria-valuemin={0} aria-valuemax={current.seconds} aria-valuenow={Math.ceil(remaining)}>
      <div className={`h-2.5 rounded-full transition-[width] duration-100 ${remaining < 5 ? "bg-destructive" : "bg-tech"}`} style={{ width: `${progress}%` }} />
    </div>
    <div className={`mt-2 flex items-center justify-center gap-1.5 text-xs font-bold ${remaining < 5 ? "text-destructive" : "text-muted-foreground"}`}><Timer className="size-4" /><span>{ar(Math.ceil(remaining))} ثانية</span></div></>}

    <section className="mt-5 rounded-[var(--radius-card)] border border-border bg-card p-4 shadow-brand sm:p-6">
      <span className="inline-flex rounded-full bg-tech-soft px-3 py-1 text-xs font-bold text-tech">{current.category}</span>
      <div className="mt-4" data-testid={`question-${current.kind}`}>
        {current.kind === "compass" && <>
          <h1 className="text-xl font-bold leading-8">ما الاتجاه الذي يشير إليه السهم الأخضر؟</h1>
          <CompassDrawing angle={current.direction} />
          <ChoiceList question={current} answered={answered} choice={choice} onChoose={answerChoice} />
        </>}
        {current.kind === "sun" && <>
          <h1 className="text-xl font-bold leading-8">الساعة {current.timeLabel}، وأنت {current.facing ? "تواجه الشمس" : "تعطي ظهرك للشمس"}. إلى أي اتجاه تنظر؟</h1>
          <SunDrawing timeLabel={current.timeLabel} />
          <ChoiceList question={current} answered={answered} choice={choice} onChoose={answerChoice} />
        </>}
        {(current.kind === "path" || current.kind === "arrows") && <>
          {current.kind === "path" ? <>
            <h1 className="text-lg font-bold leading-8">{pathInstruction(current.path)}</h1>
            <p className="mt-2 text-base font-bold">أين تصل؟ اضغط الخانة.</p>
          </> : <>
            <h1 className="text-xl font-bold leading-8">تتبع شفرة الأسهم من نقطة البداية. أين تصل؟</h1>
            <div dir="ltr" className="mt-4 rounded-2xl bg-tech-soft p-4 text-center font-display text-3xl font-black tracking-widest text-tech">{current.encoded}</div>
            <p className="mt-2 text-xs text-muted-foreground">الرقم بعد السهم هو عدد الخانات.</p>
          </>}
          <PathGrid path={current.path} answered={answered} selected={selected} onChoose={answerCell} />
          {current.kind === "arrows" && <ArrowKey />}
        </>}
        {current.kind === "rotate" && <>
          <h1 className="text-xl font-bold leading-8">أدر السهم حتى يشير إلى {directionAt(current.target).name} (<span dir="ltr">{degree(current.target)}</span>) ثم اضغط تأكيد.</h1>
          <CompassDrawing angle={angle} {...(answered ? {} : { onAngle: setAngle })} />
          <div dir="ltr" className="text-center font-display text-4xl font-black text-primary">{degree(angle)}</div>
          <label className="mt-4 block text-xs font-bold">زاوية السهم<input aria-label="زاوية السهم" type="range" min="0" max="359" value={angle} disabled={answered} onChange={(event) => setAngle(Number(event.target.value))} className="mt-3 h-[52px] w-full accent-[var(--primary)]" /></label>
          <Button className="mt-3 h-[52px] w-full" disabled={answered} onClick={answerRotation}><Check />تأكيد</Button>
        </>}
        {(current.kind === "numberCipher" || current.kind === "caesar" || current.kind === "coordinate") && <>
          <h1 className="text-xl font-bold leading-8">فك الرسالة المشفّرة واكتبها بالعربية</h1>
          <div className="mt-5"><CipherKey kind={current.kind} /></div>
          <div dir="ltr" className="mt-5 whitespace-pre-wrap break-words rounded-2xl bg-tech-soft p-4 text-center font-display text-2xl font-black leading-10 text-tech">{current.encoded}</div>
          <form className="mt-5" onSubmit={(event) => { event.preventDefault(); answerCipher(); }}>
            <label className="block text-sm font-bold">إجابتك<Input aria-label="إجابة الشفرة" dir="rtl" value={answerText} disabled={answered} onChange={(event) => setAnswerText(event.target.value)} className="mt-2 h-[52px] text-base" autoComplete="off" /></label>
            <Button type="submit" className="mt-3 h-[52px] w-full" disabled={answered || !answerText.trim()}><KeyRound />تحقق</Button>
          </form>
          {notice && !answered && <p className="mt-3 rounded-xl bg-gold-soft p-3 text-sm leading-6 text-gold" role="status">{notice} <span className="text-xs">المحاولة الأخيرة</span></p>}
        </>}
      </div>

      {stepMutation.isPending && <p role="status" className="mt-4 text-sm">جارٍ حفظ المشاركة…</p>}
      {saveError && <div role="alert" className="mt-4 text-sm text-destructive"><p>{saveError}</p>{!feedback && <Button variant="outline" className="mt-2" disabled={stepMutation.isPending} onClick={() => { const pending = pendingAnswer.current; if (pending) void completeAnswer(pending.correct, pending.timedOut, pending.answer); }}>إعادة حفظ الإجابة</Button>}</div>}

      {feedback && <div aria-live="polite" className={`mt-5 rounded-2xl border p-4 ${feedback.correct ? "border-success/30 bg-success/10" : "border-destructive/30 bg-destructive/10"}`}>
        <div className={`flex items-center gap-2 font-bold ${feedback.correct ? "text-success" : "text-destructive"}`}>
          {feedback.correct ? <CheckCircle2 /> : <XCircle />}
          <span>{feedback.correct ? `إجابة صحيحة، +${ar(feedback.points)}` : feedback.timedOut ? "انتهى الوقت" : "ليست الإجابة الصحيحة"}</span>
        </div>
        <p className="mt-3 text-sm leading-7 text-foreground">{current.explanation}</p>
        {solution && !feedback.correct && <p className="mt-2 rounded-xl bg-card p-3 text-sm font-bold">الحل: {solution}</p>}
        <Button className="mt-4 h-[52px] w-full" disabled={stepMutation.isPending} onClick={() => void nextQuestion()}>{index + 1 === questions.length ? "اعرض النتيجة" : "السؤال التالي"}<ArrowLeft /></Button>
      </div>}
    </section>
  </main>;
}

function ChallengeButton({ icon, title, description, best, onClick, disabled }: { icon: React.ReactNode; title: string; description: string; best: number; onClick: () => void; disabled: boolean }) {
  return <button type="button" disabled={disabled} onClick={onClick} className="group flex min-h-[112px] w-full items-center gap-4 rounded-[var(--radius-card)] border border-border bg-card p-5 text-right shadow-brand transition-colors hover:border-tech focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring disabled:opacity-50">
    <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-tech-soft text-tech [&_svg]:size-7">{icon}</span>
    <span className="min-w-0 flex-1"><span className="block font-display text-xl font-bold">{title}</span><span className="mt-1 block text-xs leading-6 text-muted-foreground">{description}</span>{best > 0 && <span className="mt-2 block text-xs font-bold text-gold">أفضل نتيجة: {ar(best)}</span>}</span>
    <ArrowLeft className="size-5 shrink-0 text-tech transition-transform group-hover:-translate-x-1" />
  </button>;
}

function ChoiceList({ question, answered, choice, onChoose }: { question: Extract<ChallengeQuestion, { kind: "compass" | "sun" }>; answered: boolean; choice: number | null; onChoose: (value: number) => void }) {
  return <div className="mt-4 grid grid-cols-2 gap-2">{question.options.map((option) => {
    const correct = answered && option.angle === question.answer;
    const wrong = answered && choice === option.angle && option.angle !== question.answer;
    return <Button key={option.angle} type="button" variant={correct ? "secondary" : "outline"} disabled={answered} onClick={() => onChoose(option.angle)} className={`h-auto min-h-[60px] whitespace-normal px-2 py-3 text-sm disabled:opacity-100 ${correct ? "border-success bg-success/10 text-success" : wrong ? "border-destructive bg-destructive/10 text-destructive" : ""}`}>
      <span>{option.name}</span><span dir="ltr" className="text-xs opacity-75">{degree(option.angle)}</span>
    </Button>;
  })}</div>;
}

function CompassDrawing({ angle, onAngle }: { angle: number; onAngle?: (angle: number) => void }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const dragging = useRef(false);
  function update(event: ReactPointerEvent<SVGSVGElement>) {
    if (!onAngle) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - (rect.left + rect.width / 2);
    const y = event.clientY - (rect.top + rect.height / 2);
    onAngle(Math.round((Math.atan2(x, -y) * 180 / Math.PI + 360) % 360));
  }
  return <svg ref={svgRef} style={{ direction: "ltr" }} viewBox="0 0 240 240" role="img" aria-label={onAngle ? "بوصلة قابلة للتدوير بالسحب" : `بوصلة تشير إلى زاوية ${ar(angle)} درجة`} className={`mx-auto mt-4 w-full max-w-[280px] ${onAngle ? "touch-none cursor-grab" : ""}`}
    onPointerDown={(event) => { if (!onAngle) return; dragging.current = true; event.currentTarget.setPointerCapture(event.pointerId); update(event); }}
    onPointerMove={(event) => { if (dragging.current) update(event); }}
    onPointerUp={(event) => { dragging.current = false; if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }}
    onPointerCancel={() => { dragging.current = false; }}>
    <circle cx="120" cy="120" r="106" fill="var(--background)" stroke="var(--border)" strokeWidth="3" />
    {Array.from({ length: 16 }, (_, index) => <line key={index} x1="120" y1="18" x2="120" y2={index % 4 === 0 ? "34" : index % 2 === 0 ? "29" : "25"} stroke="var(--foreground)" strokeWidth={index % 4 === 0 ? "3" : "1.5"} transform={`rotate(${index * 22.5} 120 120)`} />)}
    <g fill="var(--foreground)" fontFamily="var(--font-sans)" fontSize="18" fontWeight="700" textAnchor="middle"><text x="120" y="59">ش</text><text x="187" y="127">ق</text><text x="120" y="192">ج</text><text x="53" y="127">غ</text></g>
    <g transform={`rotate(${angle} 120 120)`}><line x1="120" y1="118" x2="120" y2="164" stroke="var(--foreground)" strokeWidth="7" strokeLinecap="round" /><polygon points="120,48 105,125 120,114 135,125" fill="var(--success)" /><circle cx="120" cy="120" r="8" fill="var(--success)" /></g>
  </svg>;
}

function SunDrawing({ timeLabel }: { timeLabel: string }) {
  return <div className="py-4 text-center"><svg style={{ direction: "ltr" }} viewBox="0 0 200 200" role="img" aria-label={`الشمس في الساعة ${timeLabel}`} className="mx-auto size-36">
    {Array.from({ length: 12 }, (_, index) => <line key={index} x1="100" y1="15" x2="100" y2="34" stroke="var(--accent-gold)" strokeWidth="5" strokeLinecap="round" transform={`rotate(${index * 30} 100 100)`} />)}
    <circle cx="100" cy="100" r="43" fill="var(--accent-gold)" opacity="0.9" />
  </svg><div className="font-bold text-gold">{timeLabel}</div></div>;
}

function PathGrid({ path, answered, selected, onChoose }: { path: PathChallenge; answered: boolean; selected: Point | null; onChoose: (point: Point) => void }) {
  const points = pathPoints(path);
  return <div className="mt-4">
    <div className="flex items-center justify-between text-xs text-muted-foreground"><span>الشمال ↑</span><span>كل خانة ١٠ خطوات</span></div>
    <svg style={{ direction: "ltr" }} viewBox="0 0 360 360" role="group" aria-label="شبكة المسار من ست خانات في ست" className="mt-2 w-full rounded-2xl border border-border bg-background">
      {Array.from({ length: 36 }, (_, index) => {
        const x = index % 6, y = Math.floor(index / 6), point = { x, y };
        const correct = answered && samePoint(point, path.end);
        const wrong = answered && samePoint(selected, point) && !samePoint(point, path.end);
        return <g key={index} role="button" tabIndex={answered ? -1 : 0} aria-disabled={answered} aria-label={`الخانة صف ${ar(y + 1)} عمود ${ar(x + 1)}`} data-testid={`grid-cell-${x}-${y}`} className={answered ? "" : "cursor-pointer focus:outline-none"} onClick={() => onChoose(point)} onKeyDown={(event) => { if (!answered && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); onChoose(point); } }}>
          <rect x={x * 60 + 1} y={y * 60 + 1} width="58" height="58" rx="5" fill={correct ? "color-mix(in srgb,var(--success) 22%,var(--card))" : wrong ? "color-mix(in srgb,var(--danger) 22%,var(--card))" : "var(--card)"} stroke="var(--border)" className="focus:outline-none focus-visible:stroke-[var(--primary)] focus-visible:stroke-[3px]" />
          {correct && <text x={x * 60 + 30} y={y * 60 + 39} textAnchor="middle" fontSize="25" fontWeight="700" fill="var(--success)">✕</text>}
          {wrong && <text x={x * 60 + 30} y={y * 60 + 39} textAnchor="middle" fontSize="22" fontWeight="700" fill="var(--danger)">●</text>}
        </g>;
      })}
      {answered && <polyline points={points.map((point) => `${point.x * 60 + 30},${point.y * 60 + 30}`).join(" ")} fill="none" stroke="var(--primary)" strokeWidth="5" strokeDasharray="9 7" strokeLinecap="round" strokeLinejoin="round" pointerEvents="none" />}
      <g pointerEvents="none"><circle cx={path.start.x * 60 + 30} cy={path.start.y * 60 + 30} r="18" fill="var(--success)" /><text x={path.start.x * 60 + 30} y={path.start.y * 60 + 37} textAnchor="middle" fontFamily="var(--font-sans)" fontSize="20" fontWeight="700" fill="var(--on-brand)">ب</text></g>
    </svg>
  </div>;
}

function CipherKey({ kind }: { kind: "numberCipher" | "caesar" | "coordinate" }) {
  if (kind === "coordinate") return <div className="overflow-x-auto"><table className="w-full border-collapse text-center text-xs" aria-label="جدول مربع الإحداثيات"><thead><tr><th className="border border-border bg-muted p-1.5">—</th>{Array.from({ length: 6 }, (_, index) => <th key={index} className="border border-border bg-muted p-1.5">{ar(index + 1)}</th>)}</tr></thead><tbody>{Array.from({ length: 5 }, (_, row) => <tr key={row}><th className="border border-border bg-muted p-1.5">{ar(row + 1)}</th>{Array.from({ length: 6 }, (_, column) => <td key={column} className="border border-border p-2 font-bold">{ALPHABET[row * 6 + column] ?? ""}</td>)}</tr>)}</tbody></table></div>;
  return <div><div className="grid grid-cols-7 gap-1" aria-label={kind === "caesar" ? "جدول مفتاح شفرة قيصر" : "جدول مفتاح شفرة الأرقام"}>{ALPHABET.map((letter, index) => <div key={letter} className="rounded-md border border-border bg-background p-1 text-center"><div className="font-bold">{kind === "caesar" ? ALPHABET[(index + 3) % ALPHABET.length] : letter}</div><div className="text-[10px] text-muted-foreground">{kind === "caesar" ? letter : ar(index + 1)}</div></div>)}</div>{kind === "caesar" && <p className="mt-2 text-[11px] leading-5 text-muted-foreground">الحرف الكبير هو المشفّر، وتحته الحرف الأصلي. الأرقام تبقى كما هي.</p>}</div>;
}

function ArrowKey() {
  const arrows = [["↑", "شمال"], ["↗", "شمال شرق"], ["→", "شرق"], ["↘", "جنوب شرق"], ["↓", "جنوب"], ["↙", "جنوب غرب"], ["←", "غرب"], ["↖", "شمال غرب"]];
  return <div className="mt-3 grid grid-cols-4 gap-1.5" aria-label="مفتاح الأسهم">{arrows.map(([arrow, label]) => <div key={label} className="rounded-lg border border-border bg-background p-2 text-center"><div dir="ltr" className="text-xl font-bold text-tech">{arrow}</div><div className="mt-1 text-[9px] text-muted-foreground">{label}</div></div>)}</div>;
}
