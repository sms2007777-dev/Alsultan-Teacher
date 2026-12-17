export type Rng = () => number;

export const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
export const ar = (value: number | string) => String(value).replace(/\d/g, (digit) => ARABIC_DIGITS[Number(digit)] ?? digit);
export const degree = (value: number) => `${ar(value)}°`;

export type DirectionInfo = { name: string; angle: number; arrow: string };
export const DIRECTIONS: readonly DirectionInfo[] = [
  { name: "الشمال", angle: 0, arrow: "↑" },
  { name: "الشمال الشرقي", angle: 45, arrow: "↗" },
  { name: "الشرق", angle: 90, arrow: "→" },
  { name: "الجنوب الشرقي", angle: 135, arrow: "↘" },
  { name: "الجنوب", angle: 180, arrow: "↓" },
  { name: "الجنوب الغربي", angle: 225, arrow: "↙" },
  { name: "الغرب", angle: 270, arrow: "←" },
  { name: "الشمال الغربي", angle: 315, arrow: "↖" },
];

export const ALPHABET = [..."ا ب ت ث ج ح خ د ذ ر ز س ش ص ض ط ظ ع غ ف ق ك ل م ن ه و ي".split(" ")];
export const directionAt = (angle: number) => DIRECTIONS.find((direction) => direction.angle === ((angle % 360) + 360) % 360) ?? DIRECTIONS[0]!;
export const angularDifference = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

function pick<T>(items: readonly T[], rng: Rng): T {
  return items[Math.floor(rng() * items.length)] ?? items[0]!;
}

export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}

export function directionOptions(correctAngle: number, rng: Rng): DirectionInfo[] {
  const correct = directionAt(correctAngle);
  const others = shuffle(DIRECTIONS.filter((direction) => direction.angle !== correct.angle), rng).slice(0, 3);
  return shuffle([correct, ...others], rng);
}

export type Point = { x: number; y: number };
export type Move = { name: string; arrow: string; length: number; dx: number; dy: number };
export type PathChallenge = { start: Point; moves: Move[]; end: Point };
const MOVES: readonly Move[] = [
  { name: "شمالاً", arrow: "↑", length: 1, dx: 0, dy: -1 },
  { name: "جنوباً", arrow: "↓", length: 1, dx: 0, dy: 1 },
  { name: "شرقاً", arrow: "→", length: 1, dx: 1, dy: 0 },
  { name: "غرباً", arrow: "←", length: 1, dx: -1, dy: 0 },
];
const DIAGONALS: readonly Move[] = [
  { name: "نحو الشمال الشرقي", arrow: "↗", length: 1, dx: 1, dy: -1 },
  { name: "نحو الجنوب الشرقي", arrow: "↘", length: 1, dx: 1, dy: 1 },
  { name: "نحو الجنوب الغربي", arrow: "↙", length: 1, dx: -1, dy: 1 },
  { name: "نحو الشمال الغربي", arrow: "↖", length: 1, dx: -1, dy: -1 },
];
const samePoint = (a: Point, b: Point) => a.x === b.x && a.y === b.y;
const inside = (point: Point) => point.x >= 0 && point.x < 6 && point.y >= 0 && point.y < 6;

export function createPath(kind: "main" | "diagonal" | "arrows", rng: Rng = Math.random): PathChallenge {
  const count = kind === "diagonal" ? 2 : 3;
  for (let attempt = 0; attempt < 500; attempt += 1) {
    const start = { x: Math.floor(rng() * 6), y: Math.floor(rng() * 6) };
    let current = start;
    let previous = "";
    const moves: Move[] = [];
    let valid = true;
    for (let index = 0; index < count; index += 1) {
      const diagonal = kind === "arrows" ? index === count - 1 : kind === "diagonal" && index === 0;
      const candidates = shuffle((diagonal ? DIAGONALS : MOVES).filter((move) => move.name !== previous), rng);
      let chosen: Move | null = null;
      let next = current;
      for (const move of candidates) {
        const length = 1 + Math.floor(rng() * 3);
        const candidate = { x: current.x + move.dx * length, y: current.y + move.dy * length };
        if (inside(candidate)) { chosen = { ...move, length }; next = candidate; break; }
      }
      if (!chosen) { valid = false; break; }
      moves.push(chosen);
      previous = chosen.name;
      current = next;
    }
    if (valid && moves.length === count && !samePoint(start, current)) return { start, moves, end: current };
  }
  throw new Error("تعذر توليد مسار صالح");
}

export function pathPoints(path: PathChallenge): Point[] {
  const points = [path.start];
  let current = path.start;
  for (const move of path.moves) {
    current = { x: current.x + move.dx * move.length, y: current.y + move.dy * move.length };
    points.push(current);
  }
  return points;
}

export const stepsText = (length: number) => length === 1 ? "خانة واحدة" : length === 2 ? "خانتين" : `${ar(length)} خانات`;
export const moveText = (move: Move) => `${move.name} ${stepsText(move.length)}`;
export const pathInstruction = (path: PathChallenge) => `اتجه ${path.moves.map(moveText).join("، ثم ")}`;
export const arrowCode = (path: PathChallenge) => path.moves.map((move) => `${move.arrow} ${ar(move.length)}`).join("  ");

export function normalizeCipher(value: string): string {
  return value.trim()
    .replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي")
    .replace(/ؤ/g, "و").replace(/ئ/g, "ي").replace(/[ً-ٰٟ]/g, "")
    .replace(/[٠-٩]/g, (digit) => String(ARABIC_DIGITS.indexOf(digit)))
    .replace(/\s+/g, " ");
}

export function numberCipher(message: string): string {
  return message.split(" ").map((word) => [...word].map((letter) => ar(ALPHABET.indexOf(letter) + 1)).join("-")).join(" / ");
}

export function caesarCipher(message: string): string {
  return [...message].map((letter) => {
    const index = ALPHABET.indexOf(letter);
    return index < 0 ? letter : ALPHABET[(index + 3) % ALPHABET.length]!;
  }).join("");
}

export function coordinateCipher(message: string): string {
  return message.split(" ").map((word) => [...word].map((letter) => {
    const index = ALPHABET.indexOf(letter);
    return `${ar(Math.floor(index / 6) + 1)}${ar(index % 6 + 1)}`;
  }).join("-")).join(" / ");
}

export type QuestionCategory = "قراءة البوصلة" | "الشمس" | "اتبع المسار" | "الاتجاهات الفرعية" | "أدر البوصلة" | "شفرة الأرقام" | "قيصر" | "مربع الإحداثيات" | "الأسهم";
type BaseQuestion = { category: QuestionCategory; seconds: number; explanation: string };
export type CompassQuestion = BaseQuestion & { kind: "compass"; direction: number; answer: number; options: DirectionInfo[] };
export type SunQuestion = BaseQuestion & { kind: "sun"; timeLabel: string; facing: boolean; sunDirection: number; answer: number; options: DirectionInfo[] };
export type PathQuestion = BaseQuestion & { kind: "path"; path: PathChallenge; diagonal: boolean };
export type RotateQuestion = BaseQuestion & { kind: "rotate"; target: number };
export type NumberCipherQuestion = BaseQuestion & { kind: "numberCipher"; message: string; encoded: string };
export type CaesarQuestion = BaseQuestion & { kind: "caesar"; message: string; encoded: string };
export type CoordinateQuestion = BaseQuestion & { kind: "coordinate"; message: string; encoded: string };
export type ArrowQuestion = BaseQuestion & { kind: "arrows"; path: PathChallenge; encoded: string };
export type ChallengeQuestion = CompassQuestion | SunQuestion | PathQuestion | RotateQuestion | NumberCipherQuestion | CaesarQuestion | CoordinateQuestion | ArrowQuestion;

const SUN_POSITIONS = [
  { timeLabel: "٦ صباحًا", direction: 90 },
  { timeLabel: "٩ صباحًا", direction: 135 },
  { timeLabel: "١٢ ظهرًا", direction: 180 },
  { timeLabel: "٣ عصرًا", direction: 225 },
  { timeLabel: "٦ مساءً", direction: 270 },
] as const;

export function createDirectionQuestions(rng: Rng = Math.random): ChallengeQuestion[] {
  const questions: ChallengeQuestion[] = [];
  for (let index = 0; index < 3; index += 1) {
    const direction = pick(DIRECTIONS, rng).angle;
    questions.push({ kind: "compass", category: "قراءة البوصلة", seconds: 15, direction, answer: direction, options: directionOptions(direction, rng), explanation: `السهم الأخضر يشير إلى ${directionAt(direction).name} (${degree(direction)}) والحروف على البوصلة: ش شمال، ق شرق، ج جنوب، غ غرب.` });
  }
  for (let index = 0; index < 3; index += 1) {
    const sun = pick(SUN_POSITIONS, rng);
    const facing = rng() < 0.6;
    const answer = facing ? sun.direction : (sun.direction + 180) % 360;
    questions.push({ kind: "sun", category: "الشمس", seconds: 20, timeLabel: sun.timeLabel, facing, sunDirection: sun.direction, answer, options: directionOptions(answer, rng), explanation: `الشمس تشرق من الشرق وتغيب في الغرب. في الساعة ${sun.timeLabel} تكون جهة ${directionAt(sun.direction).name}، وأنت ${facing ? "تواجهها" : "تعطيها ظهرك"} فتنظر نحو ${directionAt(answer).name}.` });
  }
  const mainPath = createPath("main", rng);
  questions.push({ kind: "path", category: "اتبع المسار", seconds: 30, path: mainPath, diagonal: false, explanation: "تتبع الحركات من نقطة البداية خانة بخانة، والشمال دائمًا إلى الأعلى." });
  const diagonalPath = createPath("diagonal", rng);
  questions.push({ kind: "path", category: "الاتجاهات الفرعية", seconds: 30, path: diagonalPath, diagonal: true, explanation: "الاتجاه القطري يحرّكك في المحورين معًا، ثم أكمل الحركة الأصلية والشمال إلى الأعلى." });
  for (let index = 0; index < 2; index += 1) {
    const target = pick(DIRECTIONS, rng).angle;
    questions.push({ kind: "rotate", category: "أدر البوصلة", seconds: 30, target, explanation: `${directionAt(target).name} يساوي ${degree(target)}، والدائرة كاملة ٣٦٠°، والشمال هو الصفر.` });
  }
  return questions;
}

export function createCipherQuestions(rng: Rng = Math.random): ChallengeQuestion[] {
  const numberMessage = pick(["كن مستعدا", "الشمال اولا", "اعرف طريقك", "سر مع طليعتك"], rng);
  const caesarMessage = pick(["سر شرقا 40 مترا", "اتجه شمالا 30 مترا", "اعبر الوادي بحذر"], rng);
  const coordinateMessage = pick(["ابحث خلف التل", "الكنز تحت الشجره", "عد الى نقطه الانطلاق"], rng);
  const arrowPath = createPath("arrows", rng);
  return [
    { kind: "numberCipher", category: "شفرة الأرقام", seconds: 90, message: numberMessage, encoded: numberCipher(numberMessage), explanation: "كل رقم هو ترتيب الحرف في الأبجدية." },
    { kind: "caesar", category: "قيصر", seconds: 90, message: caesarMessage, encoded: caesarCipher(caesarMessage), explanation: "كل حرف مُزاح ٣ مواضع إلى الأمام، فنرجع ٣ حروف لنحصل على الأصل." },
    { kind: "coordinate", category: "مربع الإحداثيات", seconds: 90, message: coordinateMessage, encoded: coordinateCipher(coordinateMessage), explanation: "كل حرف يُقرأ من الجدول: رقم الصف ثم رقم العمود." },
    { kind: "arrows", category: "الأسهم", seconds: 60, path: arrowPath, encoded: arrowCode(arrowPath), explanation: `الشفرة تعني: ${arrowPath.moves.map(moveText).join("، ثم ")}.` },
  ];
}

export function scoreAnswer(correct: boolean, remaining: number, total: number): number {
  if (!correct) return 0;
  const safeRemaining = Math.max(0, Math.min(total, remaining));
  return 100 + Math.round((safeRemaining / total) * 50);
}

export function rankFor(challenge: "questions" | "ciphers", score: number, count: number): string {
  const ratio = score / (count * 150);
  if (challenge === "questions") {
    if (ratio >= 0.8) return "بوصلة اليوم";
    if (ratio >= 0.55) return "دليل الطليعة";
    if (ratio >= 0.3) return "كشاف متقدم";
    return "كشاف مبتدئ";
  }
  if (ratio >= 0.75) return "كاسر الشفرات";
  if (ratio >= 0.45) return "ضابط الاتصال";
  return "مرسال مبتدئ";
}

const ADVICE: Record<QuestionCategory, string> = {
  "قراءة البوصلة": "راجع الاتجاهات الثمانية وزواياها.",
  "الشمس": "راجع جدول موقع الشمس بحسب الساعة.",
  "اتبع المسار": "تدرب على عدّ الخانات واتجاه الشمال إلى الأعلى.",
  "الاتجاهات الفرعية": "تدرب على الاتجاهات القطرية.",
  "أدر البوصلة": "راجع زوايا الاتجاهات: شرق ٩٠° وجنوب ١٨٠° وغرب ٢٧٠°.",
  "شفرة الأرقام": "راجع ترتيب الحروف الأبجدية.",
  "قيصر": "ارجع ٣ حروف لكل حرف مشفّر.",
  "مربع الإحداثيات": "اقرأ رقم الصف ثم رقم العمود.",
  "الأسهم": "تتبع الأسهم خانة بخانة، والشمال إلى الأعلى.",
};

export function weakestAdvice(mistakes: Partial<Record<QuestionCategory, number>>): string {
  const weakest = Object.entries(mistakes).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))[0]?.[0] as QuestionCategory | undefined;
  return weakest ? ADVICE[weakest] : "لم تخطئ في أي سؤال. أحسنت!";
}

export const PUBLIC_GAME_PATH = "/play/directions";
export const PUBLIC_GAME_URL = "https://sultan-vision-platform.lovable.app/play/directions";

export function participantName(value: string): string {
  return value.trim().replace(/\s+/g, " ").slice(0, 40);
}

export function answerElapsed(startedAt: number, answeredAt: number, seconds: number): number {
  return Math.round(Math.max(0, Math.min(seconds * 1000, answeredAt - startedAt)));
}
