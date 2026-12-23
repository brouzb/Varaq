import { APP_NAME } from '../appConfig';

export type UiLocale = 'en' | 'fa';

export interface UiStrings {
  locale: UiLocale;
  chromeDir: 'ltr' | 'rtl';
  openFile: string;
  openFileShortcut: string;
  navBack: string;
  navForward: string;
  resizeSidebar: string;
  emptyPrimary: string;
  emptySecondary: string;
  emptyHint: string;
  recentFiles: string;
  clearRecent: string;
  removeRecent: string;
  makeDefaultBtn: string;
  makeDefaultHint: string;
  directionAuto: string;
  directionLtr: string;
  directionRtl: string;
  directionGroupLabel: string;
  outline: string;
  noHeadings: string;
  themeAuto: string;
  themeLight: string;
  themeDark: string;
  themeButtonTitle: string;
  zoomIn: string;
  zoomOut: string;
  zoomReset: string;
  findPlaceholder: string;
  findPrevious: string;
  findNext: string;
  findClose: string;
  findNoMatches: string;
  findMatchOf: (current: number, total: number) => string;
  copyCode: string;
  copiedCode: string;
  copySection: (heading: string) => string;
  sectionCopied: string;
  dropOverlayTitle: string;
  dropOverlaySubtitle: string;
  unsupportedFileError: string;
  readFileError: string;
  imageUnavailable: string;
  fileUpdatedNotice: string;
}

const EN_STRINGS: UiStrings = {
  locale: 'en',
  chromeDir: 'ltr',
  openFile: 'Open…',
  openFileShortcut: 'Ctrl+O',
  navBack: 'Back (Alt+Left)',
  navForward: 'Forward (Alt+Right)',
  resizeSidebar: 'Drag to resize outline (double-click to reset)',
  emptyPrimary: 'Drop a Markdown file here',
  emptySecondary: 'فایل مارک‌داون را اینجا رها کنید',
  emptyHint: 'Supports .md, .markdown, and .mdown — 100% offline',
  recentFiles: 'Recent Files',
  clearRecent: 'Clear',
  removeRecent: 'Remove from recent',
  makeDefaultBtn: `Make ${APP_NAME} default for .md`,
  makeDefaultHint: `Opens Windows Default Apps — pick .md and choose ${APP_NAME}`,
  directionAuto: 'Auto',
  directionLtr: 'LTR',
  directionRtl: 'RTL',
  directionGroupLabel: 'Text direction',
  outline: 'Outline',
  noHeadings: 'No headings in this document',
  themeAuto: 'Auto',
  themeLight: 'Light',
  themeDark: 'Dark',
  themeButtonTitle: 'Appearance',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  zoomReset: 'Reset zoom',
  findPlaceholder: 'Find in document…',
  findPrevious: 'Previous match',
  findNext: 'Next match',
  findClose: 'Close search',
  findNoMatches: 'No matches',
  findMatchOf: (current, total) => `${current} / ${total}`,
  copyCode: 'Copy',
  copiedCode: 'Copied',
  copySection: (heading) => `Copy section "${heading}"`,
  sectionCopied: 'Section copied',
  dropOverlayTitle: 'Drop Markdown file to open',
  dropOverlaySubtitle: '.md, .markdown, .mdown',
  unsupportedFileError: 'Unsupported file type. Please open a .md, .markdown, or .mdown file.',
  readFileError: 'Could not open the selected file.',
  imageUnavailable: 'Image unavailable offline or file missing',
  fileUpdatedNotice: 'Updated from disk',
};

const FA_STRINGS: UiStrings = {
  locale: 'fa',
  chromeDir: 'rtl',
  openFile: 'باز کردن…',
  openFileShortcut: 'Ctrl+O',
  navBack: 'بازگشت (Alt+Left)',
  navForward: 'جلو (Alt+Right)',
  resizeSidebar: 'برای تغییر عرض فهرست بکشید (دوبار کلیک برای بازنشانی)',
  emptyPrimary: 'فایل مارک‌داون را اینجا رها کنید',
  emptySecondary: 'Drop a Markdown file here',
  emptyHint: 'پشتیبانی از .md، .markdown و .mdown — کاملاً آفلاین',
  recentFiles: 'فایل‌های اخیر',
  clearRecent: 'پاک کردن',
  removeRecent: 'حذف از فهرست',
  makeDefaultBtn: `انتخاب ${APP_NAME} به‌عنوان پیش‌فرض .md`,
  makeDefaultHint: `تنظیمات برنامه‌های پیش‌فرض ویندوز باز می‌شود؛ پسوند .md را انتخاب کنید`,
  directionAuto: 'خودکار',
  directionLtr: 'چپ‌به‌راست',
  directionRtl: 'راست‌به‌چپ',
  directionGroupLabel: 'جهت متن',
  outline: 'فهرست',
  noHeadings: 'این سند سرفصلی ندارد',
  themeAuto: 'خودکار',
  themeLight: 'روشن',
  themeDark: 'تیره',
  themeButtonTitle: 'پوسته ظاهری',
  zoomIn: 'بزرگ‌نمایی',
  zoomOut: 'کوچک‌نمایی',
  zoomReset: 'اندازه اصلی',
  findPlaceholder: 'جستجو در سند…',
  findPrevious: 'نتیجه قبلی',
  findNext: 'نتیجه بعدی',
  findClose: 'بستن جستجو',
  findNoMatches: 'یافت نشد',
  findMatchOf: (current, total) => `${toPersianDigits(current)} / ${toPersianDigits(total)}`,
  copyCode: 'کپی',
  copiedCode: 'کپی شد',
  copySection: (heading) => `کپی بخش «${heading}»`,
  sectionCopied: 'بخش با تیتر کپی شد',
  dropOverlayTitle: 'فایل مارک‌داون را رها کنید',
  dropOverlaySubtitle: '.md، .markdown، .mdown',
  unsupportedFileError: 'نوع فایل پشتیبانی نمی‌شود. لطفاً فایل .md، .markdown یا .mdown انتخاب کنید.',
  readFileError: 'باز کردن فایل انتخاب‌شده ممکن نشد.',
  imageUnavailable: 'تصویر در دسترس نیست (آفلاین یا یافت نشد)',
  fileUpdatedNotice: 'فایل به‌روزرسانی شد',
};

function toPersianDigits(num: number): string {
  return String(num).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
}

export function resolveUiLocale(systemLocale: string | null | undefined): UiLocale {
  const raw = (systemLocale || navigator.language || 'en').trim().toLowerCase();
  return raw.startsWith('fa') ? 'fa' : 'en';
}

export function getUiStrings(locale: UiLocale): UiStrings {
  return locale === 'fa' ? FA_STRINGS : EN_STRINGS;
}
