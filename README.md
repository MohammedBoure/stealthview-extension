# StealthView — Local Visual Privacy Shield (Manifest V3)

إضافة متصفح محلية بالكامل (**Zero Network Requests**) تحمي الخصوصية البصرية عند استخدام الحاسوب بوجود أشخاص آخرين:

- **وضع يوتيوب (Audio-First Stealth):** إخفاء الفيديو والصور المصغرة وصور القنوات والشورتس والمشغل المصغر دون إيقاف الصوت أو تعطيل أزرار التحكم، مع تمويه بيانات مشغل النظام (`MediaSession`).
- **وضع فيسبوك وماسنجر (Chat Privacy Shield):** تضبيب قائمة المحادثات وترويسة الدردشة والرسائل والوسائط ونوافذ الدردشة العائمة بالاعتماد على المحددات الدلالية (`ARIA roles`) فقط، مع 3 أوضاع كشف ذكية (`Hover`، `Alt + Hover`، `Strict Lock`).
- **التمويه العام ووضع الطوارئ:** تمويه عنوان التبويب والأيقونة بأيقونة محايدة محلية، وشاشة طوارئ فورية (`Alt + Shift + P`) مع كتم الصوت اختيارياً.

---

## هيكل المجلد الرئيسي

- `manifest.json`: ملف تعريف الإضافة المتوافق مع Manifest V3 بأقل صلاحيات (`storage` فقط) والنطاقات المستهدفة واختصارات لوحة المفاتيح.
- `background.js`: العامل الخلفي (Service Worker) لتهيئة الإعدادات الافتراضية وتمرير اختصارات لوحة المفاتيح (`Alt+Shift+S` و`Alt+Shift+P`) إلى التبويب النشط.
- `shared/`: وحدات الإعدادات الافتراضية والتخزين المحلي المشتركة (ES Modules).
- `content/`: سكربتات وأنماط الحقن الفوري (`document_start`) لوحدات التمويه العام ويوتيوب وفيسبوك وماسنجر.
- `popup/`: واجهة التحكم المنبثقة (عرض `320px` بوضع داكن هادئ).
- `assets/`: الأيقونات المحلية والأيقونة المحايدة للتمويه.

---

## خطوات التحميل المحلي (Load Unpacked)

### 1. Chrome / Edge / Brave
1. افتح صفحة الإضافات في المتصفح:
   - **Chrome:** `chrome://extensions`
   - **Edge:** `edge://extensions`
   - **Brave:** `brave://extensions`
2. فعّل خيار **وضع المطور (Developer mode)** من الزاوية العلوية.
3. اضغط على **تحميل إضافة غير مضغوطة (Load unpacked)**.
4. اختر المجلد `stealthview-extension/`.
5. ستظهر إضافة **StealthView** جاهزة للعمل فوراً بدون الحاجة لإعادة تحميل التبويبات بعد تعديل الإعدادات.

### 2. Firefox (الإصدار 128 فأحدث)
تدعم الإضافة `world: "MAIN"` في Firefox 128+، وتحتوي على `browser_specific_settings.gecko` في `manifest.json`.
1. افتح `about:debugging#/runtime/this-firefox`.
2. اضغط على **Load Temporary Add-on...** واختر `manifest.json`.
> **ملاحظة:** إذا استخدمت نسخة Firefox لا تدعم `background.service_worker` مباشرة، استبدل حقل `"service_worker": "background.js"` داخل `manifest.json` بـ `"scripts": ["background.js"]`.

---

## اختصارات لوحة المفاتيح

| الاختصار | الوظيفة |
| :--- | :--- |
| `Alt + Shift + S` | تفعيل/تعطيل وضع التخفي في التبويب الحالي فقط |
| `Alt + Shift + P` | تفعيل/إلغاء وضع الطوارئ الفوري (Panic Overlay) |

---

## دليل صيانة وتحديث محددات فيسبوك وماسنجر مستقبلاً

تلتزم الإضافة بعدم استخدام أسماء الأصناف المشفرة العشوائية (مثل `.x1lliihq`) لأنها تتغير مع كل تحديث من فيسبوك. بدلاً من ذلك، تعتمد ملفات `content/facebook.css` و`content/facebook.js` حصراً على:

1. **سمات الوصول الدلالية (ARIA Roles):**
   - `[role="navigation"]`، `[role="grid"]`، `[role="row"]`، `[role="main"]`، `[role="complementary"]`، `[role="dialog"]`، `[role="textbox"]`، `[role="heading"]`.
2. **الروابط والوسوم البنيوية:**
   - `a[href*="/t/"]`، `a[href*="/messages/"]`، `img`، `svg image`، `video`، `h1/h2/h3`، `header`.

### خطوات التحديث إذا غيّر فيسبوك البنية الدلالية:
1. افتح ماسنجر أو فيسبوك واضغط `F12` لفتح أدوات المطور (`Elements`).
2. افحص العنصر الذي تغير سلوكه وتحقّق من أقرب سمة `role="..."` أو رابط دلالي (`href*="..."`) أو وسم بنيوي (`header` / `h2`) يحيط به.
3. حدّث الدالة `tagSemanticSubtree()` أو `inspectDialog()` في [content/facebook.js](content/facebook.js) لوسم العنصر بالسمة المستقرة `data-sv-fb-role="..."` (مثل `chatlist-row` أو `chat-header` أو `msg-row`).
4. إذا لزم الأمر، أضف المحدد الدلالي الجديد في [content/facebook.css](content/facebook.css) تحت القسم المناسب وأضف قاعدة الكشف المقابلة له في وضعي `hover` و`alt-hover`.
5. أعد تحميل الإضافة من `chrome://extensions` عبر زر التحديث الدائري.
