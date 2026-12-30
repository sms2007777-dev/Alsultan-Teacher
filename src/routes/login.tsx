import { createFileRoute } from "@tanstack/react-router";
import { LoginScreen } from "@/components/login-screen";

export const Route = createFileRoute("/login")({
  head: () => ({ meta: [
    { title: "دخول المنصة | منصة السلطان المدرسية" },
    { name: "description", content: "الدخول الآمن إلى منصة السلطان المدرسية للإدارة والمعلمين، والطالب وولي الأمر عبر الرابط الخاص من المدرسة." },
    { property: "og:title", content: "دخول المنصة | منصة السلطان المدرسية" },
    { property: "og:description", content: "الدخول الآمن إلى منصة السلطان المدرسية للإدارة والمعلمين." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }), component: () => <LoginScreen />,
});
