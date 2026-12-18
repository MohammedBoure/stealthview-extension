# shared/

وحدات JavaScript (ES Modules) المشتركة لإدارة الإعدادات المحلية:

- `defaults.js`: القيم الافتراضية لجميع إعدادات الإضافة ودالة التحقق والتنقية `sanitizeSettings()`.
- `storage.js`: واجهة القراءة والكتابة والمزامنة اللحظية فوق `chrome.storage.local` / `browser.storage.local` دون أي طلبات شبكية.
