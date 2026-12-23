import { APP_NAME } from '../appConfig';

export type UiLocale = 'en' | 'fa';

export interface UiStrings {
  locale: UiLocale;
  chromeDir: 'ltr' | 'rtl';
  homeBtn: string;
  homeTooltip: string;
  resumeDocPrefix: string;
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
  // Studio & Converter strings
  newNoteBtn: string;
  convertBtn: string;
  modeRead: string;
  modeSplit: string;
  modeEdit: string;
  modeGroupLabel: string;
  saveBtn: string;
  saveAsBtn: string;
  saveCopyBtn: string;
  saveCopyTooltip: string;
  exportHtmlBtn: string;
  templatesBtn: string;
  mdGuideBtn: string;
  mdGuideTitle: string;
  mdGuideSubtitle: string;
  mdGuideInsertBtn: string;
  savedNotice: string;
  saveFailedError: string;
  htmlExportedNotice: string;
  unsavedPrompt: string;
  untitledName: string;
  editorPlaceholder: string;
  statsSummary: (lines: number, words: number, chars: number) => string;
  // Convert panel
  convertTitle: string;
  convertSubtitle: string;
  convertDropTitle: string;
  convertDropHint: string;
  choosePdfEpubFiles: string;
  chooseFolderBtn: string;
  overwriteExistingLabel: string;
  cancelConvertBtn: string;
  convertActivityTitle: string;
  convertEmptyActivity: string;
  convertEditBtn: string;
  convertRevealBtn: string;
  convertProgress: (current: number, total: number, file: string) => string;
  convertDoneNotice: (ok: number, exists: number, skip: number, err: number) => string;
  convertCancelledNotice: string;
  convertQueuedAdded: (added: number, total: number) => string;
  convertAlreadyQueued: string;
  convertNoFilesFound: string;
  statusConverted: string;
  statusExists: string;
  statusSkipped: string;
  statusError: string;
  // Modals
  modalCancel: string;
  tableModalTitle: string;
  tableRowsLabel: string;
  tableColsLabel: string;
  tableInsertBtn: string;
  linkModalTitle: string;
  linkTextLabel: string;
  linkUrlLabel: string;
  linkInsertBtn: string;
  templatesModalTitle: string;
  templatesModalSubtitle: string;
}

const EN_STRINGS: UiStrings = {
  locale: 'en',
  chromeDir: 'ltr',
  homeBtn: 'Home',
  homeTooltip: 'Return to Home & Recent Files',
  resumeDocPrefix: 'Resume: ',
  openFile: 'Open…',
  openFileShortcut: 'Ctrl+O',
  navBack: 'Back (Alt+Left)',
  navForward: 'Forward (Alt+Right)',
  resizeSidebar: 'Drag to resize outline (double-click to reset)',
  emptyPrimary: 'Drop a Markdown, PDF, or EPUB file here',
  emptySecondary: 'فایل مارک‌داون، PDF یا EPUB را اینجا رها کنید',
  emptyHint: 'Read & edit .md or convert PDF/EPUB to Markdown — 100% offline',
  recentFiles: 'Recent Files',
  clearRecent: 'Clear',
  removeRecent: 'Remove from recent',
  makeDefaultBtn: 'Make ' + APP_NAME + ' default for .md',
  makeDefaultHint: 'Opens Windows Default Apps — pick .md and choose ' + APP_NAME,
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
  findMatchOf: (current, total) => String(current) + ' / ' + String(total),
  copyCode: 'Copy',
  copiedCode: 'Copied',
  copySection: (heading) => 'Copy section "' + heading + '"',
  sectionCopied: 'Section copied',
  dropOverlayTitle: 'Drop Markdown, PDF, or EPUB to open or convert',
  dropOverlaySubtitle: '.md, .markdown, .mdown, .pdf, .epub',
  unsupportedFileError: 'Unsupported file type. Open .md/.markdown/.mdown or drop .pdf/.epub to convert.',
  readFileError: 'Could not open the selected file.',
  imageUnavailable: 'Image unavailable offline or file missing',
  fileUpdatedNotice: 'Updated from disk',
  newNoteBtn: 'New .md',
  convertBtn: 'Convert',
  modeRead: 'Read',
  modeSplit: 'Split',
  modeEdit: 'Edit',
  modeGroupLabel: 'Workspace mode',
  saveBtn: 'Save',
  saveAsBtn: 'Save As…',
  saveCopyBtn: 'Save As…',
  saveCopyTooltip: 'Save a copy of this Markdown file to another folder (Ctrl+Shift+S)',
  exportHtmlBtn: 'Export HTML',
  templatesBtn: 'Templates',
  mdGuideBtn: 'MD Guide',
  mdGuideTitle: 'Markdown Capabilities Guide',
  mdGuideSubtitle: 'Click Insert on any feature to see how it works live in your document.',
  mdGuideInsertBtn: 'Insert',
  savedNotice: 'Saved',
  saveFailedError: 'Could not save the file.',
  htmlExportedNotice: 'HTML exported',
  unsavedPrompt: 'You have unsaved changes. Discard them and continue?',
  untitledName: 'Untitled.md',
  editorPlaceholder: 'Start writing Markdown here, or click Templates / MD Guide above to explore features…',
  statsSummary: (lines, words, chars) =>
    'Lines: ' + lines + '  •  Words: ' + words + '  •  Chars: ' + chars,
  convertTitle: 'Convert PDF & EPUB to Markdown',
  convertSubtitle: '100% native Rust offline conversion — outputs .md alongside each source file',
  convertDropTitle: 'Drop PDF/EPUB files or folders anywhere in this window',
  convertDropHint: 'Single dropped PDF/EPUB replaces any existing .md and opens immediately',
  choosePdfEpubFiles: 'Choose PDF / EPUB…',
  chooseFolderBtn: 'Choose Folder…',
  overwriteExistingLabel: 'Overwrite existing .md files',
  cancelConvertBtn: 'Cancel',
  convertActivityTitle: 'Conversion Activity',
  convertEmptyActivity: 'No files converted yet. Pick files or drop a folder to begin.',
  convertEditBtn: 'Open',
  convertRevealBtn: 'Reveal',
  convertProgress: (current, total, file) =>
    'Converting ' + current + ' of ' + total + ' — ' + file,
  convertDoneNotice: (ok, exists, skip, err) =>
    'Done: ' + ok + ' converted, ' + exists + ' kept safe, ' + skip + ' skipped, ' + err + ' errors',
  convertCancelledNotice: 'Conversion cancelled',
  convertQueuedAdded: (added, total) =>
    '+' + added + ' added to end of queue (' + total + ' total)',
  convertAlreadyQueued: 'Already queued for conversion',
  convertNoFilesFound: 'No PDF or EPUB files found to convert',
  statusConverted: 'Converted',
  statusExists: 'Exists',
  statusSkipped: 'Skipped',
  statusError: 'Error',
  modalCancel: 'Close',
  tableModalTitle: 'Insert Markdown Table',
  tableRowsLabel: 'Rows',
  tableColsLabel: 'Columns',
  tableInsertBtn: 'Insert Table',
  linkModalTitle: 'Insert Link',
  linkTextLabel: 'Display Text',
  linkUrlLabel: 'URL',
  linkInsertBtn: 'Insert Link',
  templatesModalTitle: 'Starter Templates',
  templatesModalSubtitle: 'Pick a ready-made layout or start with a blank page.',
};

const FA_STRINGS: UiStrings = {
  locale: 'fa',
  chromeDir: 'rtl',
  homeBtn: 'خانه',
  homeTooltip: 'بازگشت به صفحه اصلی و فایل‌های اخیر',
  resumeDocPrefix: 'بازگشت به: ',
  openFile: 'باز کردن…',
  openFileShortcut: 'Ctrl+O',
  navBack: 'بازگشت (Alt+Left)',
  navForward: 'جلو (Alt+Right)',
  resizeSidebar: 'برای تغییر عرض فهرست بکشید (دوبار کلیک برای بازنشانی)',
  emptyPrimary: 'فایل مارک‌داون، PDF یا EPUB را اینجا رها کنید',
  emptySecondary: 'Drop a Markdown, PDF, or EPUB file here',
  emptyHint: 'خواندن و ویرایش .md یا تبدیل PDF/EPUB به مارک‌داون — ۱۰۰٪ آفلاین',
  recentFiles: 'فایل‌های اخیر',
  clearRecent: 'پاک کردن',
  removeRecent: 'حذف از فهرست',
  makeDefaultBtn: 'انتخاب ' + APP_NAME + ' به‌عنوان پیش‌فرض .md',
  makeDefaultHint: 'تنظیمات برنامه‌های پیش‌فرض ویندوز باز می‌شود؛ پسوند .md را انتخاب کنید',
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
  findMatchOf: (current, total) => toPersianDigits(current) + ' / ' + toPersianDigits(total),
  copyCode: 'کپی',
  copiedCode: 'کپی شد',
  copySection: (heading) => 'کپی بخش «' + heading + '»',
  sectionCopied: 'بخش با تیتر کپی شد',
  dropOverlayTitle: 'فایل مارک‌داون، PDF یا EPUB را رها کنید',
  dropOverlaySubtitle: '.md، .markdown، .mdown، .pdf، .epub',
  unsupportedFileError: 'نوع فایل پشتیبانی نمی‌شود. فایل .md باز کنید یا .pdf/.epub را برای تبدیل رها کنید.',
  readFileError: 'باز کردن فایل انتخاب‌شده ممکن نشد.',
  imageUnavailable: 'تصویر در دسترس نیست (آفلاین یا یافت نشد)',
  fileUpdatedNotice: 'فایل به‌روزرسانی شد',
  newNoteBtn: 'سند جدید',
  convertBtn: 'تبدیل PDF/EPUB',
  modeRead: 'مطالعه',
  modeSplit: 'دوسطحی',
  modeEdit: 'ویرایش',
  modeGroupLabel: 'حالت نمایش',
  saveBtn: 'ذخیره',
  saveAsBtn: 'ذخیره با نام…',
  saveCopyBtn: 'ذخیره در…',
  saveCopyTooltip: 'ذخیره یک نسخه از این فایل در پوشه دیگر (Ctrl+Shift+S)',
  exportHtmlBtn: 'خروجی HTML',
  templatesBtn: 'قالب‌ها',
  mdGuideBtn: 'راهنمای MD',
  mdGuideTitle: 'آشنایی بصری با قابلیت‌های مارک‌داون',
  mdGuideSubtitle: 'روی «درج» در هر کارت کلیک کنید تا نمونه آن را زنده در سند خود ببینید.',
  mdGuideInsertBtn: 'درج',
  savedNotice: 'ذخیره شد',
  saveFailedError: 'ذخیره فایل با خطا مواجه شد.',
  htmlExportedNotice: 'خروجی HTML ذخیره شد',
  unsavedPrompt: 'تغییرات ذخیره‌نشده دارید. بدون ذخیره ادامه می‌دهید؟',
  untitledName: 'Untitled.md',
  editorPlaceholder: 'اینجا بنویسید یا از نوار بالا «قالب‌ها» یا «راهنمای MD» را باز کنید…',
  statsSummary: (lines, words, chars) =>
    'خط: ' +
    toPersianDigits(lines) +
    '  •  کلمه: ' +
    toPersianDigits(words) +
    '  •  کاراکتر: ' +
    toPersianDigits(chars),
  convertTitle: 'تبدیل PDF و EPUB به مارک‌داون',
  convertSubtitle: 'موتور بومی و کاملاً آفلاین Rust — خروجی .md کنار فایل اصلی ساخته می‌شود',
  convertDropTitle: 'فایل‌ها یا پوشه‌های PDF و EPUB را در هر جای پنجره رها کنید',
  convertDropHint: 'درگ تک‌فایل PDF/EPUB فایل .md قبلی را جایگزین کرده و بلافاصله باز می‌کند',
  choosePdfEpubFiles: 'انتخاب PDF / EPUB…',
  chooseFolderBtn: 'انتخاب پوشه…',
  overwriteExistingLabel: 'رونویسی روی فایل‌های .md موجود',
  cancelConvertBtn: 'توقف',
  convertActivityTitle: 'گزارش تبدیل‌ها',
  convertEmptyActivity: 'هنوز فایلی تبدیل نشده است. فایل انتخاب کنید یا پوشه را بکشید.',
  convertEditBtn: 'باز کردن',
  convertRevealBtn: 'نمایش پوشه',
  convertProgress: (current, total, file) =>
    'در حال تبدیل ' + toPersianDigits(current) + ' از ' + toPersianDigits(total) + ' — ' + file,
  convertDoneNotice: (ok, exists, skip, err) =>
    'پایان: ' +
    toPersianDigits(ok) +
    ' تبدیل، ' +
    toPersianDigits(exists) +
    ' حفظ‌شده، ' +
    toPersianDigits(skip) +
    ' ردشده، ' +
    toPersianDigits(err) +
    ' خطا',
  convertCancelledNotice: 'تبدیل متوقف شد',
  convertQueuedAdded: (added, total) =>
    toPersianDigits(added) + ' فایل به انتهای صف اضافه شد (مجموع ' + toPersianDigits(total) + ')',
  convertAlreadyQueued: 'این فایل‌ها از قبل در صف تبدیل هستند',
  convertNoFilesFound: 'هیچ فایل PDF یا EPUB قابل تبدیلی یافت نشد',
  statusConverted: 'تبدیل شد',
  statusExists: 'موجود است',
  statusSkipped: 'رد شد',
  statusError: 'خطا',
  modalCancel: 'بستن',
  tableModalTitle: 'درج جدول مارک‌داون',
  tableRowsLabel: 'تعداد سطر',
  tableColsLabel: 'تعداد ستون',
  tableInsertBtn: 'درج جدول',
  linkModalTitle: 'درج لینک',
  linkTextLabel: 'متن نمایشی',
  linkUrlLabel: 'آدرس (URL)',
  linkInsertBtn: 'درج لینک',
  templatesModalTitle: 'قالب‌های آماده',
  templatesModalSubtitle: 'یک ساختار آماده انتخاب کنید یا با صفحه خالی شروع کنید.',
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
