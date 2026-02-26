// ═══════════════════════════════════════
// НОВЫЙСВЕТ LMS — HTML Templates
// All user-provided data escaped via esc()
// ═══════════════════════════════════════

const tmpl = {
  empty(icon, text) { return `<div class="empty-state"><div class="empty-state-icon">${icon}</div><div class="empty-state-text">${esc(text)}</div></div>`; },
  emptyWithAction(icon, text, btnText, onclick) { return `<div class="empty-state"><div class="empty-state-icon">${icon}</div><div class="empty-state-text">${esc(text)}</div><button class="btn btn-accent" style="margin-top:14px" onclick="${esc(onclick)}">${esc(btnText)}</button></div>`; },
  loading() { return '<div class="loading-spinner"><div class="spinner"></div>Загрузка...</div>'; },

  statCard(icon, value, label, iconBg, delay='') {
    return `<div class="card stat-card fade-up${delay?' '+delay:''}"><div class="stat-top"><div class="stat-icon" style="background:${iconBg}">${icon}</div></div><div class="stat-value">${esc(value)}</div><div class="stat-label">${esc(label)}</div></div>`;
  },

  barChartCol(value, label, isLast, max) {
    const h = max > 0 ? (value/max)*115 : 0;
    return `<div class="bar-col"><span class="bar-val">${esc(value)}</span><div class="bar-rect${isLast?' highlight':''}" style="height:${h}px"></div><span class="bar-label">${esc(label)}</span></div>`;
  },

  deptRow(dept, pct, count, pb) {
    return `<div class="dept-row"><div class="dept-info"><span class="dept-name">${esc(dept)||'Без отдела'}</span><span class="dept-meta">${pct}% · ${count} чел.</span></div><div style="flex:1">${pb}</div></div>`;
  },

  dashCourseRow(c, levelBadge) {
    return `<tr class="clickable" onclick="navigateTo('course-detail',${+c.id})"><td><div class="dash-course-cell"><span class="dash-course-icon">${esc(c.icon)}</span><div><div class="dash-course-title">${esc(c.title)}</div><div class="dash-course-meta">${c.total_lessons||0} уроков · ${esc(c.duration)}</div></div></div></td><td><span class="tag">${esc(c.dept)}</span></td><td>${levelBadge}</td><td><strong>${c.enrolled||0}</strong></td><td><span class="rating-text">★ ${c.rating||0}</span></td></tr>`;
  },

  userGreeting(name, dept, position, avatar, color) {
    return `<div class="user-dashboard-greeting"><div class="user-avatar-large" style="background:${esc(color)||'#1a2744'}">${esc(avatar)}</div><div><div class="greeting-text">${esc(name)}!</div><div class="greeting-sub">${[dept,position].filter(Boolean).map(esc).join(' · ')}</div></div></div>`;
  },

  courseCard(c, pct, quizHtml, levelBadge, pb) {
    return `<div class="card course-card fade-up" onclick="navigateTo('course-detail',${+c.id})"><div class="course-card-top"><div class="course-icon">${esc(c.icon)}</div>${levelBadge}</div><div class="course-body"><h3>${esc(c.title)}</h3><p>${esc(c.description)}</p></div><div class="course-progress"><div class="course-progress-info"><span class="course-progress-label">Прогресс</span><div class="course-progress-right">${quizHtml}<span class="course-progress-pct ${pct===100?'complete':''}">${pct}%</span></div></div>${pb}</div><div class="course-footer"><span>${c.total_lessons||0} уроков · ${esc(c.duration)}</span><span>★ ${c.rating||0} · ${c.enrolled||0} чел.</span></div></div>`;
  },

  quizBadge(score, passed) { return `<span class="quiz-badge ${passed?'passed':'failed'}">${passed?'✅':'❌'} ${score}%</span>`; },

  courseDetailHeader(c, enrolled, quizResult, levelBadge, pct, pb) {
    const qb = quizResult ? `<span class="quiz-badge-lg ${quizResult.passed?'passed':'failed'}">${quizResult.passed?'✅':'❌'} Тест: ${quizResult.score}%</span>` : `<span class="quiz-badge-lg none">Тест не пройден</span>`;
    return `<div class="card course-detail-header"><div class="course-detail-top"><div class="course-icon course-icon-lg">${esc(c.icon)}</div><div class="course-detail-info"><div class="course-detail-title-row"><h2 class="course-detail-title">${esc(c.title)}</h2>${levelBadge}</div><p class="course-detail-desc">${esc(c.description)}</p><div class="course-detail-meta"><span>📖 ${c.total_lessons||0} уроков</span><span>⏱ ${esc(c.duration)}</span><span>👥 ${c.enrolled||0}</span><span class="rating-text">★ ${c.rating||0}</span><span class="meta-divider">${qb}</span></div>${!enrolled?`<button class="btn btn-accent enroll-btn" onclick="enrollInCourse(${+c.id})">Записаться на курс</button>`:''}</div></div><div class="course-detail-progress"><div class="course-detail-progress-label"><span>Прогресс: ${c.doneLessons||0} из ${c.totalLessons||0} уроков</span><span class="course-progress-pct ${pct===100?'complete':''}">${pct}%</span></div>${pb}</div></div>`;
  },

  moduleBlock(m, mi, courseId, enrolled) {
    const done = m.lessons.filter(l=>l.done).length;
    const rows = m.lessons.length === 0 ? '<div class="lesson-item-empty">Уроки не добавлены</div>' : m.lessons.map((l,li) => tmpl.lessonRow(l,li,courseId)).join('');
    const firstLesson = m.lessons.length > 0 ? m.lessons[0] : null;
    const start = enrolled && firstLesson ? `<div class="module-start-row"><button class="btn btn-accent btn-sm" onclick="event.stopPropagation();navigateTo('lesson',{lessonId:${+firstLesson.id},courseId:${+courseId}})">${m.done?'🔁 Повторить':m.lessons.some(l=>l.done)?'▶ Продолжить':'▶ Начать модуль'}</button></div>` : '';
    return `<div class="module-block" id="module-block-${+m.id}"><div class="module-item module-header-row" onclick="toggleModule(${+m.id})"><div class="module-left"><div class="module-num ${m.done?'done':'pending'}">${m.done?'✓':mi+1}</div><div><div class="module-name">${esc(m.title)}</div><div class="module-lessons">${m.lessons.length} урок(а) · ${done}/${m.lessons.length} пройдено</div></div></div><div class="module-header-right">${m.done?'<span class="badge badge-success">Пройден</span>':''}<span class="module-toggle-icon" id="toggle-icon-${+m.id}">▾</span></div></div><div class="module-lessons-list" id="lessons-list-${+m.id}">${rows}${start}</div></div>`;
  },

  lessonRow(l, li, courseId) {
    return `<div class="lesson-item ${l.done?'done':''}" onclick="navigateTo('lesson',{lessonId:${+l.id},courseId:${+courseId}})"><div class="lesson-item-left"><div class="lesson-num ${l.done?'done':''}">${l.done?'✓':li+1}</div><div><div class="lesson-title">${esc(l.title)}</div><div class="lesson-meta">${contentTypeLabel(l.content_type)}${l.duration_min?` · ${l.duration_min} мин`:''}</div></div></div><span class="lesson-arrow">→</span></div>`;
  },

  lessonPage(lesson, course, contentHtml, prev, next, isDone, courseId) {
    const prevBtn = prev ? `<button class="btn btn-outline btn-sm" onclick="navigateTo('lesson',{lessonId:${+prev.id},courseId:${+courseId}})">← Предыдущий</button>` : '';
    const nextBtn = next ? `<button class="btn btn-accent btn-sm" onclick="navigateTo('lesson',{lessonId:${+next.id},courseId:${+courseId}})">Следующий →</button>` : `<button class="btn btn-accent btn-sm" onclick="navigateTo('quiz',${+courseId})">📝 Пройти тест</button>`;
    const completeBtn = isDone ? '<span class="badge badge-success" style="padding:8px 16px;font-size:14px">✓ Пройден</span>' : `<button class="btn btn-accent" id="completeLessonBtn" onclick="completeLesson(${+lesson.id},${+courseId})">✓ Отметить пройденным</button>`;
    return `<div class="lesson-view"><div class="lesson-breadcrumb"><a href="#" onclick="navigateTo('course-detail',${+courseId})">${esc(course.title)}</a> → ${esc(lesson.title)}</div><div class="card lesson-card"><h2>${esc(lesson.title)}</h2><div class="lesson-content">${contentHtml}</div><div class="lesson-actions">${completeBtn}<div class="lesson-nav">${prevBtn}${nextBtn}</div></div></div></div>`;
  },

  quizBlocked(pct, courseId, pb) {
    return `<div class="quiz-blocked"><div class="empty-state-icon">🔒</div><h3>Тест заблокирован</h3><p>Пройдите все уроки курса для доступа к тесту.<br>Ваш прогресс: <strong>${pct}%</strong></p><div class="quiz-blocked-bar">${pb}</div><div class="quiz-blocked-actions"><button class="btn btn-accent" onclick="navigateTo('course-detail',${+courseId})">▶ Продолжить обучение</button></div></div>`;
  },

  quizQuestion(q, qi, total, answered, pb) {
    const opts = typeof q.options==='string'?JSON.parse(q.options):q.options;
    const L = ['A','B','C','D'];
    const prevBtn = qi>0 ? `<button class="btn btn-outline" onclick="quizCurrent=${qi-1};renderQuiz()">← Назад</button>` : '<div></div>';
    const isLast = qi === total - 1;
    const allAnswered = Object.keys(window.quizAnswers||{}).length >= total;
    const nextBtn = isLast
      ? `<button class="btn btn-accent ${allAnswered?'':'btn-disabled'}" onclick="${allAnswered?'submitQuiz()':''}" ${allAnswered?'':'disabled'}>✅ Завершить тест</button>`
      : `<button class="btn btn-accent" onclick="quizCurrent=${qi+1};renderQuiz()">Далее →</button>`;
    return `<div class="quiz-container"><div class="quiz-header"><span class="quiz-subtitle">Тестирование</span><span class="quiz-counter">Вопрос ${qi+1} / ${total}</span></div>${pb}<div class="card quiz-card"><div class="quiz-question"><h3>${esc(q.question)}</h3><div class="quiz-options">${opts.map((o,i)=>`<button class="quiz-option ${answered===i?'selected':''}" onclick="quizAnswers[${qi}]=${i};renderQuiz()"><span class="quiz-option-letter">${L[i]}</span>${esc(o)}</button>`).join('')}</div></div></div><div class="quiz-nav">${prevBtn}${nextBtn}</div></div>`;
  },

  quizResultItem(q, userAnswer) {
    const ok = userAnswer === q.correct_index;
    const opts = typeof q.options==='string'?JSON.parse(q.options):q.options;
    return `<div class="result-item"><span class="result-mark ${ok?'correct':'wrong'}">${ok?'✓':'✗'}</span><div class="result-item-body"><div class="result-q ${ok?'':'wrong-text'}">${esc(q.question)}</div>${!ok?`<div class="result-correct-answer">✓ Правильно: ${esc(opts[q.correct_index])}</div>`:''}</div></div>`;
  },

  historyRow(a, i) {
    return `<tr><td class="attempt-num">${i+1}</td><td class="attempt-date">${fmtDate(a.taken_at)}</td><td><strong class="${a.passed?'score-pass':'score-fail'}">${a.score}%</strong></td><td>${a.passed?'<span class="badge badge-success">Пройден</span>':'<span class="badge badge-warning">Не пройден</span>'}</td></tr>`;
  },

  adminCourseRow(c, levelBadge, isAdmin) {
    const safeTitle = esc(c.title).replace(/'/g,"&#39;");
    return `<tr><td><div class="admin-course-cell"><span class="admin-course-icon">${esc(c.icon)}</span><div><div class="admin-course-title">${esc(c.title)}</div><div class="admin-course-desc">${esc((c.description||'').substring(0,50))}...</div></div></div></td><td><span class="tag">${esc(c.dept)}</span></td><td>${levelBadge}</td><td>${c.total_lessons||0}</td><td>${c.enrolled||0}</td><td><div class="admin-course-actions"><button class="btn btn-outline btn-sm" onclick="openCourseContent(${+c.id})">📚 Контент</button><button class="btn btn-accent btn-sm" onclick="openAssignUsersModal(${+c.id},'${safeTitle}')">👥 Назначить</button><button class="btn btn-outline btn-icon" onclick="openCourseModal(${+c.id})">✏️</button>${isAdmin?`<button class="btn btn-outline btn-icon btn-danger" onclick="deleteCourse(${+c.id})">🗑</button>`:''}</div></td></tr>`;
  },

  myCourseRow(e, course, quizResult) {
    const pct = e.progressPct || 0;
    return `<div class="my-course-row" onclick="navigateTo('course-detail',${+e.course_id})"><div class="my-course-icon">${esc(course.icon)||'📚'}</div><div class="my-course-info"><div class="my-course-title">${esc(course.title)||'—'}</div><div class="my-course-meta">${esc(course.dept)||''} · ${course.total_lessons||0} уроков</div></div><div class="my-course-progress"><div class="my-course-pct">${pct}%</div>${progressBar(pct,pct===100?'green':'gold',4)}</div><div class="my-course-score">${quizResult?`<span class="quiz-badge ${quizResult.passed?'passed':'failed'}">Тест: ${quizResult.score}%</span>`:'<span class="score-none">Тест не сдан</span>'}</div><span class="my-course-arrow">→</span></div>`;
  },

  myCourseSection(title, icon, rows) {
    if (!rows?.length) return '';
    return `<div class="card my-course-section"><div class="card-header"><span class="card-title">${icon} ${esc(title)}</span><span class="section-count">${rows.length}</span></div><div class="my-courses-list">${rows.join('')}</div></div>`;
  },

  profilePage(profile, savedColor) {
    const COLORS = ['#1a2744','#6366F1','#8B5CF6','#10B981','#F59E0B','#EF4444','#EC4899','#06B6D4'];
    return `<div class="profile-layout"><div class="card profile-card"><div class="profile-avatar-section"><div class="profile-avatar-big" id="profileAvatarBig" style="background:${esc(savedColor)}">${esc(profile.avatar)}</div><div class="profile-avatar-colors">${COLORS.map(c=>`<button class="color-dot ${c===savedColor?'active':''}" style="background:${c}" onclick="setAvatarColor('${c}')"></button>`).join('')}</div></div><div class="profile-fields"><div class="form-group"><label class="form-label">Имя</label><input class="form-input" id="prof_name" value="${esc(profile.name||'')}"></div><div class="form-group"><label class="form-label">Должность</label><input class="form-input" id="prof_pos" value="${esc(profile.position||'')}" placeholder="Укажите должность"></div><div class="form-group"><label class="form-label">Email</label><input class="form-input" value="${esc(profile.email||'')}" disabled style="opacity:.6"></div><div class="form-group"><label class="form-label">Отдел</label><input class="form-input" value="${esc(profile.dept||'')}" disabled style="opacity:.6"></div><div class="form-group"><label class="form-label">Роль</label><input class="form-input" value="${esc(roleLabel[profile.role]||profile.role)}" disabled style="opacity:.6"></div><div class="form-actions"><button class="btn btn-accent" onclick="saveProfile()">Сохранить изменения</button></div></div></div></div>`;
  }
};
