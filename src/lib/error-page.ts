import appCss from '../styles.css?url';
import lightLogo from '@/assets/sultan-school-light.png.asset.json';
import darkLogo from '@/assets/sultan-school-dark-transparent.png.asset.json';

export function renderErrorPage(): string {
  return `<!doctype html>
<html lang="ar" dir="rtl">
  <head>
    <meta charset="utf-8" />
    <title>تعذّر تحميل الصفحة | منصة السلطان المدرسية</title>
    <meta name="description" content="تعذّر تحميل صفحة منصة السلطان المدرسية؛ أعد المحاولة أو ارجع للرئيسية." />
    <meta property="og:title" content="تعذّر تحميل الصفحة | منصة السلطان المدرسية" />
    <meta property="og:description" content="أعد المحاولة أو ارجع للرئيسية في منصة السلطان المدرسية." />
    <meta property="og:type" content="website" />
    <meta name="twitter:card" content="summary" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <link rel="stylesheet" href="${appCss}" />
    <script>try { var mode=localStorage.getItem('sultan-appearance'); document.documentElement.classList.toggle('dark',mode==='dark'||(mode!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches)); } catch (_) {}</script>
  </head>
  <body>
    <main class="auth-shell auth-page-layout fallback-page">
      <section class="auth-panel fallback-panel">
        <img class="fallback-logo fallback-light" src="${lightLogo.url}" alt="منصة السلطان المدرسية" />
        <img class="fallback-logo fallback-dark" src="${darkLogo.url}" alt="منصة السلطان المدرسية" />
        <h1>تعذّر تحميل الصفحة</h1>
        <p>حدث خطأ غير متوقع. أعد المحاولة أو ارجع للرئيسية.</p>
        <div class="fallback-actions">
          <button class="fallback-primary" onclick="location.reload()">إعادة المحاولة</button>
          <a class="fallback-secondary" href="/">الرئيسية</a>
        </div>
      </section>
    </main>
  </body>
</html>`;
}
