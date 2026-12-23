# آزمایش کد، مسیرها و عبارت‌های فنی در متن فارسی

بلوک‌های کد، کدهای درون‌خطی (`inline code`)، نشانی‌های وب، مسیرهای فایل و عبارت‌های ریاضی همواره باید چپ‌به‌راست (LTR) و چپ‌چین بمانند، حتی در اسناد کاملاً فارسی.

## مسیرهای فایل و نشانی‌های وب

برای بررسی پیکربندی، فایل `C:\Users\Ali\Documents\notes.md` یا مسیر نسبی `./samples/fa.md` و همچنین نشانی `https://example.com/docs/v2?lang=fa&page=1#rtl` را بررسی کنید. همچنین مسیر ساده C:\Windows\System32 یا ./assets/diagram.png درون متن نیز باید چپ‌به‌راست نمایش داده شود.

نشانی مستقیم در متن: https://github.com/rastikerdar/vazirmatn?tab=readme-ov-file#usage را ببینید.

## عبارت‌های ریاضی و نشانه‌گذاری فنی

در تحلیل الگوریتم، پیچیدگی زمانی برابر با O(n log n) است و رابطه x = a + b * c برقرار می‌باشد. میزان پیشرفت 100% در نسخه v0.1.0 ثبت شد.

- `Ctrl+O`: باز کردن سند جدید از سیستم
- `Ctrl+F`: جستجو در متن سند (با پشتیبانی از ارقام فارسی و انگلیسی)
- `Ctrl+P`: چاپ یا ذخیره خروجی به صورت PDF

## بلوک کد TypeScript (ارقام باید لاتین بمانند)

```typescript
interface DocumentMeta {
  version: number;
  direction: 'auto' | 'rtl' | 'ltr';
  ports: number[];
}

const config: DocumentMeta = {
  version: 2026,
  direction: 'rtl',
  ports: [1420, 8080, 443],
};

console.log(`Loaded v${config.version} on port ${config.ports[0]}`);
```

## بلوک کد JSON و دستور ترمینال

```json
{
  "productName": "MDView",
  "version": "0.1.0",
  "offline": true,
  "maxRecentFiles": 10
}
```

```bash
npm test && npm run build
```
