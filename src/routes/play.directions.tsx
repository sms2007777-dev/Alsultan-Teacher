import { createFileRoute } from "@tanstack/react-router";
import { DirectionChallenge } from "@/components/direction-challenge";

export const Route = createFileRoute("/play/directions")({
  validateSearch: (search: Record<string, unknown>): { timer?: string } =>
    search["timer"] === "off" ? { timer: "off" } : {},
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
  const { timer } = Route.useSearch();
  return <DirectionChallenge timed={timer !== "off"} />;
}
