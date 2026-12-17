import { createFileRoute } from "@tanstack/react-router";
import { DirectionChallenge } from "@/components/direction-challenge";
import { useSuspenseQuery, queryOptions } from "@tanstack/react-query";
import { getGameCompetition } from "@/lib/direction-competition.functions";

const competitionQuery = (id: string) => queryOptions({ queryKey: ["game-competition", id], queryFn: () => getGameCompetition({ data: { id } }) });

export const Route = createFileRoute("/play/directions")({
  validateSearch: (search: Record<string, unknown>): { timer?: string; competition?: string } => ({
    ...(search["timer"] === "off" ? { timer: "off" } : {}),
    ...(typeof search["competition"] === "string" ? { competition: search["competition"] } : {}),
  }),
  loaderDeps: ({ search }) => ({ competition: search.competition }),
  loader: async ({ context, deps }) => { if (deps.competition) await context.queryClient.ensureQueryData(competitionQuery(deps.competition)); },
  errorComponent: () => <main dir="rtl" className="mx-auto max-w-lg p-8"><h1 className="text-xl font-bold">تعذر فتح المسابقة</h1><p className="mt-4">تأكد من الرابط واتصال الإنترنت ثم أعد فتح الصفحة.</p></main>,
  notFoundComponent: () => <p dir="rtl">المسابقة غير موجودة</p>,
  head: () => ({
    meta: [
      { title: "تحدي الاتجاهات | منصة السلطان المدرسية" },
      { name: "description", content: "لعبة عربية تفاعلية للتدرب على الاتجاهات وتحديد المسارات وفك الشفرات، دون تسجيل دخول." },
      { property: "og:title", content: "تحدي الاتجاهات" },
      { property: "og:description", content: "اختر تحدي الأسئلة أو الشفرات، أجب قبل انتهاء الوقت، وتعرف على السبب بعد كل إجابة." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PlayDirections,
});

function PlayDirections() {
  const { timer, competition } = Route.useSearch();
  if (competition) return <CompetitionGame id={competition} />;
  return <DirectionChallenge timed={timer !== "off"} />;
}

function CompetitionGame({ id }: { id: string }) {
  const { data } = useSuspenseQuery(competitionQuery(id));
  return <DirectionChallenge key={id} timed={data.timed} competition={data} />;
}
