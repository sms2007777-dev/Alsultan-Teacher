import { createFileRoute } from "@tanstack/react-router";
import { LoginScreen } from "@/components/login-screen";

export const Route = createFileRoute("/login")({
  head: () => ({ meta: [
    { title: "دخول المعلمين | منصة السلطان المدرسية" },
    { name: "description", content: "صفحة دخول المعلمين إلى منصة السلطان المدرسية." },
    { property: "og:title", content: "دخول المعلمين | منصة السلطان المدرسية" },
    { property: "og:description", content: "صفحة دخول المعلمين إلى منصة السلطان المدرسية." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }), component: () => <LoginScreen staff />,
});
