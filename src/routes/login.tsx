import { createFileRoute } from "@tanstack/react-router";
import { LoginScreen } from "@/components/login-screen";

export const Route = createFileRoute("/login")({
  head: () => ({ meta: [
    { title: "دخول المعلمين والإداريين | منصة السلطان الذكية" },
    { name: "description", content: "صفحة دخول المعلمين والهيئة الإدارية إلى منصة السلطان الذكية." },
    { property: "og:title", content: "دخول المعلمين والإداريين | منصة السلطان الذكية" },
    { property: "og:description", content: "صفحة دخول المعلمين والهيئة الإدارية إلى منصة السلطان الذكية." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }), component: () => <LoginScreen staff />,
});
