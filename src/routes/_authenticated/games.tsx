import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Copy, Download, ExternalLink, Gamepad2, MessageCircle, QrCode } from "lucide-react";
import { useState } from "react";
import QRCode from "qrcode";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { participationAccess } from "@/lib/school-participation.functions";
import { PUBLIC_GAME_URL } from "@/lib/direction-challenge";

export const Route = createFileRoute("/_authenticated/games")({
  beforeLoad: async () => ({ canManageGames: await participationAccess() }),
  head: () => ({
    meta: [
      { title: "الألعاب | منصة السلطان المدرسية" },
      { name: "description", content: "إدارة مشاركة لعبة تحدي الاتجاهات بالرابط أو رمز الاستجابة السريع." },
      { property: "og:title", content: "الألعاب | منصة السلطان المدرسية" },
      { property: "og:description", content: "مشاركة تحدي الاتجاهات مع المشاركين." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: GamesPage,
});

function GamesPage() {
  const { canManageGames } = Route.useRouteContext();
  const [qr, setQr] = useState("");
  const [busy, setBusy] = useState(false);
  const [timed, setTimed] = useState(true);
  const gameUrl = timed ? PUBLIC_GAME_URL : `${PUBLIC_GAME_URL}?timer=off`;

  async function makeQr() {
    setBusy(true);
    try { setQr(await QRCode.toDataURL(gameUrl, { width: 360, margin: 2, errorCorrectionLevel: "M" })); }
    catch { toast.error("تعذر إنشاء الباركود؛ حاول مرة أخرى"); }
    finally { setBusy(false); }
  }

  if (!canManageGames) return <main dir="rtl" className="mx-auto max-w-2xl space-y-5 px-5 py-8">
    <Button asChild variant="outline" size="icon"><Link to="/dashboard" aria-label="العودة إلى الرئيسية"><ArrowRight /></Link></Button>
    <h1 className="font-display text-2xl font-bold">الألعاب</h1>
    <p className="rounded-2xl border border-border bg-card p-6 text-sm leading-7 text-muted-foreground">هذه الصفحة خاصة بصاحب المنصة.</p>
  </main>;

  return <main dir="rtl" className="min-h-screen bg-background text-foreground">
    <header className="border-b border-border bg-card"><div className="mx-auto flex max-w-5xl items-center gap-3 px-5 py-4 sm:px-8">
      <Button asChild variant="outline" size="icon"><Link to="/dashboard" aria-label="العودة إلى الرئيسية"><ArrowRight /></Link></Button>
      <span className="text-sm text-muted-foreground">الألعاب</span>
    </div></header>
    <div className="mx-auto max-w-5xl px-5 py-8 sm:px-8">
      <div className="flex items-center gap-3"><span className="grid size-12 place-items-center rounded-2xl bg-tech-soft text-tech"><Gamepad2 className="size-7" /></span><div><h1 className="font-display text-2xl font-bold sm:text-3xl">الألعاب</h1><p className="mt-1 text-sm text-muted-foreground">أنشطة تفاعلية جاهزة للمشاركة</p></div></div>
      <section className="mt-7 rounded-[var(--radius-card)] border border-border bg-card p-5 shadow-brand sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4"><div><span className="text-xs font-bold text-tech">جلسة الاتجاهات وتحديد المسارات</span><h2 className="mt-2 font-display text-2xl font-bold">تحدي الاتجاهات</h2><p className="mt-2 max-w-2xl text-sm leading-7 text-muted-foreground">تحدي الأسئلة وتحدي الشفرات للقادة والمشاركين. يعمل على الجوال دون تسجيل دخول.</p></div><Button asChild variant="outline" className="min-h-[52px]"><Link to="/play/directions" search={timed ? {} : { timer: "off" }} target="_blank"><ExternalLink />فتح اللعبة</Link></Button></div>
        <div className="mt-6 border-t border-border pt-6"><h3 className="font-bold">مشاركة اللعبة</h3><p className="mt-1 text-xs leading-6 text-muted-foreground">أرسل الرابط مباشرة أو اعرض الباركود ليمسحه المشاركون بهواتفهم.</p>
          <label className="mt-4 flex min-h-[52px] items-center gap-3 text-sm font-bold"><input type="checkbox" checked={timed} onChange={(event) => { setTimed(event.target.checked); setQr(""); }} />بمؤقت لكل سؤال وصوت عند انتهاء الوقت</label>
          <Input readOnly dir="ltr" aria-label="رابط تحدي الاتجاهات" value={gameUrl} className="mt-4 h-[52px] text-xs sm:text-sm" />
          <div className="mt-3 flex flex-wrap gap-2">
            <Button className="min-h-[52px]" onClick={() => void navigator.clipboard.writeText(gameUrl).then(() => toast.success("نُسخ رابط اللعبة"), () => toast.error("انسخ الرابط من الحقل"))}><Copy />نسخ الرابط</Button>
            <Button asChild variant="outline" className="min-h-[52px]"><a href={`https://wa.me/?text=${encodeURIComponent(`شارك في تحدي الاتجاهات:\n${gameUrl}`)}`} target="_blank" rel="noopener noreferrer"><MessageCircle />إرسال عبر واتساب</a></Button>
            <Button variant="outline" className="min-h-[52px]" loading={busy} onClick={() => void makeQr()}><QrCode />{qr ? "تحديث الباركود" : "إنشاء الباركود"}</Button>
          </div>
          {qr && <div className="mt-6 w-fit rounded-2xl border border-border bg-card p-4 text-center"><img src={qr} alt="باركود تحدي الاتجاهات" className="size-64 max-w-full" /><p className="mt-3 text-sm font-bold">امسح الباركود لفتح تحدي الاتجاهات</p><Button asChild variant="outline" className="mt-4 min-h-[52px]"><a href={qr} download="تحدي-الاتجاهات.png"><Download />تنزيل الباركود</a></Button></div>}
        </div>
      </section>
    </div>
  </main>;
}
