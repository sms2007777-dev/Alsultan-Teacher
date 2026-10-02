# ربط الدخول بين منصة السلطان الذكية والمنصة الأخرى

## الهدف
- يدخل المعلم منصة السلطان الذكية مرة واحدة، ثم يضغط زرًا فيدخل المنصة الأخرى (sultan-smart.shop) دون كتابة البريد وكلمة المرور.
- يظهر في كل منصة زر للانتقال إلى الأخرى.

## ما سيحدث في منصة السلطان الذكية (هذا المشروع)
1. تفعيل منصة السلطان كـ«جهة دخول» تستطيع المنصة الأخرى الاعتماد عليها.
2. إضافة صفحة موافقة عربية بسيطة: «المنصة الأخرى تطلب الدخول بحسابك — موافقة / رفض». إن لم يكن المعلم مسجلًا يُحوَّل إلى صفحة /login ثم يعود.
3. تعديل زر «الدخول إلى المنصة الأخرى» ليفتح صفحة دخول المنصة الأخرى مباشرة بزر «الدخول بحساب منصة السلطان».
4. تجربة الصفحة بحساب معلم.

## ما يجب في المنصة الأخرى (مشروع منفصل)
لا أستطيع التعديل على مشروع آخر من هنا. سأكتب لك رسالة جاهزة تنسخها وتلصقها في محادثة المشروع الآخر، تطلب:
- زر «الدخول بحساب منصة السلطان» في صفحة الدخول، يربطه بمنصة السلطان كجهة دخول.
- عند أول دخول يُنشأ للمعلم حساب بنفس بريده تلقائيًا، أو يُربط بحسابه الموجود بنفس البريد.
- زر في الواجهة «العودة إلى منصة السلطان الذكية».

## ملاحظات
- يعمل الدخول التلقائي فقط بعد نشر المنصتين.
- إن كان للمعلم حساب سابق في المنصة الأخرى ببريد مختلف، فسيُنشأ له حساب جديد.

## Technical details
- `supabase--configure_oauth_server` (consent path `/.lovable/oauth/consent`, dynamic registration on).
- New public route `src/routes/[.]lovable/oauth/consent.tsx`: reads `authorization_id`, uses `supabase.auth.oauth.getAuthorizationDetails / approveAuthorization / denyAuthorization`; unauthenticated → `/login?redirect=...`, LoginScreen honors a sanitized same-origin redirect.
- Other project: OIDC client against this project's auth issuer, auto-provision by email; instructions delivered as copy-paste prompt.
