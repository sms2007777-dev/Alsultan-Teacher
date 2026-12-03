import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { ConductMonthly } from "@/components/conduct-monthly";
import { getConductOverview } from "@/lib/conduct-monthly.functions";
import { Button } from "@/components/ui/button";

const overviewOptions = (userId: string) => queryOptions({ queryKey: ["conduct-overview", userId], queryFn: () => getConductOverview(), staleTime: 0 });

export const Route = createFileRoute("/_authenticated/discipline_/conduct")({
  loader: ({ context }) => context.queryClient.ensureQueryData(overviewOptions(context.user.id)),
  head: () => ({ meta: [
    { title: "متابعة السلوك الوظيفي | منصة السلطان المدرسية" },
    { name: "description", content: "تقييم السلوك الوظيفي الشهري ومؤشرات الالتزام والإقرارات والإفصاحات ونتائج الموظف الخاصة." },
    { property: "og:title", content: "متابعة السلوك الوظيفي | منصة السلطان المدرسية" },
    { property: "og:description", content: "متابعة شهرية آمنة للمعلمين والإداريين مع سجل ملاحظات خاص بالإدارة." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  errorComponent: () => <div className="space-y-4 p-8 text-center"><p className="text-destructive">تعذر تحميل السلوك الوظيفي. حاول مرة أخرى.</p><Button onClick={() => window.location.reload()}>إعادة المحاولة</Button></div>,
  component: ConductPage,
});
function ConductPage() {
  const { user } = Route.useRouteContext();
  const { data } = useSuspenseQuery(overviewOptions(user.id));
  const qc = useQueryClient();
  return <ConductMonthly data={data} refresh={() => qc.invalidateQueries({ queryKey: ["conduct-overview", user.id] })} />;
}
