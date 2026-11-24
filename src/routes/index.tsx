import { createFileRoute } from "@tanstack/react-router";
import { LoginScreen } from "@/components/login-screen";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [
    { title: "تسجيل الدخول | منصة السلطان المدرسية" },
    { name: "description", content: "الدخول الآمن إلى منصة السلطان المدرسية لإدارة الشؤون التعليمية." },
    { property: "og:title", content: "تسجيل الدخول | منصة السلطان المدرسية" },
    { property: "og:description", content: "الدخول الآمن إلى منصة السلطان المدرسية لإدارة الشؤون التعليمية." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }), component: () => <LoginScreen />,
});
