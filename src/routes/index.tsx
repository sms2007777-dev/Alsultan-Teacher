import { createFileRoute } from "@tanstack/react-router";
import { LandingPage } from "@/components/landing/landing-page";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [
    { title: "منصة السلطان المدرسية | مدرستك كاملة في منصة واحدة" },
    { name: "description", content: "منصة مدرسية متكاملة لإدارة الحضور والانضباط والواجبات والاختبارات والجدول المدرسي والتواصل مع أولياء الأمور. اشتراك موحد سنوي 500 ريال سنويًا." },
    { property: "og:title", content: "منصة السلطان المدرسية | مدرستك كاملة في منصة واحدة" },
    { property: "og:description", content: "حضور وواجبات واختبارات وجدول وتعاميم وتقارير وتواصل مع أولياء الأمور في منصة واحدة. اشتراك موحد سنوي 500 ريال سنويًا." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }), component: () => <LandingPage />,
});
