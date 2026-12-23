---
title: Mixed Bilingual Document
author: MDView QA
---

# مستند دوزبانه — Bilingual RTL/LTR Test

این سند برای آزمایش ترکیب هم‌زمان زبان فارسی و انگلیسی در یک فایل Markdown طراحی شده است. در یک پاراگراف فارسی، کلمات فنی مانند TypeScript، React.js، Node.js، C++ و C# نباید ترتیب نقطه‌گذاری جمله را برهم بزنند.

This paragraph is written purely in English inside an RTL document. Because each block uses `dir="auto"`, it automatically switches to left-to-right alignment with Inter typography and 1.7 line height!

## ترکیب نشانه‌گذاری و میان‌برها

برای باز کردن فایل جدید از میان‌بر Ctrl+O استفاده کنید، یا فایل README.md و package.json را در پوشه پروژه بررسی نمایید. تابع calculateTotal(price, tax) مقدار 15000 را برمی‌گرداند.

> **English Callout inside RTL Document:** When a blockquote starts with strong Latin characters, `dir="auto"` detects LTR, while a blockquote starting with Persian keeps RTL.

> **نقل‌قول دوزبانه:** استفاده از کتابخانه `markdown-it` همراه با DOMPurify امنیت کامل را در برابر تزریق کد تضمین می‌کند.

### فهرست دوزبانه

- پشتیبانی کامل از استاندارد Unicode Bidirectional Algorithm
- English item starting with Latin script stays properly left-aligned
- ادغام فونت‌های Vazirmatn و Inter از طریق unicode-range در یک پاراگراف
