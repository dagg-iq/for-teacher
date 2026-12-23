/**
 * اختبار المسارات التفاعلية على نسخة الويب:
 *   node e2e/flows.cjs /tmp/web
 * ١) إنشاء ملف + صف + طلاب بلصق قائمة   ٢) سجل من قالب   ٣) إدخال سريع   ٤) الإدخال الصوتي (بالكتابة)
 * ٥) المعادلة تُحسب   ٦) الحضور   ٧) الجدول
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { readTable } = require('./store.cjs');

const dir = process.argv[2] || '/tmp/web';
const shots = process.env.SHOTS || path.join(__dirname, 'shots');
fs.mkdirSync(shots, { recursive: true });
const types = { '.js': 'text/javascript', '.html': 'text/html', '.png': 'image/png', '.otf': 'font/otf', '.ico': 'image/x-icon', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  let f = path.join(dir, decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(dir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(dir, 'index.html');
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

let failed = 0;
const ok = (cond, msg) => { console.log(cond ? '✓' : '✗', msg); if (!cond) failed++; };

(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-IQ' })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const db = (t) => readTable(page, t);
  const wait = (ms = 400) => page.waitForTimeout(ms);
  const click = async (text, exact = true) => { await page.getByText(text, { exact }).first().click(); await wait(); };

  // ١) الترحيب والملف
  await page.goto(base + '/', { waitUntil: 'networkidle' });
  await wait(1200);
  await click('لنبدأ');
  await page.getByPlaceholder('مثال: محمد حازم').fill('زينب كاظم');
  await click('ست');
  await click('الكيمياء');
  await click('ابدأ');
  await wait(800);
  ok(page.url().endsWith('/'), 'الملف حُفظ والانتقال للرئيسية');
  const settings = await page.evaluate(() => JSON.parse(localStorage.getItem('nahj.settings') || '{}'));
  ok(settings.profile?.name === 'زينب كاظم' && settings.profile?.gender === 'f', 'الاسم واللقب محفوظان');

  // صف جديد
  await page.goto(base + '/class/new', { waitUntil: 'networkidle' });
  await wait(800);
  await click('الرابع العلمي');
  await click('ب');
  await click('إضافة الصف');
  await wait(800);
  const sections = await db('sections');
  ok(sections.length === 2 && sections.map((s) => s.name).sort().join() === ['أ', 'ب'].sort().join(), 'أُنشئ الصف بشعبتين أ و ب');
  const sec = sections.find((s) => s.name === 'أ');

  // لصق قائمة
  await page.goto(base + `/section/import?id=${sec.id}`, { waitUntil: 'networkidle' });
  await wait(800);
  await page.locator('textarea').first().fill('١- أحمد علي حسين\n٢- علي حسن كاظم\n٣- مصطفى كريم ناصر\n٤- أحمد عادل مهدي\n٥- زيد خالد\n٢- علي حسن كاظم');
  await wait(300);
  await page.getByText(/إضافة (٥|5) طلاب/).first().click();
  await wait(800);
  const students = await db('students');
  ok(students.length === 5, `أُضيف ٥ طلاب (بلا تكرار) — ${students.length}`);

  // ٢) سجلات السنة (الحقول: تحريري ٦٠ + إنشاء ١٠ + شفهي ٣٠)
  await page.goto(base + `/book/year?section=${sec.id}`, { waitUntil: 'networkidle' });
  await wait(900);
  await page.getByText(/^إنشاء السجلات/).first().click();
  await wait(1200);
  const books = await db('gradebooks');
  ok(books.length === 8 && new Set(books.map((b) => b.group_id)).size === 1, `أُنشئت سجلات السنة الثمانية مترابطة — ${books.length}`);
  const bt = (t) => books.find((x) => x.title === t);
  const book = bt('الشهر الأول — الفصل الأول');
  const book2 = bt('الشهر الثاني — الفصل الأول');
  const term1 = bt('سعي الفصل الأول');
  const [m1, m2, m3, total] = book.columns;
  ok(book.columns.length === 4 && total.max === 100 && m1.name === 'التحريري' && m1.max === 60, 'الشهر: التحريري ٦٠ والإنشاء والشفهي والمجموع ١٠٠');
  ok(term1.columns.filter((c) => c.kind === 'link').length === 2 && term1.columns.some((c) => c.boost), 'سعي الفصل: مرتبط بالشهرين ومعه تنبيه الدرجات الحرجة');

  // ٣) إدخال سريع (التحريري من ٦٠)
  await page.goto(base + `/book/${book.id}`, { waitUntil: 'networkidle' });
  await wait(1000);
  const inputs = page.getByLabel(/^درجة /);
  await inputs.nth(0).fill('٥٠');
  await inputs.nth(0).press('Enter');
  await wait(300);
  await inputs.nth(1).fill('45');
  await inputs.nth(1).press('Enter');
  await wait(300);
  await inputs.nth(2).fill('70');
  await inputs.nth(2).press('Enter');
  await wait(500);
  let grades = await db('grades');
  ok(grades.filter((g) => g.column_id === m1.id && g.value != null).length === 2, 'الإدخال السريع كتب درجتين');
  ok(!grades.some((g) => g.value === 70), 'رُفضت درجة أكبر من العظمى (٧٠ من ٦٠)');
  for (const i of [2, 3, 4]) { await inputs.nth(i).fill('40'); await inputs.nth(i).press('Enter'); await wait(250); }
  await wait(400);
  const colText = await page.evaluate(() => document.body.innerText);
  ok(/التحريري\s*·\s*من (٦٠|60)\s*·\s*أُدخل (٥|5) من (٥|5)/.test(colText), 'الإدخال السريع: إكمال العمود لا يقفز لعمود آخر');
  await page.screenshot({ path: `${shots}/flow-entry.png` });

  // ٤) الإدخال الصوتي (وضع الاسم + الدرجة) على «الشفهي» من ٣٠
  await page.goto(base + `/voice?book=${book.id}&column=${m3.id}`, { waitUntil: 'networkidle' });
  await wait(900);
  await click('الاسم + الدرجة');
  await page.getByText(/^ابدأ/).first().click();
  await wait(800);
  await page.getByLabel('إعدادات الصوت').click();
  await wait(400);
  await click('خانة الكتابة');
  await page.mouse.click(200, 60);
  await wait(400);
  const box = page.getByPlaceholder(/أو اكتب: أحمد علي (٨٥|85)/);
  const sayIt = async (t) => { await box.fill(t); await box.press('Enter'); await wait(350); };
  await sayIt('مصطفى خمسة وعشرين');
  await sayIt('نعم');
  await sayIt('احمد علي ثمنطعش');
  await sayIt('نعم');
  await sayIt('عشرين'); // رقم بلا اسم بعد التثبيت: لا يستبدل درجة أحمد علي
  await wait(3500);
  ok((await page.getByText(/لمن؟/).count()) > 0, 'صوتياً: رقم بلا اسم يُسأل «لمن؟» ولا يُكتب للطالب السابق');
  await sayIt('علي حسن اربعين'); // أكبر من العظمى (٣٠)
  await sayIt('زيد غايب');
  await sayIt('نعم');
  await sayIt('احمد عشرين'); // اسم متكرر ← اختيار
  await page.screenshot({ path: `${shots}/flow-voice.png` });
  ok((await page.getByText(/أكثر من طالب/).count()) > 0, 'تشابه الأسماء يطلب الاختيار');
  await page.getByText('أحمد عادل مهدي', { exact: true }).last().click();
  await wait(300);
  await sayIt('نعم');
  await sayIt('تراجع');
  await wait(400);
  grades = await db('grades');
  const byName = Object.fromEntries(students.map((s) => [s.name, s.id]));
  const g2 = (n) => grades.find((g) => g.student_id === byName[n] && g.column_id === m3.id);
  ok(g2('مصطفى كريم ناصر')?.value === 25, 'صوتياً: مصطفى ٢٥');
  ok(g2('أحمد علي حسين')?.value === 18, 'صوتياً: أحمد علي «ثمنطعش» = ١٨');
  ok(g2('زيد خالد')?.mark === 'absent', 'صوتياً: زيد غائب');
  ok(!g2('علي حسن كاظم')?.value, 'صوتياً: رُفضت ٤٠ (أكبر من ٣٠)');
  ok(g2('أحمد عادل مهدي') && g2('أحمد عادل مهدي').value == null, 'صوتياً: التراجع ألغى آخر درجة');

  // ٥) السعي من السجلات + الدرجات الحرجة: أحمد علي ٤٨ في الشهر الأول و٤٧ في الثاني ← ٤٨ (حرجة) ← يرفعها المدرس إلى ٥٠
  {
    const ahmad = byName['أحمد علي حسين'];
    const allGrades = await readTable(page, 'grades', true);
    // تُكتب في localStorage كنسخة سابقة من التطبيق: تُنقل إلى IndexedDB عند الفتح التالي (اختبار للترحيل نفسه)
    await page.evaluate(({ ahmad, book, book2, all }) => {
      const now = new Date().toISOString();
      const bucketOf = (id) => { let h = 2166136261; for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) % 16; };
      const gs = all.filter((g) => !(g.student_id === ahmad && (g.gradebook_id === book.id || g.gradebook_id === book2.id)));
      const put = (b, vals) => b.columns.filter((c) => c.kind === 'input').forEach((c, i) => gs.push({ id: `${b.id}|${ahmad}|${c.id}`, gradebook_id: b.id, student_id: ahmad, column_id: c.id, value: vals[i], mark: null, created_at: now, updated_at: now }));
      put(book, [30, 5, 13]); put(book2, [30, 5, 12]);
      const parts = Array.from({ length: 16 }, () => ({ rows: [], dirty: [] }));
      for (const g of gs) parts[bucketOf(g.id)].rows.push(g);
      parts.forEach((p, b) => localStorage.setItem(`nahj.b.grades.${b}`, JSON.stringify(p)));
    }, { ahmad, book, book2, all: allGrades });
    await page.goto(base + `/book/${term1.id}`, { waitUntil: 'networkidle' });
    await wait(1200);
    ok((await page.getByText(/حرجة قريبة من النجاح/).count()) > 0, 'سعي الفصل: يُحسب من الشهرين وينبّه بالدرجة الحرجة (٤٨)');
    await page.getByText('مراجعة', { exact: true }).click();
    await wait(500);
    await page.getByText(/^رفع المحدد/).click();
    await wait(400);
    await page.getByText('رفع', { exact: true }).last().click();
    await wait(600);
    grades = await db('grades');
    const dec = term1.columns.find((c) => c.id === term1.result.column_id);
    ok(grades.find((g) => g.gradebook_id === term1.id && g.student_id === ahmad && g.column_id === dec.id)?.value === 50, 'الدرجة الحرجة رُفعت إلى ٥٠ بعد الموافقة');
    await page.screenshot({ path: `${shots}/flow-term.png` });
  }

  // ٥ب) استيراد درجات من Excel إلى الشهر الأول (تُستبدل درجة أحمد علي بـ ٦٦)
  {
    const XLSX = require('xlsx');
    const ws = XLSX.utils.aoa_to_sheet([['ت', 'الاسم', 'التحريري'], [1, 'احمد علي حسين', 55], [2, 'زيد خالد', 44], [3, 'شخص غريب تماما', 59]]);
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'S');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    await page.goto(base + `/book/import?id=${book.id}`, { waitUntil: 'networkidle' });
    await wait(800);
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByText('اختيار ملف Excel').click()]);
    await chooser.setFiles({ name: 'g.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: buf });
    await wait(1200);
    await page.screenshot({ path: `${shots}/flow-import.png` });
    ok((await page.getByText('غير موجود', { exact: true }).count()) > 0, 'الاستيراد: الاسم الغريب «غير موجود»');
    ok((await page.getByText(/«ت» في الملف/).count()) === 0, 'الاستيراد: عمود التسلسل لا يُعامل كدرجات');
    const before = (await db('grades')).find((g) => g.student_id === byName['أحمد علي حسين'] && g.column_id === m1.id)?.value;
    await page.getByText('استيراد', { exact: true }).last().click();
    await wait(800);
    ok((await page.getByText('درجات مسجلة ستتغير').count()) > 0 && (await db('grades')).find((g) => g.student_id === byName['أحمد علي حسين'] && g.column_id === m1.id)?.value === before, 'الاستيراد: لا يستبدل درجة مسجلة قبل التأكيد');
    await page.getByText('استبدال', { exact: true }).last().click();
    await wait(800);
    grades = await db('grades');
    const gi = (n) => grades.find((g) => g.student_id === byName[n] && g.column_id === m1.id);
    ok(gi('أحمد علي حسين')?.value === 55 && gi('زيد خالد')?.value === 44, 'الاستيراد: كُتبت درجات Excel في التحريري');
  }

  // ٥ج) تصدير Excel حقيقي: يُنزَّل ملف ويُقرأ ويُتحقق من محتواه
  {
    await page.goto(base + `/book/${book.id}`, { waitUntil: 'networkidle' });
    await wait(800);
    await page.getByLabel('خيارات').click();
    await wait(400);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByText('تصدير Excel', { exact: true }).click()]);
    const file = await dl.path();
    const XLSX = require('xlsx');
    const wb = XLSX.read(require('fs').readFileSync(file));
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1 });
    const flat = rows.flat().map(String);
    ok(flat.includes('أحمد علي حسين') && flat.includes('55') && wb.Workbook?.Views?.[0]?.RTL && !flat.includes('التقدير'), 'تصدير Excel: الأسماء والدرجات، من اليمين لليسار، وبلا تقدير');
    ok(flat.some((x) => /نسبة النجاح/.test(x)), 'تصدير Excel: فيه الإحصاء');
    // الطباعة: استوديو بمعاينة A4 مقسّمة صفحات، وخيارات تُطبّق على المعاينة
    await page.getByLabel('خيارات').click();
    await wait(400);
    await page.getByText('طباعة / PDF', { exact: true }).click();
    await page.waitForURL(/\/print/);
    const preview = async () => {
      if (!(await page.locator('iframe').count())) { await page.getByText('المعاينة', { exact: true }).click(); await wait(300); }
      await page.waitForFunction(() => { const f = document.querySelector('iframe'); return !!f?.contentDocument?.body?.classList.contains('ready'); }, null, { timeout: 20000 });
      return page.evaluate(() => document.querySelector('iframe').contentDocument.documentElement.outerHTML);
    };
    let html = await preview();
    const pages = (html.match(/class="page"/g) || []).length;
    ok(/وزارة التربية/.test(html) && /أحمد علي حسين/.test(html) && /@font-face/.test(html) && pages >= 1, `الطباعة: معاينة A4 (${pages} صفحة) بترويسة رسمية وأسماء وخط مضمّن`);
    ok(/أُعدّ بتطبيق نَهج/.test(html) && /صفحة <i class="pn">1<\/i> من/.test(html), 'الطباعة: علامة نَهج وأرقام الصفحات');
    await page.getByText('التنسيق', { exact: true }).click();
    await wait(300);
    await page.getByText('علامة نَهج', { exact: true }).click();
    await page.getByText('عصري', { exact: true }).click();
    await wait(900);
    html = await preview();
    ok(!/أُعدّ بتطبيق نَهج/.test(html) && /#0B6E5E/.test(html), 'الطباعة: إخفاء علامة نَهج وتغيير القالب يظهران في المعاينة');
    const pp = await page.evaluate(() => JSON.parse(localStorage.getItem('nahj.settings')).prefs.print);
    ok(pp?.brand === false && pp?.theme === 'modern', 'الطباعة: التنسيق محفوظ');
    await page.getByText('الأقسام', { exact: true }).click();
    await wait(300);
    await page.getByLabel('تحريك الإحصاء للأعلى').click();
    await wait(900);
    html = await preview();
    ok(html.indexOf('الإحصاء —') > -1 && html.indexOf('الإحصاء —') < html.indexOf('<table class="t"'), 'الطباعة: ترتيب الأقسام (الإحصاء قبل الجدول)');
    await page.getByText('المعاينة', { exact: true }).click();
    await wait(500);
    await page.screenshot({ path: `${shots}/flow-print.png` });
  }

  // ٥د) تقرير الشعبة: Excel بأوراق الملخص والسجل الشامل، وطباعة
  {
    await page.goto(base + `/reports?section=${sec.id}`, { waitUntil: 'networkidle' });
    await wait(1000);
    await page.screenshot({ path: `${shots}/flow-report.png` });
    ok((await page.getByText('النتائج حسب السجل').count()) > 0, 'التقرير: النتائج حسب السجل');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByText('Excel', { exact: true }).click()]);
    const XLSX = require('xlsx');
    const wb = XLSX.read(require('fs').readFileSync(await dl.path()));
    ok(['الملخص', 'السجل الشامل', 'الراسبون', 'الغياب'].every((n) => wb.SheetNames.includes(n)), 'التقرير Excel: الملخص والسجل الشامل والراسبون والغياب');
    await page.getByText('طباعة / PDF', { exact: true }).click();
    await page.waitForURL(/\/print/);
    await page.waitForFunction(() => { const f = document.querySelector('iframe'); return !!f?.contentDocument?.body?.classList.contains('ready'); }, null, { timeout: 20000 });
    const rh = await page.evaluate(() => document.querySelector('iframe').contentDocument.documentElement.outerHTML);
    ok(/تقرير الشعبة/.test(rh) && /السجل الشامل/.test(rh), 'التقرير: معاينة الطباعة');
  }

  // ٦) الحضور
  await page.goto(base + `/attendance?section=${sec.id}`, { waitUntil: 'networkidle' });
  await wait(800);
  await page.getByLabel(/زيد خالد: حاضر/).click();
  await wait(400);
  const att = await db('attendance');
  ok(att.length === 5 && att.filter((a) => a.status === 'absent').length === 1, 'الحضور: غائب واحد والباقون حاضرون');
  ok((await page.getByText(/\d{2}\/\d{2}\/\d{4}/).count()) > 0 && (await page.getByText(/تشرين|كانون/).count()) === 0, 'الحضور: التاريخ رقمي بلا أسماء أشهر');
  await page.getByLabel(/أحمد علي حسين: متأخر/).click();
  await wait(300);
  await page.getByText('سجل الغياب', { exact: true }).click();
  await wait(600);
  ok((await page.getByText(/زيد خالد/).count()) > 0 && (await page.getByText(/غائب 1|غائب ١/).count()) > 0 && (await page.getByText(/أحمد علي حسين/).count()) > 0, 'سجل الغياب: الغائب والمتأخر بالأسماء');

  // ٦ب) ترقيم الطلاب: الطالب الجديد يأخذ مكانه الأبجدي ورقمه = مكانه، والرقم نفسه في الحضور
  await page.goto(base + `/section/${sec.id}`, { waitUntil: 'networkidle' });
  await wait(800);
  await page.getByPlaceholder('اسم طالب جديد أو الصق قائمة').fill('إبراهيم كريم');
  await page.keyboard.press('Enter');
  await wait(600);
  const rowsText = await page.evaluate(() => document.body.innerText);
  ok(/1\s*\n?\s*إبراهيم كريم/.test(rowsText), 'الطلاب: «إبراهيم» الجديد رقمه ١ (مكانه الأبجدي) لا ٦');
  await page.goto(base + `/attendance?section=${sec.id}`, { waitUntil: 'networkidle' });
  await wait(800);
  const attText = await page.evaluate(() => document.body.innerText);
  ok(/1\s*\n?\s*إبراهيم كريم/.test(attText), 'الحضور: نفس الرقم (١)');

  // ٧) الجدول: فرصة ثانية، والحفظ يبقى عند إعادة الفتح
  await page.goto(base + '/schedule/setup', { waitUntil: 'networkidle' });
  await wait(800);
  await page.getByText('+ إضافة فرصة', { exact: true }).click();
  await wait(300);
  await page.getByLabel('زيادة').nth(3).click(); // الاستراحة بين الحصص ٥ ← ٦
  await wait(300);
  await click('حفظ');
  await wait(800);
  const s2 = await page.evaluate(() => JSON.parse(localStorage.getItem('nahj.settings') || '{}'));
  ok(s2.timetable?.periods?.length === 6 && s2.timetable?.plan?.breaks?.length === 2 && s2.timetable?.plan?.gap === 6, 'أوقات الدوام: فرصتان واستراحة ٦ دقائق محفوظة');
  await page.goto(base + '/schedule/setup', { waitUntil: 'networkidle' });
  await wait(800);
  ok((await page.getByText('الفرصة الثانية', { exact: true }).count()) > 0, 'أوقات الدوام: الفرصة الثانية تبقى بعد إعادة الفتح');
  await page.goto(base + '/schedule', { waitUntil: 'networkidle' });
  await wait(800);
  ok((await page.getByText(/الفرصة الأولى ·/).count()) > 0, 'الجدول: الفرص ظاهرة بين الحصص');

  // ٨) الإعدادات: كل قسم في صفحته، ودرجة النجاح تُطبّق على السجلات
  await page.goto(base + '/settings/grades', { waitUntil: 'networkidle' });
  await wait(800);
  await page.getByLabel('زيادة').first().click();
  await wait(200);
  await click('تطبيق النجاح والحرجة على السجلات الحالية');
  await click('تطبيق');
  await wait(500);
  const bks = await db('gradebooks');
  ok(bks.length && bks.every((b) => b.result.pass === 51), 'إعدادات الدرجات: حد النجاح ٥١ طُبّق على كل السجلات');
  const s3 = await page.evaluate(() => JSON.parse(localStorage.getItem('nahj.settings') || '{}'));
  ok(s3.prefs.passMark === 51, 'إعدادات الدرجات محفوظة');

  // ٩) مادة ثانية للصف: سجلاتها مستقلة والطلاب والحضور مشتركون
  const klass = (await db('classes'))[0];
  await page.goto(base + `/class/new?id=${klass.id}&add=subject`, { waitUntil: 'networkidle' });
  await wait(800);
  await page.getByLabel('مادة أخرى 1').fill('الفيزياء');
  await click('حفظ');
  await wait(600);
  ok((await db('classes'))[0].more_subjects?.[0] === 'الفيزياء', 'المواد: أُضيفت الفيزياء إلى الصف');
  await page.goto(base + `/book/year?section=${sec.id}&subject=${encodeURIComponent('الفيزياء')}`, { waitUntil: 'networkidle' });
  await wait(900);
  await page.getByText(/^إنشاء السجلات/).first().click();
  await wait(1000);
  const withPhysics = await db('gradebooks');
  const yearBooks = withPhysics.filter((b) => b.template === 'year' && b.section_id === sec.id);
  ok(yearBooks.filter((b) => b.subject === 'الفيزياء').length === 8 && yearBooks.filter((b) => !b.subject).length === 8, 'المواد: ٨ سجلات للفيزياء و٨ للكيمياء');
  ok((await db('students')).length === (await db('students')).filter((s) => s.section_id === sec.id).length, 'المواد: قائمة الطلاب واحدة');

  // ١٠) المشاركة: ضغطة لكل من أجاب، وتراجع
  await page.goto(base + `/activities?section=${sec.id}&subject=${encodeURIComponent('الفيزياء')}`, { waitUntil: 'networkidle' });
  await wait(900);
  await page.getByLabel('سجّل لـ أحمد علي حسين').click();
  await wait(300);
  await page.getByLabel('سجّل لـ زيد خالد').click();
  await wait(700);
  let pts = await db('points');
  ok(pts.length === 2 && pts.every((x) => x.subject === 'الفيزياء' && x.value === 1), 'المشاركة: ضغطتان = نقطتان في مادة الفيزياء');
  await click('تراجع');
  await wait(700);
  pts = await db('points');
  ok(pts.length === 1 && pts[0].student_id === byName['أحمد علي حسين'], 'المشاركة: التراجع ألغى الأخيرة فقط');

  // ١١) نشاط بدرجات: رقم، وغائب، ورقم أكبر من العظمى مرفوض
  await page.goto(base + `/activities/edit?section=${sec.id}&subject=${encodeURIComponent('الفيزياء')}`, { waitUntil: 'networkidle' });
  await wait(900);
  await page.getByPlaceholder('مثال: حل تمارين الفصل الثاني').fill('تمارين الفصل الأول');
  await click('واجب');
  await click('حفظ وإدخال الدرجات');
  await wait(900);
  const cell = (n) => page.getByLabel(`درجة ${n}`, { exact: true });
  await cell('أحمد علي حسين').fill('8'); await cell('أحمد علي حسين').press('Enter');
  await wait(200);
  await cell('زيد خالد').fill('غ'); await cell('زيد خالد').press('Enter');
  await wait(200);
  await cell('علي حسن كاظم').fill('12'); await cell('علي حسن كاظم').press('Enter');
  await wait(300);
  await cell('مصطفى كريم ناصر').click();
  await wait(700);
  const act = (await db('activities'))[0];
  const am = (await db('activity_marks')).filter((m) => m.activity_id === act.id);
  const amOf = (n) => am.find((m) => m.student_id === byName[n]);
  ok(act.max === 10 && act.kind === 'homework' && act.subject === 'الفيزياء', 'النشاط: واجب من ١٠ في الفيزياء');
  ok(amOf('أحمد علي حسين')?.value === 8 && amOf('زيد خالد')?.mark === 'absent' && !amOf('علي حسن كاظم'), 'النشاط: ٨ وغائب محفوظان، و١٢ مرفوضة');
  await page.screenshot({ path: `${shots}/flow-activity.png` });

  // ١٢) نقل الدرجة إلى سجل الدرجات بلا مساس بالموجود
  const phys = yearBooks.filter((b) => b.subject === 'الفيزياء').sort((a, b) => a.ord - b.ord)[0];
  const col10 = phys.columns.find((x) => x.kind === 'input' && x.max === 10);
  const carry = async () => {
    await page.goto(base + `/activities/carry?activity=${act.id}`, { waitUntil: 'networkidle' });
    await wait(900);
    await page.getByText(/^الإنشاء \((10|١٠)\)$/).first().click();
    await wait(400);
  };
  await carry();
  await page.getByText(/^نقل /).last().click();
  await wait(800);
  const carried = async () => (await db('grades')).filter((g) => g.gradebook_id === phys.id && g.column_id === col10.id);
  let cg = await carried();
  ok(cg.find((g) => g.student_id === byName['أحمد علي حسين'])?.value === 8 && cg.find((g) => g.student_id === byName['زيد خالد'])?.value === 0 && cg.length === 2, 'النقل: ٨ و٠ (غائب) كُتبتا، ومن لا درجة له بقي فارغاً');
  await page.goto(base + `/activities/${act.id}`, { waitUntil: 'networkidle' });
  await wait(800);
  await cell('أحمد علي حسين').fill('5'); await cell('أحمد علي حسين').press('Enter');
  await wait(600);
  await carry();
  ok((await page.getByText('لا درجات للنقل').count()) > 0 && (await carried()).find((g) => g.student_id === byName['أحمد علي حسين'])?.value === 8, 'النقل: الافتراضي لا يغيّر درجة موجودة');

  // ١٣) حذف طالب ثم «تراجع»: تعود درجاته ونقاطه ونشاطاته
  const mine = async () => { const id = byName['أحمد علي حسين']; const n = []; for (const t of ['grades', 'points', 'activity_marks', 'attendance']) n.push((await db(t)).filter((x) => x.student_id === id).length); return n.join(); };
  const beforeDelete = await mine();
  await page.goto(base + `/student/${byName['أحمد علي حسين']}`, { waitUntil: 'networkidle' });
  await wait(800);
  ok((await page.getByText('النشاطات والمشاركة').count()) > 0, 'ملف الطالب: بطاقة النشاطات والمشاركة');
  await page.getByLabel('خيارات', { exact: true }).click();
  await wait(400);
  await click('حذف الطالب');
  await page.getByText('حذف', { exact: true }).last().click();
  await wait(700);
  const gone = await mine();
  await click('تراجع');
  await wait(800);
  ok(gone === '0,0,0,0' && (await mine()) === beforeDelete && beforeDelete !== gone, `الحذف ثم التراجع: عاد الطالب بكل ما له (${beforeDelete})`);

  // ١٤) القرعة تسجّل النقطة مرة واحدة
  await page.goto(base + '/picker', { waitUntil: 'networkidle' });
  await wait(800);
  await page.getByText('الرابع العلمي أ', { exact: true }).first().click();
  await click('اختر طالباً');
  await wait(1800);
  const beforePick = (await db('points')).length;
  await page.getByText(/^أجاب (\+1|\+١|1\+|١\+)$/).first().click();
  await wait(600);
  ok((await db('points')).length === beforePick + 1 && (await page.getByText(/^سُجّل:/).count()) === 1, 'القرعة: نقطة واحدة سُجّلت');

  // ١٥) تسمية المادة الأساسية: سجلاتها تتبعها ولا يتغير شيء من الفيزياء
  await page.goto(base + `/class/new?id=${klass.id}`, { waitUntil: 'networkidle' });
  await wait(800);
  await click('اجعلها المادة الأساسية');
  await click('حفظ');
  await wait(800);
  const swapped = (await db('gradebooks')).filter((b) => b.template === 'year');
  const k2 = (await db('classes'))[0];
  ok(k2.subject === 'الفيزياء' && k2.more_subjects[0] === 'الكيمياء' && swapped.filter((b) => !b.subject).every((b) => yearBooks.find((y) => y.id === b.id)?.subject === 'الفيزياء') && swapped.filter((b) => b.subject === 'الكيمياء').length === 8, 'المواد: تبديل الأساسية أبقى كل سجل تحت مادته');

  ok(errors.length === 0, `بلا أخطاء JavaScript ${errors.length ? errors.join(' | ') : ''}`);
  await browser.close();
  server.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
