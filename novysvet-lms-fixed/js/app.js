// ═══════════════════════════════════════
// НОВЫЙСВЕТ LMS HYBRID — Main App
// ═══════════════════════════════════════

let DEPARTMENTS = ['Все подразделения'];
let cachedDivisions = [];

// M-06: Resolve dept name → division_id from cached divisions
function deptToId(deptName) {
  const d = cachedDivisions.find(x => x.name === deptName);
  return d ? d.id : null;
}

async function loadDivisions() {
  try {
    const divs = await DB.getDivisions();
    cachedDivisions = divs;
    DEPARTMENTS = ['Все подразделения', ...divs.map(d => d.name)];
  } catch (err) {
    console.warn('Divisions load:', err);
    cachedDivisions = []; DEPARTMENTS = ['Все подразделения'];
  }
}

const ICONS = ['🔒','📊','📋','🤝','💰','🏢','🎓','💡','🚀','🔧','📱','🌐','🎯','📈','🧠','🛡️','💻'];
let currentPage = 'dashboard';
let catalogDept = 'Все подразделения', catalogSearch = '';
let empDept = 'Все подразделения', empSearch = '';
let quizCurrent = 0, quizAnswers = {}, quizSubmitted = false;
let quizCourseId = null, quizQuestions = [], quizPassingScore = 80;
let cachedCourses = null, cachedProfiles = null;

// ═══════ CACHE MANAGER ═══════
const Cache = {
  invalidateCourses() { cachedCourses = null; },
  invalidateProfiles() { cachedProfiles = null; },
  invalidateAll() { cachedCourses = null; cachedProfiles = null; }
};
let contentCourseId = null, contentModules = [], contentQuizQuestions = [];

const $ = id => document.getElementById(id);
// L-03: Safe localStorage wrapper (Safari private mode)
function lsGet(k, def='') { try { return localStorage.getItem(k)||def; } catch(e) { return def; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); } catch(e) {} }
const levelBadge = l => { const m = {'Обязательный':'badge-danger','Рекомендуемый':'badge-info','Продвинутый':'badge-success'}; return `<span class="badge ${m[l]||''}">${l}</span>`; };
const progressBar = (p, c='gold', h=6) => `<div class="progress-track" style="height:${h}px"><div class="progress-fill ${c}" style="width:${Math.min(p,100)}%;border-radius:${h/2}px"></div></div>`;
const coursePct = c => { if (!c.modules?.length) return 0; return Math.round((c.modules.filter(m=>m.done).length/c.modules.length)*100); };
const fmtDate = d => d ? new Date(d).toLocaleDateString('ru-RU') : '—';
const roleLabel = { admin: 'Администратор', manager: 'Менеджер', user: 'Сотрудник' };
const roleBadgeClass = { admin: 'role-admin', manager: 'role-manager', user: 'role-user' };

function contentTypeLabel(t) { return { text:'📄 Текст', video:'🎬 Видео', file:'📎 Файл' }[t] || '📄 Текст'; }

function toast(msg, type='success', dur=3000) {
  const t = $('toast'); t.textContent = msg;
  t.className = 'toast visible' + (type==='error'?' toast-error':'');
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.remove('visible'), type==='error'?5000:2500);
}

function showLoading(id) { const el = $(id); if (el) el.innerHTML = tmpl.loading(); }

// ═══════ NAVIGATION ═══════
const pageTitles = {
  dashboard:'Дашборд', catalog:'Каталог курсов', 'course-detail':'Детали курса',
  lesson:'Урок', quiz:'Тестирование', employees:'Аналитика', profile:'Мой профиль',
  'my-learning':'Моё обучение', 'admin-divisions':'Подразделения',
  'admin-courses':'Управление курсами', 'admin-users':'Пользователи'
};

function buildUrl(page, data) {
  const p = new URLSearchParams({ page });
  if (data != null) { if (typeof data === 'object') Object.entries(data).forEach(([k,v]) => p.set(k,v)); else p.set('id', data); }
  return '?' + p.toString();
}

function applyPage(page, data) {
  currentPage = page;
  document.querySelectorAll('.page').forEach(el => el.classList.remove('active'));
  const el = $('page-'+page); if (el) el.classList.add('active');
  $('pageTitle').textContent = pageTitles[page] || '';
  document.querySelectorAll('.nav-item[data-page]').forEach(n => {
    n.classList.toggle('active', n.dataset.page===page || (page==='course-detail'&&n.dataset.page==='catalog') || (page==='lesson'&&n.dataset.page==='catalog') || (page==='quiz'&&n.dataset.page==='catalog'));
  });
  const renderers = {
    catalog: renderCatalog, 'course-detail': ()=>renderCourseDetail(data), lesson: ()=>renderLesson(data),
    quiz: ()=>startQuiz(data), employees: renderEmployees, profile: renderProfile,
    'my-learning': renderMyLearning, 'admin-divisions': renderAdminDivisions,
    'admin-courses': renderAdminCourses, 'admin-users': renderAdminUsers, dashboard: renderDashboard
  };
  if (renderers[page]) renderers[page]();
}

function navigateTo(page, data) { history.pushState({page,data},'',buildUrl(page,data)); applyPage(page,data); }

function restoreFromUrl() {
  const p = new URLSearchParams(window.location.search);
  const page = p.get('page');
  if (!page || !pageTitles[page]) return false;
  let data = null;
  if (page==='course-detail'||page==='quiz') { const id=p.get('id'); if(id) data=parseInt(id); }
  else if (page==='lesson') { const li=p.get('lessonId'),ci=p.get('courseId'); if(li&&ci) data={lessonId:parseInt(li),courseId:parseInt(ci)}; }
  history.replaceState({page,data},'',buildUrl(page,data));
  applyPage(page,data); return true;
}

window.addEventListener('popstate', e => { if (e.state?.page) applyPage(e.state.page,e.state.data); else applyPage('dashboard',null); });

// ═══════ DASHBOARD ═══════
async function renderDashboard() {
  showLoading('dashStats');
  try { if (Auth.isUser()) await renderUserDashboard(); else await renderAdminDashboard(); }
  catch (err) { console.error('Dashboard:', err); $('dashStats').innerHTML = tmpl.empty('⚠️','Ошибка загрузки'); }
}

function getGreeting() { const h = new Date().getHours(); return h<12?'Доброе утро':h<17?'Добрый день':'Добрый вечер'; }

async function renderUserDashboard() {
  const [myStats, courses] = await Promise.all([DB.getMyPersonalStats(), DB.getCourses()]);
  cachedCourses = courses;
  const p = Auth.currentProfile, color = lsGet('avatarColor','#1a2744');
  $('dashStats').innerHTML =
    tmpl.userGreeting(getGreeting()+', '+(p?.name?.split(' ')[0]||'!'), p?.dept||'', p?.position||'', p?.avatar||'👤', color) +
    tmpl.statCard('📚', myStats.enrolled, 'Мои курсы', 'var(--accent-bg)') +
    tmpl.statCard('✅', myStats.completed, 'Пройдено', 'var(--success-bg)', 'delay-1') +
    tmpl.statCard('📊', myStats.avgScore>0?myStats.avgScore+'%':'—', 'Средний балл', 'var(--info-bg)', 'delay-2');
  const myCourses = myStats.enrollments || [];
  $('dashCourses').innerHTML = myCourses.length===0
    ? `<tr><td colspan="5" style="text-align:center;color:var(--text-ter);padding:20px">Вы ещё не записаны.<a href="#" onclick="navigateTo('catalog')" style="color:var(--primary);font-weight:500"> Каталог →</a></td></tr>`
    : myCourses.slice(0,4).map(e => { const c = courses.find(x=>x.id===e.course_id)||{}; const pct=e.progressPct||0;
      return `<tr class="clickable" onclick="navigateTo('course-detail',${+e.course_id})"><td><div style="display:flex;align-items:center;gap:10px"><span style="font-size:19px">${esc(c.icon)||'📚'}</span><div><div style="font-weight:600;font-size:13px">${esc(c.title)||'—'}</div><div style="font-size:11.5px;color:var(--text-ter)">${c.total_lessons||0} уроков</div></div></div></td><td><span class="tag">${esc(c.dept)||''}</span></td><td>${levelBadge(c.level||'Рекомендуемый')}</td><td><div style="display:flex;align-items:center;gap:8px"><div style="flex:1;min-width:80px">${progressBar(pct,'gold',4)}</div><span style="font-weight:600;font-size:12px;color:var(--accent);min-width:30px">${pct}%</span></div></td><td><span style="font-weight:600;color:${e.score>0?'var(--success)':'var(--text-ter)'}">${e.score>0?e.score+'%':'—'}</span></td></tr>`; }).join('');
  const bs = document.querySelector('.chart-section'), ds = document.querySelector('.dept-section');
  if (bs) bs.style.display = 'none'; if (ds) ds.style.display = 'none';
}

async function renderAdminDashboard() {
  const [stats, courses, deptStats, monthlyStats] = await Promise.all([DB.getDashboardStats(), DB.getCourses(), DB.getDeptStats(), DB.getMonthlyStats()]);
  cachedCourses = courses;
  const bs = document.querySelector('.chart-section'), ds = document.querySelector('.dept-section');
  if (bs) bs.style.display = ''; if (ds) ds.style.display = '';
  $('dashStats').innerHTML =
    tmpl.statCard('📚', stats.courses, 'Активных курсов', 'var(--accent-bg)') +
    tmpl.statCard('👥', stats.activeUsers, 'Сотрудников', 'var(--info-bg)', 'delay-1') +
    tmpl.statCard('✅', stats.avgCompletion+'%', 'Завершение', 'var(--success-bg)', 'delay-2');
  $('dashCourses').innerHTML = courses.slice(0,4).map(c => tmpl.dashCourseRow(c, levelBadge(c.level))).join('');
  if (monthlyStats.length>0) { const max=Math.max(...monthlyStats.map(m=>m.count),1); $('barChart').innerHTML = monthlyStats.map((m,i)=>tmpl.barChartCol(m.count,m.month,i===monthlyStats.length-1,max)).join(''); }
  else $('barChart').innerHTML = tmpl.empty('📊','Нет данных');
  if (deptStats.length>0) $('deptProgress').innerHTML = deptStats.map(d=>tmpl.deptRow(d.dept,d.pct,d.count,progressBar(d.pct,d.pct>85?'green':d.pct>70?'gold':'amber'))).join('');
  else $('deptProgress').innerHTML = tmpl.empty('🏢','Нет данных');
}

// ═══════ CATALOG ═══════
let cachedQuizResults = null;
async function renderCatalog() {
  showLoading('catalogGrid');
  try {
    if (Auth.isAdmin()||Auth.isManager()) { if (!cachedCourses) cachedCourses = await DB.getCourses(); }
    else { const my = await DB.getMyEnrollments(); cachedCourses = my.map(e=>e.courses).filter(Boolean); }
    cachedQuizResults = await DB.getQuizResultsForCourses((cachedCourses||[]).map(c=>c.id));
    renderCatalogFiltered();
  } catch(err) { $('catalogGrid').innerHTML = tmpl.empty('⚠️','Ошибка'); }
}

function renderCatalogFiltered() {
  const filtered = (cachedCourses||[]).filter(c => (catalogDept==='Все подразделения'||c.dept===catalogDept) && c.title.toLowerCase().includes(catalogSearch.toLowerCase()));
  $('catalogFilters').innerHTML = `<div class="search-wrap"><span class="search-icon">🔍</span><input class="search-input" placeholder="Поиск курсов..." value="${catalogSearch}" oninput="catalogSearch=this.value;renderCatalogFiltered()"></div><div class="filter-pills">${DEPARTMENTS.map(d=>`<button class="filter-pill ${catalogDept===d?'active':''}" onclick="catalogDept='${d}';renderCatalogFiltered()">${d}</button>`).join('')}</div>`;
  if (!filtered.length) { $('catalogGrid').innerHTML = '<div style="grid-column:1/-1">'+tmpl.empty('📭','Курсы не найдены')+'</div>'; return; }
  $('catalogGrid').innerHTML = filtered.map(c => { const p=coursePct(c); const qr=cachedQuizResults?.[c.id]; return tmpl.courseCard(c,p,qr?tmpl.quizBadge(qr.score,qr.passed):'',levelBadge(c.level),progressBar(p,p===100?'green':'gold',4)); }).join('');
}

// ═══════ COURSE DETAIL ═══════
async function renderCourseDetail(courseId) {
  showLoading('page-course-detail');
  try {
    const [c, enrolled, quizResult] = await Promise.all([DB.getCourseWithProgress(courseId), DB.isEnrolled(courseId), DB.getLastQuizResult(courseId)]);
    const pct = c.progressPct;
    $('page-course-detail').innerHTML = tmpl.courseDetailHeader(c, enrolled, quizResult, levelBadge(c.level), pct, progressBar(pct, pct===100?'green':'gold', 8)) +
      `<div class="modules-section">${c.modules.map((m,i) => tmpl.moduleBlock(m,i,courseId,enrolled)).join('')}</div>` +
      (enrolled && c.modules.length > 0 ? `<div style="margin-top:16px;display:flex;gap:10px"><button class="btn btn-accent" onclick="navigateTo('quiz',${courseId})">📝 Пройти тест</button></div>` : '');
  } catch(err) { console.error(err); $('page-course-detail').innerHTML = tmpl.empty('⚠️','Ошибка загрузки'); }
}

function toggleModule(id) {
  const list = $('lessons-list-'+id), icon = $('toggle-icon-'+id);
  if (list) list.classList.toggle('collapsed');
  if (icon) icon.textContent = list?.classList.contains('collapsed') ? '▸' : '▾';
}

async function enrollInCourse(courseId) {
  try { await DB.enroll(courseId); Cache.invalidateCourses(); toast('Вы записаны на курс! ✓'); renderCourseDetail(courseId); } catch(e) { toast(e.message,'error'); }
}

// ═══════ LESSON ═══════
async function renderLesson(data) {
  if (!data) return;
  const { lessonId, courseId } = data;
  showLoading('page-lesson');
  try {
    const [lesson, course] = await Promise.all([DB.getLesson(lessonId), DB.getCourseWithProgress(courseId)]);
    const allLessons = []; course.modules.forEach(m => m.lessons.forEach(l => allLessons.push(l)));
    const ci = allLessons.findIndex(l=>l.id===lessonId);
    const prev = ci>0?allLessons[ci-1]:null, next = ci<allLessons.length-1?allLessons[ci+1]:null;
    const isDone = allLessons[ci]?.done||false;
    let html = '';
    const safeUrl = lesson.file_url && /^https?:\/\//.test(lesson.file_url) ? esc(lesson.file_url) : '';
    if (lesson.content_type==='video'&& safeUrl) {
      const yt = lesson.file_url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
      if (yt) html = `<div class="video-wrapper"><iframe src="https://www.youtube.com/embed/${yt[1]}" frameborder="0" allowfullscreen></iframe></div>`;
      else html = `<div class="video-wrapper"><video controls style="width:100%"><source src="${safeUrl}"></video></div>`;
      if (lesson.content) html += `<div class="lesson-text-content">${renderMd(lesson.content)}</div>`;
    } else if (lesson.content_type==='file'&& safeUrl) {
      html = `<div class="file-download-block"><div class="file-icon">📎</div><div><div style="font-weight:600;margin-bottom:4px">Материал</div><a href="${safeUrl}" target="_blank" class="btn btn-accent" download>Скачать</a></div></div>`;
      if (lesson.content) html += `<div class="lesson-text-content">${renderMd(lesson.content)}</div>`;
    } else {
      html = lesson.content ? `<div class="lesson-text-content">${renderMd(lesson.content)}</div>` : '<div class="lesson-text-content" style="color:var(--text-ter);font-style:italic">Содержимое ещё не добавлено.</div>';
    }
    $('page-lesson').innerHTML = tmpl.lessonPage(lesson, course, html, prev, next, isDone, courseId);
  } catch(err) { console.error(err); $('page-lesson').innerHTML = tmpl.empty('⚠️','Ошибка'); }
}

// Markdown renderer (improved)
function renderMd(text) {
  if (!text) return '';
  let h = text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  // headings
  h = h.replace(/^### (.+)$/gm,'<h4>$1</h4>');
  h = h.replace(/^## (.+)$/gm,'<h3>$1</h3>');
  // inline
  h = h.replace(/`([^`]+)`/g,'<code>$1</code>');
  h = h.replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>');
  h = h.replace(/\*(.+?)\*/g,'<em>$1</em>');
  h = h.replace(/\[([^\]]+)\]\((https?:\/\/[^\)]+)\)/g,'<a href="$2" target="_blank" rel="noopener">$1</a>');
  // horizontal rule
  h = h.replace(/^---$/gm,'<hr>');
  // unordered lists
  h = h.replace(/^- (.+)$/gm,'<ul><li>$1</li></ul>');
  h = h.replace(/<\/ul>\n?<ul>/g,'');
  // ordered lists
  h = h.replace(/^\d+\. (.+)$/gm,'<ol><li>$1</li></ol>');
  h = h.replace(/<\/ol>\n?<ol>/g,'');
  // paragraphs
  const paras = h.split(/\n{2,}/).filter(Boolean);
  return paras.map(p => {
    p = p.trim();
    if (/^<(h[2-4]|ul|ol|hr|table)/.test(p)) return p;
    return `<p>${p.replace(/\n/g,'<br>')}</p>`;
  }).join('');
}

async function completeLesson(lessonId, courseId) {
  const btn = $('completeLessonBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Сохранение...'; }
  try { await DB.markLessonComplete(lessonId); Cache.invalidateCourses(); toast('Урок пройден! ✓'); renderLesson({ lessonId, courseId }); }
  catch(err) { toast(err.message,'error'); if (btn) { btn.disabled=false; btn.textContent='✓ Отметить пройденным'; } }
}

// ═══════ QUIZ ═══════
async function startQuiz(courseId) {
  if (courseId) quizCourseId = courseId;
  quizCurrent=0; quizAnswers={}; quizSubmitted=false;
  showLoading('page-quiz');
  try {
    const [pct, course] = await Promise.all([
      DB.getCourseCompletionPct(quizCourseId||1),
      DB.getCourse(quizCourseId||1)
    ]);
    quizPassingScore = course?.passing_score || 80;
    if (pct < 100) { $('page-quiz').innerHTML = tmpl.quizBlocked(pct, quizCourseId, progressBar(pct,pct>60?'gold':'amber',8)); return; }
    // Use RPC — questions WITHOUT correct_index (M-03 security fix)
    quizQuestions = await DB.getQuizForUser(quizCourseId||1);
    if (!quizQuestions.length) { $('page-quiz').innerHTML = `<div class="empty-state"><div class="empty-state-icon">📝</div><div class="empty-state-text">Тест не создан</div><button class="btn btn-outline" style="margin-top:12px" onclick="navigateTo('course-detail',${quizCourseId})">← К курсу</button></div>`; return; }
    renderQuiz();
  } catch(err) { $('page-quiz').innerHTML = tmpl.empty('⚠️','Ошибка'); }
}

function renderQuiz() {
  if (quizSubmitted) { renderQuizResults(); return; }
  const q = quizQuestions[quizCurrent];
  $('page-quiz').innerHTML = tmpl.quizQuestion(q, quizCurrent, quizQuestions.length, quizAnswers[quizCurrent], progressBar(((quizCurrent+1)/quizQuestions.length)*100,'blue',4));
}

let quizServerResult = null; // stores grade_quiz RPC response

async function submitQuiz() {
  quizSubmitted = true;
  try {
    // Server-side grading (M-04): answers validated on backend
    quizServerResult = await DB.gradeQuiz(quizCourseId||1, quizAnswers);
    quizPassingScore = quizServerResult.passing_score || 80;
  } catch(e) {
    // Fallback to legacy client-side if RPC not deployed yet
    const sc = Object.entries(quizAnswers).filter(([q,a])=>quizQuestions[+q].correct_index===a).length;
    const pct = Math.round((sc/quizQuestions.length)*100);
    quizServerResult = { score: pct, correct: sc, total: quizQuestions.length, passed: pct>=quizPassingScore, passing_score: quizPassingScore };
    try { await DB.submitQuizResult(quizCourseId||1, pct, quizQuestions.length, quizAnswers, pct>=quizPassingScore); } catch(e2) {}
  }
  renderQuizResults();
}

async function renderQuizResults() {
  const r = quizServerResult || {};
  const sc = r.correct || 0, pct = r.score || 0, ok = r.passed || false;
  // Fetch full questions WITH correct_index for review (safe — quiz already submitted)
  let fullQuestions = [];
  try { fullQuestions = await DB.getQuizQuestions(quizCourseId); } catch(e) { fullQuestions = quizQuestions; }
  let history = []; try { history = await DB.getQuizHistory(quizCourseId); } catch(e) {}
  const hHtml = history.length>1?`<div class="card quiz-history-card"><div class="card-header"><span class="card-title">История попыток</span></div><table><thead><tr><th>#</th><th>Дата</th><th>Результат</th><th>Статус</th></tr></thead><tbody>${history.map((r,i)=>tmpl.historyRow(r,history.length-i-1)).join('')}</tbody></table></div>`:'';
  $('page-quiz').innerHTML = `<div class="quiz-result"><div class="result-icon" style="background:${ok?'var(--success-bg)':'var(--danger-bg)'}">${ok?'🎉':'📝'}</div><div style="text-align:center"><div class="result-title">${ok?'Тест пройден!':'Попробуйте ещё раз'}</div><p class="result-score">Результат: <strong style="color:${ok?'var(--success)':'var(--danger)'}">${sc} из ${r.total||quizQuestions.length}</strong> (${pct}%)</p><p class="result-note">Для прохождения: ${quizPassingScore}%</p></div><div class="card result-details">${fullQuestions.map((q,i)=>tmpl.quizResultItem(q,quizAnswers[i])).join('')}</div>${hHtml}<div class="review-block" id="reviewBlock"><div class="review-title">Оцените курс</div><div class="star-rating" id="starRating">${[1,2,3,4,5].map(i=>`<button class="star-btn" data-val="${i}" onclick="setReviewRating(${i},${quizCourseId})">★</button>`).join('')}</div><div class="review-hint" id="reviewHint">Нажмите звезду</div></div><div class="result-actions"><button class="btn btn-outline" onclick="startQuiz(${quizCourseId})">🔄 Снова</button><button class="btn btn-accent" onclick="navigateTo('course-detail',${quizCourseId})">← К курсу</button></div></div>`;
  DB.getMyReview(quizCourseId).then(r => { if (r) highlightStars(r); }).catch(()=>{});
}

async function setReviewRating(rating, courseId) {
  highlightStars(rating);
  try { await DB.submitReview(courseId, rating); const h=$('reviewHint'); if(h) h.textContent='Спасибо! ★'.repeat(rating); Cache.invalidateCourses(); } catch(e) { toast('Ошибка','error'); }
}
function highlightStars(r) { document.querySelectorAll('.star-btn').forEach(b => b.classList.toggle('active', parseInt(b.dataset.val)<=r)); }

// ═══════ MY LEARNING ═══════
async function renderMyLearning() {
  showLoading('page-my-learning');
  try {
    const [myEnrollments, courses, progressData] = await Promise.all([
      DB.getMyEnrollments(), DB.getCourses(),
      sb.from('user_course_progress').select('course_id, progress_pct').eq('user_id', Auth.currentUser.id)
    ]);
    const coursesMap = {}; courses.forEach(c => { coursesMap[c.id] = c; }); cachedCourses = courses;
    const courseIds = myEnrollments.map(e => e.course_id);
    const qr = await DB.getQuizResultsForCourses(courseIds);
    const progress = {};
    (progressData.data||[]).forEach(p => { progress[p.course_id] = p.progress_pct || 0; });
    const enriched = myEnrollments.map(e => ({ ...e, progressPct: progress[e.course_id]||0 }));
    const inProgress = enriched.filter(e => !e.completed_at && (progress[e.course_id]||0) > 0);
    const notStarted = enriched.filter(e => !e.completed_at && (progress[e.course_id]||0) === 0);
    const completed = enriched.filter(e => e.completed_at);
    const makeRows = arr => arr.map(e => tmpl.myCourseRow(e, coursesMap[e.course_id]||{}, qr[e.course_id]));
    $('page-my-learning').innerHTML = enriched.length===0
      ? tmpl.emptyWithAction('📚','Вам не назначены курсы','Перейти в каталог','navigateTo("catalog")')
      : tmpl.myCourseSection('В процессе','🔄',makeRows(inProgress)) + tmpl.myCourseSection('Не начаты','📋',makeRows(notStarted)) + tmpl.myCourseSection('Завершены','✅',makeRows(completed));
  } catch(err) { $('page-my-learning').innerHTML = tmpl.empty('⚠️','Ошибка'); }
}

// ═══════ PROFILE ═══════
async function renderProfile() {
  const p = Auth.currentProfile; if (!p) return;
  const color = lsGet('avatarColor','#1a2744');
  $('page-profile').innerHTML = tmpl.profilePage(p, color);
}
function setAvatarColor(c) {
  lsSet('avatarColor', c);
  const el = $('profileAvatarBig'); if (el) el.style.background = c;
  document.querySelectorAll('.color-dot').forEach(b => b.classList.toggle('active', b.style.background === c));
}
async function saveProfile() {
  const name = $('prof_name').value.trim(), pos = $('prof_pos').value.trim();
  if (!name) { toast('Введите имя'); return; }
  const avatar = name.split(' ').map(w=>w[0]).join('').substring(0,2).toUpperCase();
  try { await DB.updateProfile(Auth.currentProfile.id, { name, position: pos, avatar }); Auth.currentProfile.name=name; Auth.currentProfile.position=pos; Auth.currentProfile.avatar=avatar; AuthUI.updateUserUI(); toast('Профиль сохранён ✓'); } catch(e) { toast(e.message,'error'); }
}

// ═══════ EMPLOYEES ═══════
async function renderEmployees() {
  showLoading('empTable');
  try { cachedProfiles = await DB.getProfiles(); renderEmployeesFiltered(); } catch(e) { console.error(e); }
}
function renderEmployeesFiltered() {
  // Render filters
  const filtersEl = document.getElementById('empFilters');
  if (filtersEl) {
    filtersEl.innerHTML = `<div class="search-wrap" style="margin-bottom:10px"><span class="search-icon">🔍</span><input class="search-input" placeholder="Поиск сотрудников..." value="${empSearch}" oninput="empSearch=this.value;renderEmployeesFiltered()"></div><div class="filter-pills">${DEPARTMENTS.map(d=>`<button class="filter-pill ${empDept===d?'active':''}" onclick="empDept='${d}';renderEmployeesFiltered()">${d}</button>`).join('')}</div>`;
  }
  let data = (cachedProfiles||[]).slice();
  if (empDept!=='Все подразделения') data=data.filter(u=>u.dept===empDept);
  if (empSearch) { const s=empSearch.toLowerCase(); data=data.filter(u=>(u.name||'').toLowerCase().includes(s)||(u.email||'').toLowerCase().includes(s)); }
  $('empTable').innerHTML = data.length===0?`<tr><td colspan="6" style="text-align:center;padding:20px;color:var(--text-ter)">Нет данных</td></tr>`:data.map(e => {
    const pct = e.courses>0?Math.round((e.completed/e.courses)*100):0;
    const sc = e.avgScore>=90?'var(--success)':e.avgScore>=80?'var(--accent)':'var(--warning)';
    return `<tr><td><div class="emp-cell"><div class="emp-avatar">${esc(e.avatar)}</div><div><div class="emp-name">${esc(e.name)}</div><div class="emp-role">${esc(toLogin(e.email)||e.position||roleLabel[e.role])}</div></div></div></td><td><span class="tag">${esc(e.dept)||'—'}</span></td><td><strong>${e.completed}</strong><span class="courses-total"> / ${e.courses}</span></td><td><div class="progress-inline"><div style="flex:1">${progressBar(pct,pct===100?'green':'gold',4)}</div><span class="progress-pct ${pct===100?'complete':''}">${pct}%</span></div></td><td><span class="score-bold" style="color:${sc}">${e.avgScore>0?e.avgScore+'%':'—'}</span></td><td>${pct===100?'<span class="badge badge-success">Завершено</span>':pct>0?'<span class="badge badge-info">В процессе</span>':'<span class="badge badge-warning">Не начато</span>'}</td></tr>`;
  }).join('');
}

// ═══════ CSV EXPORT ═══════
function exportCSV() {
  const data = cachedProfiles || [];
  if (!data.length) { toast('Нет данных для экспорта', 'error'); return; }
  const headers = ['Имя','Email','Отдел','Должность','Роль','Курсы','Завершено','Средний балл','Статус'];
  const rows = data.map(u => [u.name, u.email, u.dept||'', u.position||'', roleLabel[u.role]||u.role, u.courses||0, u.completed||0, u.avgScore||0, u.status==='active'?'Активен':'Заблокирован']);
  const csv = '\uFEFF' + [headers, ...rows].map(r => r.map(v => `"${String(v).replace(/"/g,'""')}"`).join(';')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `сотрудники_${new Date().toISOString().slice(0,10)}.csv`;
  a.click(); URL.revokeObjectURL(a.href);
  toast('CSV скачан ✓');
}

// ═══════ ADMIN: COURSES ═══════
async function renderAdminCourses() {
  if (!Auth.isAdmin() && !Auth.isManager()) { navigateTo('dashboard'); return; }
  showLoading('adminCoursesTable');
  try { const courses = await DB.getCourses(); cachedCourses = courses; $('coursesCount').textContent = `Всего: ${courses.length}`; $('adminCoursesTable').innerHTML = courses.map(c=>tmpl.adminCourseRow(c,levelBadge(c.level),Auth.isAdmin())).join(''); } catch(e) { console.error(e); }
}

async function openCourseModal(editId) {
  if (!cachedDivisions.length) await loadDivisions();
  const c = editId?(cachedCourses||[]).find(x=>x.id===editId):null;
  $('modal1').innerHTML = `<div style="padding:22px 26px;border-bottom:1px solid var(--border-light)"><h3 style="font:700 19px var(--font-display);color:var(--primary)">${c?'Редактировать курс':'Новый курс'}</h3></div><div style="padding:22px 26px"><div class="form-group"><label class="form-label">Название</label><input class="form-input" id="f_title" value="${esc(c?c.title:'')}"></div><div class="form-group"><label class="form-label">Описание</label><textarea class="form-textarea" id="f_desc">${esc(c?c.description:'')}</textarea></div><div class="form-row"><div class="form-group"><label class="form-label">Подразделение</label><select class="form-select" id="f_dept">${DEPARTMENTS.slice(1).map(d=>`<option ${c&&c.dept===d?'selected':''}>${d}</option>`).join('')}</select></div><div class="form-group"><label class="form-label">Уровень</label><select class="form-select" id="f_level">${['Обязательный','Рекомендуемый','Продвинутый'].map(l=>`<option ${c&&c.level===l?'selected':''}>${l}</option>`).join('')}</select></div></div><div class="form-row"><div class="form-group"><label class="form-label">Уроков</label><input class="form-input" type="number" id="f_lessons" value="${c?c.total_lessons:8}" min="1"></div><div class="form-group"><label class="form-label">Длительность</label><input class="form-input" id="f_duration" value="${esc(c?c.duration:'3 ч')}"></div></div><div class="form-group"><label class="form-label">Иконка</label><div style="display:flex;gap:6px;flex-wrap:wrap">${ICONS.map(ic=>`<button style="width:36px;height:36px;border-radius:8px;border:2px solid ${c&&c.icon===ic?'var(--primary)':'var(--border)'};background:${c&&c.icon===ic?'var(--accent-bg)':'var(--surface)'};font-size:18px;cursor:pointer;display:flex;align-items:center;justify-content:center" onclick="document.querySelectorAll('.icon-pick').forEach(b=>{b.style.borderColor='var(--border)';b.style.background='var(--surface)'});this.style.borderColor='var(--primary)';this.style.background='var(--accent-bg)';document.getElementById('f_icon').value='${ic}'" class="icon-pick">${ic}</button>`).join('')}<input type="hidden" id="f_icon" value="${c?c.icon:'🎓'}"></div></div><div class="form-actions"><button class="btn btn-outline" onclick="closeModal()">Отмена</button><button class="btn btn-accent" onclick="saveCourse(${editId||'null'})">${c?'Сохранить':'Создать'}</button></div></div>`;
  $('overlay1').classList.add('visible');
}

async function saveCourse(editId) {
  const title=$('f_title').value.trim(), desc=$('f_desc').value.trim(), dept=$('f_dept').value, level=$('f_level').value;
  const total_lessons=parseInt($('f_lessons').value)||8, duration=$('f_duration').value||'3 ч', icon=$('f_icon').value||'🎓';
  const division_id = deptToId(dept); // M-06: FK
  if (!title) { toast('Введите название'); return; }
  try {
    if (editId) { await DB.updateCourse(editId, {title,description:desc,dept,division_id,level,total_lessons,duration,icon}); toast('Курс обновлён'); }
    else { const mc=Math.max(Math.ceil(total_lessons/3),2); const mods=Array.from({length:mc},(_,i)=>({title:`Модуль ${i+1}`,lessons_count:Math.ceil(total_lessons/mc)})); await DB.createCourse({title,description:desc,dept,division_id,level,total_lessons,duration,icon,modules:mods}); toast('Курс создан!'); }
    Cache.invalidateCourses(); closeModal(); renderAdminCourses();
  } catch(e) { toast('Ошибка: '+e.message,'error'); }
}

function showConfirmDialog(opts) {
  const existing = document.getElementById('confirmDialog'); if (existing) existing.remove();
  const ov = document.createElement('div'); ov.id='confirmDialog';
  ov.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:1000;display:flex;align-items:center;justify-content:center;padding:20px';
  ov.innerHTML=`<div style="background:var(--surface);border-radius:16px;padding:28px;max-width:420px;width:100%;box-shadow:0 20px 60px rgba(0,0,0,.2)"><div style="font:700 17px var(--font-display);color:var(--primary);margin-bottom:8px">${opts.title}</div><div style="font-size:13.5px;color:var(--text-sec);line-height:1.6;margin-bottom:22px">${opts.text}</div><div style="display:flex;gap:10px;justify-content:flex-end"><button class="btn btn-outline" onclick="document.getElementById('confirmDialog').remove()">Отмена</button><button class="btn" id="confirmOkBtn" style="background:${opts.danger?'var(--danger)':'var(--primary)'};color:#fff">${opts.confirmText||'Подтвердить'}</button></div></div>`;
  ov.addEventListener('click',e=>{if(e.target===ov)ov.remove();}); document.body.appendChild(ov);
  document.getElementById('confirmOkBtn').addEventListener('click',()=>{ov.remove();opts.onConfirm();});
}

async function deleteCourse(id) {
  if (!Auth.isAdmin()) { toast('Только администратор','error'); return; }
  const c = (cachedCourses||[]).find(x=>x.id===id);
  showConfirmDialog({ title:'Удалить курс?', text:`Курс «${c?c.title:''}» и весь контент будут удалены.`, confirmText:'Удалить', danger:true, onConfirm: async()=>{ try { await DB.deleteCourse(id); Cache.invalidateCourses(); renderAdminCourses(); toast('Удалён'); } catch(e) { toast(e.message,'error'); } } });
}

// ═══════ ADMIN: USERS ═══════
async function renderAdminUsers() {
  if (!Auth.isAdmin()) { navigateTo('dashboard'); return; }
  showLoading('adminUsersTable');
  try {
    const users = await DB.getProfiles(); cachedProfiles = users;
    $('usersCount').textContent = `Всего: ${users.length}`;
    $('adminUsersTable').innerHTML = users.map(u=>`<tr><td><div class="emp-cell"><div class="emp-avatar">${esc(u.avatar)}</div><div><div class="emp-name">${esc(u.name)}</div><div class="emp-role">${esc(toLogin(u.email)||u.position||'')}</div></div></div></td><td><span class="tag">${esc(u.dept)||'—'}</span></td><td><span class="role-badge ${roleBadgeClass[u.role]}">${roleLabel[u.role]}</span></td><td><strong>${u.courses||0}</strong> / ${u.completed||0}</td><td>${u.status==='active'?'<span class="badge badge-success">Активен</span>':'<span class="badge badge-warning">Заблокирован</span>'}</td><td><div style="display:flex;gap:6px"><button class="btn btn-outline" style="padding:6px 12px" onclick="openAssignCoursesModal('${esc(u.id)}')">📚</button><button class="btn btn-outline" style="padding:6px 12px" onclick="openUserModal('${esc(u.id)}')">✏️</button></div></td></tr>`).join('');
  } catch(e) { console.error(e); }
}

async function openUserModal(editId) {
  if (!cachedDivisions.length) await loadDivisions();
  const u = editId&&editId!=='null'?(cachedProfiles||[]).find(x=>x.id===editId):null;
  $('modal1').innerHTML=`<div style="padding:22px 26px;border-bottom:1px solid var(--border-light)"><h3 style="font:700 19px var(--font-display);color:var(--primary)">${u?'Редактировать':'Новый'} пользователь</h3></div><div style="padding:22px 26px"><div class="form-row"><div class="form-group"><label class="form-label">Имя</label><input class="form-input" id="u_name" value="${esc(u?u.name:'')}"></div>${u?`<div class="form-group"><label class="form-label">Логин</label><input class="form-input" value="${esc(toLogin(u.email))}" disabled></div>`:`<div class="form-group"><label class="form-label">Логин</label><input class="form-input" id="u_login" placeholder="ivanov"></div>`}</div>${!u?'<div class="form-group"><label class="form-label">Пароль</label><input class="form-input" type="password" id="u_pass" placeholder="Мин. 6 символов"></div>':''}<div class="form-row"><div class="form-group"><label class="form-label">Подразделение</label><select class="form-select" id="u_dept">${DEPARTMENTS.slice(1).map(d=>`<option ${u&&u.dept===d?'selected':''}>${d}</option>`).join('')}</select></div><div class="form-group"><label class="form-label">Должность</label><input class="form-input" id="u_pos" value="${esc(u?u.position||'':'')}"></div></div><div class="form-row"><div class="form-group"><label class="form-label">Роль</label><select class="form-select" id="u_role"><option value="user" ${u&&u.role==='user'?'selected':''}>Сотрудник</option><option value="manager" ${u&&u.role==='manager'?'selected':''}>Менеджер</option><option value="admin" ${u&&u.role==='admin'?'selected':''}>Администратор</option></select></div><div class="form-group"><label class="form-label">Статус</label><select class="form-select" id="u_status"><option value="active" ${u&&u.status==='active'?'selected':''}>Активен</option><option value="blocked" ${u&&u.status==='blocked'?'selected':''}>Заблокирован</option></select></div></div><div class="form-actions"><button class="btn btn-outline" onclick="closeModal()">Отмена</button><button class="btn btn-accent" onclick="saveUser('${editId||''}')">${u?'Сохранить':'Создать'}</button></div></div>`;
  $('overlay1').classList.add('visible');
}

async function saveUser(editId) {
  const name=$('u_name').value.trim(), login=$('u_login')?$('u_login').value.trim():'', dept=$('u_dept').value;
  const position=$('u_pos').value.trim(), role=$('u_role').value, status=$('u_status').value;
  const division_id = deptToId(dept); // M-06: FK
  if (!name) { toast('Введите имя'); return; }
  if (!editId&&!login) { toast('Введите логин'); return; }
  const avatar = name.split(' ').map(w=>w[0]).join('').substring(0,2).toUpperCase();
  try {
    if (editId) { await DB.updateProfile(editId, {name,dept,division_id,position,role,status,avatar}); toast('Обновлён ✓'); }
    else { const pw=$('u_pass').value; if(!pw||pw.length<6){toast('Пароль мин. 6 символов');return;} await DB.createUserWithProfile(login,pw,{name,dept,division_id,position,role,status,avatar}); toast('Создан!'); }
    Cache.invalidateProfiles(); closeModal(); renderAdminUsers();
  } catch(e) { toast(e.message,'error'); }
}

// ═══════ MODAL ═══════
function closeModal() { $('overlay1').classList.remove('visible'); }

// ═══════ CONTENT EDITOR ═══════
async function openCourseContent(courseId) {
  contentCourseId = courseId; showLoading('page-admin-courses');
  try {
    const [course, modules, quizQs] = await Promise.all([DB.getCourse(courseId), DB.getModulesWithLessons(courseId), DB.getQuizQuestions(courseId)]);
    contentModules = modules; contentQuizQuestions = quizQs;
    renderContentEditor(course, modules, quizQs);
  } catch(e) { toast('Ошибка: '+e.message,'error'); renderAdminCourses(); }
}

function renderContentEditor(course, modules, quizQs) {
  $('page-admin-courses').innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px"><div><h2 style="font-size:18px;font-weight:700">${esc(course.icon)} ${esc(course.title)} — Контент</h2><p style="font-size:13px;color:var(--text-ter)">${modules.length} модулей · ${modules.reduce((s,m)=>s+(m.lessons||[]).length,0)} уроков · ${quizQs.length} вопросов</p></div><button class="btn btn-outline" onclick="renderAdminCourses()">← Назад</button></div><div class="card" style="margin-bottom:16px"><div class="card-header"><span class="card-title">📚 Модули и уроки</span><button class="btn btn-accent btn-sm" onclick="openModuleModal()">+ Модуль</button></div><div id="contentModules">${modules.length===0?'<div style="padding:20px;text-align:center;color:var(--text-ter)">Добавьте первый модуль</div>':modules.map(m=>renderModuleEditorBlock(m)).join('')}</div></div><div class="card"><div class="card-header"><span class="card-title">📝 Вопросы теста</span><button class="btn btn-accent btn-sm" onclick="openQuestionModal()">+ Вопрос</button></div><div id="contentQuiz">${renderQuizEditor(quizQs)}</div></div>`;
}

function renderModuleEditorBlock(m) {
  return `<div class="module-editor-block"><div class="module-editor-header"><div><strong>${esc(m.title)}</strong><span style="font-size:12px;color:var(--text-ter);margin-left:8px">(${(m.lessons||[]).length} уроков)</span></div><div class="module-editor-actions"><button class="btn btn-outline btn-sm" onclick="openLessonModal(${+m.id})">+ Урок</button><button class="btn btn-outline btn-icon" onclick="openModuleModal(${+m.id})">✏️</button><button class="btn btn-outline btn-icon btn-danger" onclick="deleteModule(${+m.id})">🗑</button></div></div>${(m.lessons||[]).map(l=>`<div class="lesson-editor-row"><span>${contentTypeLabel(l.content_type)} ${esc(l.title)}</span><div><button class="btn btn-outline btn-icon" onclick="openLessonModal(${+m.id},${+l.id})">✏️</button><button class="btn btn-outline btn-icon btn-danger" onclick="deleteLesson(${+l.id})">🗑</button></div></div>`).join('')}</div>`;
}

function renderQuizEditor(questions) {
  if (!questions.length) return '<div style="padding:20px;text-align:center;color:var(--text-ter)">Добавьте вопросы</div>';
  return questions.map((q,i) => { const opts=typeof q.options==='string'?JSON.parse(q.options):q.options; return `<div class="quiz-editor-row"><div class="quiz-editor-q"><strong>${i+1}.</strong> ${esc(q.question)}<div style="font-size:12px;color:var(--text-ter);margin-top:4px">✓ ${esc(opts[q.correct_index])||'—'}</div></div><div><button class="btn btn-outline btn-icon" onclick="openQuestionModal(${+q.id})">✏️</button><button class="btn btn-outline btn-icon btn-danger" onclick="deleteQuestion(${+q.id})">🗑</button></div></div>`; }).join('');
}

function openModuleModal(editId) {
  const m = editId?contentModules.find(x=>x.id===editId):null;
  const maxOrder = contentModules.reduce((mx,x)=>Math.max(mx,x.sort_order||0),0);
  $('modal1').innerHTML=`<div style="padding:22px 26px;border-bottom:1px solid var(--border-light)"><h3 style="font:700 19px var(--font-display);color:var(--primary)">${m?'Редактировать':'Новый'} модуль</h3></div><div style="padding:22px 26px"><div class="form-group"><label class="form-label">Название</label><input class="form-input" id="mod_title" value="${esc(m?m.title:'')}"></div><div class="form-group"><label class="form-label">Порядок</label><input class="form-input" type="number" id="mod_order" value="${m?m.sort_order:maxOrder+1}" min="1"></div><div class="form-actions"><button class="btn btn-outline" onclick="closeModal()">Отмена</button><button class="btn btn-accent" onclick="saveModule(${editId||'null'})">Сохранить</button></div></div>`;
  $('overlay1').classList.add('visible');
}

async function saveModule(editId) {
  const title=$('mod_title').value.trim(), sort_order=parseInt($('mod_order').value)||1;
  if (!title) { toast('Введите название'); return; }
  try {
    if (editId) await DB.updateModule(editId, {title,sort_order});
    else await DB.createModule({course_id:contentCourseId,title,sort_order});
    toast('Сохранено ✓'); closeModal(); openCourseContent(contentCourseId);
  } catch(e) { toast(e.message,'error'); }
}

async function deleteModule(id) {
  showConfirmDialog({title:'Удалить модуль?',text:'Все уроки модуля будут удалены.',confirmText:'Удалить',danger:true,onConfirm:async()=>{try{await DB.deleteModule(id);openCourseContent(contentCourseId);toast('Удалён');}catch(e){toast(e.message,'error');}}});
}

function openLessonModal(moduleId, editId) {
  const m = contentModules.find(x=>x.id===moduleId);
  const l = editId?(m?.lessons||[]).find(x=>x.id===editId):null;
  $('modal1').innerHTML=`<div style="padding:22px 26px;border-bottom:1px solid var(--border-light)"><h3 style="font:700 19px var(--font-display);color:var(--primary)">${l?'Редактировать':'Новый'} урок</h3></div><div style="padding:22px 26px"><div class="form-group"><label class="form-label">Название</label><input class="form-input" id="les_title" value="${esc(l?l.title:'')}"></div><div class="form-group"><label class="form-label">Тип</label><select class="form-select" id="les_type" onchange="toggleLessonFields()"><option value="text" ${l&&l.content_type==='text'?'selected':''}>Текст</option><option value="video" ${l&&l.content_type==='video'?'selected':''}>Видео</option><option value="file" ${l&&l.content_type==='file'?'selected':''}>Файл</option></select></div><div class="form-group" id="les_url_group" style="display:${l&&(l.content_type==='video'||l.content_type==='file')?'block':'none'}"><label class="form-label">URL</label><input class="form-input" id="les_url" value="${esc(l?l.file_url||'':'')}" placeholder="https://..."></div><div class="form-group"><label class="form-label">Содержание (markdown)</label><textarea class="form-textarea" id="les_content" style="min-height:200px">${esc(l?l.content||'':'')}</textarea></div><div class="form-group"><label class="form-label">Длительность (мин)</label><input class="form-input" type="number" id="les_dur" value="${l?l.duration_min||5:5}" min="1"></div><div class="form-actions"><button class="btn btn-outline" onclick="closeModal()">Отмена</button><button class="btn btn-accent" onclick="saveLesson(${+moduleId},${editId||'null'})">Сохранить</button></div></div>`;
  $('overlay1').classList.add('visible');
}

function toggleLessonFields() { const t=$('les_type').value; $('les_url_group').style.display=(t==='video'||t==='file')?'block':'none'; }

async function saveLesson(moduleId, editId) {
  const title=$('les_title').value.trim(), content_type=$('les_type').value;
  const content=$('les_content').value, file_url=$('les_url')?.value||'', duration_min=parseInt($('les_dur').value)||5;
  if (!title) { toast('Введите название'); return; }
  try {
    if (editId) await DB.updateLesson(editId, {title,content_type,content,file_url,duration_min});
    else await DB.createLesson(moduleId, {title,content_type,content,file_url,duration_min});
    toast('Сохранено ✓'); closeModal(); openCourseContent(contentCourseId);
  } catch(e) { toast(e.message,'error'); }
}

async function deleteLesson(id) {
  showConfirmDialog({title:'Удалить урок?',text:'Прогресс по этому уроку будет потерян.',confirmText:'Удалить',danger:true,onConfirm:async()=>{try{await DB.deleteLesson(id);openCourseContent(contentCourseId);toast('Удалён');}catch(e){toast(e.message,'error');}}});
}

function openQuestionModal(editId) {
  const q = editId?contentQuizQuestions.find(x=>x.id===editId):null;
  const opts = q?(typeof q.options==='string'?JSON.parse(q.options):q.options):['','','',''];
  const maxOrder = contentQuizQuestions.reduce((mx,x)=>Math.max(mx,x.sort_order||0),0);
  $('modal1').innerHTML=`<div style="padding:22px 26px;border-bottom:1px solid var(--border-light)"><h3 style="font:700 19px var(--font-display);color:var(--primary)">${q?'Редактировать':'Новый'} вопрос</h3></div><div style="padding:22px 26px"><div class="form-group"><label class="form-label">Вопрос</label><input class="form-input" id="qq_text" value="${esc(q?q.question:'')}"></div><div id="qq_opts">${opts.map((o,i)=>`<div class="form-group"><label class="form-label">Вариант ${['A','B','C','D'][i]}</label><div style="display:flex;gap:8px"><input class="form-input" id="qq_opt_${i}" value="${esc(o)}"><label style="display:flex;align-items:center;gap:4px;white-space:nowrap;font-size:13px"><input type="radio" name="qq_correct" value="${i}" ${q&&q.correct_index===i?'checked':(!q&&i===0?'checked':'')}>✓</label></div></div>`).join('')}</div><div class="form-group"><label class="form-label">Порядок</label><input class="form-input" type="number" id="qq_order" value="${q?q.sort_order:maxOrder+1}" min="1"></div><div class="form-actions"><button class="btn btn-outline" onclick="closeModal()">Отмена</button><button class="btn btn-accent" onclick="saveQuestion(${editId||'null'})">Сохранить</button></div></div>`;
  $('overlay1').classList.add('visible');
}

async function saveQuestion(editId) {
  const question=$('qq_text').value.trim();
  const options = [0,1,2,3].map(i=>$('qq_opt_'+i)?.value.trim()||'').filter(Boolean);
  const correct_index = parseInt(document.querySelector('input[name="qq_correct"]:checked')?.value)||0;
  const sort_order = parseInt($('qq_order').value)||1;
  if (!question) { toast('Введите вопрос'); return; }
  if (options.length<2) { toast('Минимум 2 варианта'); return; }
  try {
    if (editId) await DB.updateQuizQuestion(editId, {question,options,correct_index,sort_order});
    else await DB.createQuizQuestion({course_id:contentCourseId,question,options,correct_index,sort_order});
    toast('Сохранено ✓'); closeModal(); openCourseContent(contentCourseId);
  } catch(e) { toast(e.message,'error'); }
}

async function deleteQuestion(id) {
  showConfirmDialog({title:'Удалить вопрос?',text:'Вопрос будет удалён.',confirmText:'Удалить',danger:true,onConfirm:async()=>{try{await DB.deleteQuizQuestion(id);openCourseContent(contentCourseId);toast('Удалён');}catch(e){toast(e.message,'error');}}});
}

// ═══════ ASSIGN COURSES ═══════
let assignCoursesList = [];

async function openAssignCoursesModal(userId) {
  const [courses, enrolled] = await Promise.all([DB.getCourses(), DB.getUserEnrollmentsFull(userId)]);
  assignCoursesList = courses; cachedCourses = courses;
  const enrolledMap = {}; enrolled.forEach(e => { enrolledMap[e.course_id] = e; });
  $('modal1').innerHTML = `<div style="padding:22px 26px;border-bottom:1px solid var(--border-light)"><h3 style="font:700 19px var(--font-display);color:var(--primary)">Назначить курсы</h3></div><div style="padding:22px 26px"><div class="form-group"><input class="form-input" placeholder="🔍 Поиск..." oninput="filterAssignCourses(this.value)"></div><div id="assignList" style="max-height:400px;overflow-y:auto">${courses.map(c => renderAssignCourseItem(c, !!enrolledMap[c.id], enrolledMap[c.id], userId)).join('')}</div><div class="form-actions"><button class="btn btn-outline" onclick="closeModal()">Закрыть</button></div></div>`;
  $('overlay1').classList.add('visible');
}

function renderAssignCourseItem(c, isEnrolled, enrollment, userId) {
  return `<div class="assign-item" id="assign-${+c.id}" data-title="${esc(c.title).toLowerCase()}" data-dept="${esc(c.dept)}"><div style="display:flex;align-items:center;gap:10px;flex:1"><span>${esc(c.icon)}</span><div><div style="font-weight:600;font-size:13px">${esc(c.title)}</div><div style="font-size:11px;color:var(--text-ter)">${esc(c.dept)} · ${c.total_lessons} уроков</div></div></div><button class="btn btn-sm ${isEnrolled?'btn-outline':'btn-accent'}" onclick="toggleAssignment(${+c.id},'${esc(userId)}',this)">${isEnrolled?'Убрать':'Назначить'}</button></div>`;
}

async function toggleAssignment(courseId, userId, btn) {
  const isEnrolled = btn.textContent.trim()==='Убрать';
  try {
    if (isEnrolled) { await DB.unenrollUser(userId, courseId); btn.textContent='Назначить'; btn.className='btn btn-sm btn-accent'; toast('Снят с курса'); }
    else { await DB.enrollUser(userId, courseId); btn.textContent='Убрать'; btn.className='btn btn-sm btn-outline'; toast('Назначен ✓'); }
  } catch(e) { toast(e.message,'error'); }
}

function filterAssignCourses(val) {
  const q = (val||'').toLowerCase();
  document.querySelectorAll('.assign-item').forEach(el => { el.style.display = el.dataset.title.includes(q)?'flex':'none'; });
}

async function openAssignUsersModal(courseId, courseTitle) {
  const [profiles, enrolled] = await Promise.all([DB.getProfiles(), DB.getBulkEnrollments(courseId)]);
  cachedProfiles = profiles;
  const enrolledSet = new Set(enrolled.map(e=>e.user_id));
  $('modal1').innerHTML = `<div style="padding:22px 26px;border-bottom:1px solid var(--border-light)"><h3 style="font:700 19px var(--font-display);color:var(--primary)">Назначить: ${courseTitle}</h3></div><div style="padding:22px 26px"><div style="display:flex;gap:8px;margin-bottom:12px"><input class="form-input" placeholder="🔍 Поиск..." oninput="filterBulkUsers(${courseId})" id="bulkSearch"><select class="form-select" style="width:auto" onchange="bulkEnrollByDept(${courseId})" id="bulkDeptSelect"><option value="">По отделу...</option>${DEPARTMENTS.slice(1).map(d=>`<option value="${d}">${d}</option>`).join('')}</select></div><div id="bulkList" style="max-height:400px;overflow-y:auto">${profiles.map(p => renderBulkUserItem(p, enrolledSet.has(p.id), courseId)).join('')}</div><div class="form-actions"><button class="btn btn-outline" onclick="closeModal()">Закрыть</button></div></div>`;
  $('overlay1').classList.add('visible');
}

function renderBulkUserItem(p, isEnrolled, courseId) {
  return `<div class="assign-item" id="bulk-${esc(p.id)}" data-name="${esc(p.name).toLowerCase()}" data-dept="${esc(p.dept)}"><div style="display:flex;align-items:center;gap:10px;flex:1"><div class="emp-avatar" style="width:30px;height:30px;font-size:11px">${esc(p.avatar)}</div><div><div style="font-weight:600;font-size:13px">${esc(p.name)}</div><div style="font-size:11px;color:var(--text-ter)">${esc(p.dept)}</div></div></div><button class="btn btn-sm ${isEnrolled?'btn-outline':'btn-accent'}" onclick="toggleBulkUser('${esc(p.id)}',${+courseId},this)">${isEnrolled?'Убрать':'Назначить'}</button></div>`;
}

async function toggleBulkUser(userId, courseId, btn) {
  const isEnrolled = btn.textContent.trim()==='Убрать';
  try {
    if (isEnrolled) { await DB.unenrollUser(userId, courseId); btn.textContent='Назначить'; btn.className='btn btn-sm btn-accent'; }
    else { await DB.enrollUser(userId, courseId); btn.textContent='Убрать'; btn.className='btn btn-sm btn-outline'; }
  } catch(e) { toast(e.message,'error'); }
}

function filterBulkUsers(courseId) { const q=$('bulkSearch').value.toLowerCase(); document.querySelectorAll('#bulkList .assign-item').forEach(el=>{el.style.display=el.dataset.name.includes(q)?'flex':'none';}); }

async function bulkEnrollByDept(courseId) {
  const dept = $('bulkDeptSelect').value; if (!dept) return;
  const users = (cachedProfiles||[]).filter(p=>p.dept===dept);
  try {
    const rows = users.map(u => ({ user_id: u.id, course_id: courseId, assigned_by: Auth.currentUser.id }));
    const { data, error } = await sb.from('enrollments').upsert(rows, { onConflict: 'user_id,course_id', ignoreDuplicates: true });
    if (error) throw error;
    toast(`Назначено: ${users.length} сотрудников`);
  } catch(e) { toast(e.message, 'error'); }
  openAssignUsersModal(courseId, ''); // refresh
}

// ═══════ ADMIN: DIVISIONS ═══════
async function renderAdminDivisions() {
  if (!Auth.isAdmin()) { navigateTo('dashboard'); return; }
  showLoading('page-admin-divisions');
  try { await loadDivisions(); renderDivisionsPage(); } catch(e) { $('page-admin-divisions').innerHTML = tmpl.empty('⚠️','Ошибка'); }
}

function renderDivisionsPage() {
  $('page-admin-divisions').innerHTML = `<div class="card" style="margin-bottom:16px"><div class="card-header"><span class="card-title">Подразделения</span><button class="btn btn-accent" onclick="openDivisionModal()">+ Добавить</button></div><div class="divisions-grid">${cachedDivisions.length===0?'<div style="padding:20px;color:var(--text-ter);text-align:center">Нет подразделений</div>':cachedDivisions.map(d=>`<div class="division-card"><div class="division-color-bar" style="background:${esc(d.color)}"></div><div class="division-body"><div class="division-name">${esc(d.name)}</div>${d.description?`<div class="division-desc">${esc(d.description)}</div>`:''}</div><div class="division-actions"><button class="btn btn-outline btn-icon" onclick="openDivisionModal(${+d.id})">✏️</button><button class="btn btn-outline btn-icon btn-danger" onclick="deleteDivision(${+d.id},'${esc(d.name).replace(/'/g,"&#39;")}')">🗑</button></div></div>`).join('')}</div></div>`;
}

function openDivisionModal(editId) {
  const d = editId?cachedDivisions.find(x=>x.id===editId):null;
  const COLORS = ['#6366F1','#8B5CF6','#EC4899','#10B981','#F59E0B','#3B82F6','#06B6D4','#EF4444'];
  $('modal1').innerHTML=`<div style="padding:22px 26px;border-bottom:1px solid var(--border-light)"><h3 style="font:700 19px var(--font-display);color:var(--primary)">${d?'Редактировать':'Новое'} подразделение</h3></div><div style="padding:22px 26px;display:flex;flex-direction:column;gap:14px"><div class="form-group"><label class="form-label">Название</label><input class="form-input" id="div_name" value="${esc(d?d.name:'')}"></div><div class="form-group"><label class="form-label">Описание</label><input class="form-input" id="div_desc" value="${esc(d?d.description||'':'')}"></div><div class="form-group"><label class="form-label">Цвет</label><div class="division-color-picker">${COLORS.map(c=>`<button class="color-dot ${d&&d.color===c?'active':(!d&&c==='#6366F1'?'active':'')}" style="background:${c}" onclick="document.querySelectorAll('.division-color-picker .color-dot').forEach(b=>b.classList.remove('active'));this.classList.add('active');document.getElementById('div_color').value='${c}'"></button>`).join('')}<input type="hidden" id="div_color" value="${d?d.color:'#6366F1'}"></div></div><div style="display:flex;gap:10px;justify-content:flex-end"><button class="btn btn-outline" onclick="closeModal()">Отмена</button><button class="btn btn-accent" onclick="saveDivision(${editId||'null'})">Сохранить</button></div></div>`;
  $('overlay1').classList.add('visible');
}

async function saveDivision(editId) {
  const name=$('div_name').value.trim(), desc=$('div_desc').value.trim(), color=$('div_color').value||'#6366F1';
  if (!name) { toast('Введите название','error'); return; }
  try { if (editId) { await DB.updateDivision(editId,{name,description:desc,color}); toast('Обновлено ✓'); } else { await DB.createDivision(name,desc,color); toast('Создано ✓'); } closeModal(); await loadDivisions(); renderDivisionsPage(); } catch(e) { toast(e.message,'error'); }
}

async function deleteDivision(id, name) {
  showConfirmDialog({title:'Удалить подразделение?',text:`«${name}» будет удалено.`,confirmText:'Удалить',danger:true,onConfirm:async()=>{try{await DB.deleteDivision(id);await loadDivisions();renderDivisionsPage();toast('Удалено');}catch(e){toast(e.message,'error');}}});
}

// ═══════ INIT ═══════
document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('.nav-item[data-page]').forEach(b => b.addEventListener('click', () => navigateTo(b.dataset.page)));
  $('menuBtn')?.addEventListener('click', () => {
    const s = $('sidebar'), isHidden = s.classList.toggle('hidden'); $('main').classList.toggle('full');
    let ov = document.getElementById('sidebarOverlay');
    if (!isHidden) { if (!ov) { ov=document.createElement('div'); ov.id='sidebarOverlay'; ov.className='sidebar-overlay'; ov.addEventListener('click',()=>{s.classList.add('hidden');$('main').classList.add('full');ov.remove();}); document.body.appendChild(ov); } }
    else { if (ov) ov.remove(); }
  });
  const lf = $('loginForm'); if (lf) lf.addEventListener('submit', e => AuthUI.handleLogin(e));
  const lo = $('logoutBtn'); if (lo) lo.addEventListener('click', () => AuthUI.handleLogout());
  $('overlay1')?.addEventListener('click', closeModal);
  $('modal1')?.addEventListener('click', e => e.stopPropagation());
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
  AuthUI.init();
  AuthUI.checkSession().then(async () => { await loadDivisions(); if (!restoreFromUrl()) navigateTo('dashboard'); }).catch(()=>{});
});
