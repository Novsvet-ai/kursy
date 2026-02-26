// ═══════════════════════════════════════
// НОВЫЙСВЕТ LMS HYBRID — Supabase Layer
// ═══════════════════════════════════════

const SUPABASE_URL = 'https://oraofvtnahjzmjxzxffv.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9yYW9mdnRuYWhqem1qeHp4ZmZ2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzIwMDczODgsImV4cCI6MjA4NzU4MzM4OH0.4J0hptQhWZ-Z_9FiJmycbabb8mUXkF7Ga9Y94-9gedk';

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const toEmail = login => login.includes('@') ? login : login.toLowerCase().replace(/\s+/g,'') + '@lms.local';
const toLogin = email => email ? email.replace('@lms.local','') : '';

// ═══════ XSS PROTECTION ═══════
function esc(s) {
  if (s == null) return '';
  const d = document.createElement('div');
  d.textContent = String(s);
  return d.innerHTML;
}

// ═══════ AUTH ═══════
const Auth = {
  currentUser: null,
  currentProfile: null,

  async getSession() {
    const { data: { session } } = await sb.auth.getSession();
    return session;
  },

  async signIn(login, password) {
    const email = toEmail(login);
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw error;
    this.currentUser = data.user;
    await this.loadProfile();
    // Проверка blocked (из B)
    if (this.currentProfile?.status === 'blocked') {
      await sb.auth.signOut();
      this.currentUser = null; this.currentProfile = null;
      throw new Error('Ваш аккаунт заблокирован. Обратитесь к администратору.');
    }
    return data;
  },

  async signOut() {
    await sb.auth.signOut();
    this.currentUser = null;
    this.currentProfile = null;
  },

  async loadProfile() {
    if (!this.currentUser) return null;
    const { data, error } = await sb.from('profiles').select('*').eq('id', this.currentUser.id).maybeSingle();
    if (error) { console.warn('loadProfile:', error.message); return null; }
    if (!data) {
      const email = this.currentUser.email || '';
      const name = email.split('@')[0] || 'Пользователь';
      const avatar = name.substring(0, 2).toUpperCase();
      const { data: created } = await sb.from('profiles').upsert({
        id: this.currentUser.id, email, name, avatar, role: 'user', dept: '', status: 'active'
      }).select().maybeSingle();
      if (created) created.login = toLogin(created.email);
      this.currentProfile = created || { id: this.currentUser.id, email, name, avatar, login: toLogin(email), role: 'user', dept: '', status: 'active' };
      return this.currentProfile;
    }
    data.login = toLogin(data.email);
    this.currentProfile = data;
    return data;
  },

  isAdmin() { return this.currentProfile?.role === 'admin'; },
  isManager() { return this.currentProfile?.role === 'manager'; },
  isUser() { return this.currentProfile?.role === 'user'; },

  onAuthChange(cb) {
    sb.auth.onAuthStateChange((event, session) => {
      this.currentUser = session?.user || null;
      cb(event, session);
    });
  }
};

// ═══════ DB ═══════
const DB = {
  // ── КУРСЫ ──
  async getCourses() {
    const [{ data, error }, { data: stats }] = await Promise.all([
      sb.from('courses').select('*, modules(*)').order('created_at', { ascending: false }),
      sb.from('course_stats').select('*')
    ]);
    if (error) throw error;
    const sm = {}; (stats||[]).forEach(s => { sm[s.course_id] = s; });
    for (const c of data) {
      c.enrolled = sm[c.id]?.enrolled_count || 0;
      if (c.modules) c.modules.sort((a, b) => a.sort_order - b.sort_order);
    }
    return data;
  },

  async getCourse(id) {
    const { data, error } = await sb.from('courses').select('*, modules(*)').eq('id', id).maybeSingle();
    if (error) throw error;
    if (data?.modules) data.modules.sort((a, b) => a.sort_order - b.sort_order);
    const { count } = await sb.from('enrollments').select('*', { count: 'exact', head: true }).eq('course_id', id);
    data.enrolled = count || 0;
    return data;
  },

  async createCourse(courseData) {
    const { modules, ...course } = courseData;
    course.created_by = Auth.currentUser.id;
    const { data, error } = await sb.from('courses').insert(course).select().maybeSingle();
    if (error) throw error;
    if (modules?.length) {
      const md = modules.map((m, i) => ({ course_id: data.id, title: m.title || m.name, sort_order: i + 1, lessons_count: m.lessons_count || 0 }));
      await sb.from('modules').insert(md);
    }
    return data;
  },

  async updateCourse(id, courseData) {
    const { modules, enrolled, ...course } = courseData;
    const { data, error } = await sb.from('courses').update(course).eq('id', id).select().maybeSingle();
    if (error) throw error;
    return data;
  },

  async deleteCourse(id) {
    const { error } = await sb.from('courses').delete().eq('id', id);
    if (error) throw error;
  },

  // ── ПРОФИЛИ ──
  async getProfiles() {
    const [{ data, error }, { data: enrollData }, { data: quizData }] = await Promise.all([
      sb.from('profiles').select('*').order('name'),
      sb.from('enrollments').select('user_id, completed_at'),
      sb.from('quiz_results').select('user_id, score')
    ]);
    if (error) throw error;
    const em = {}, qm = {};
    (enrollData||[]).forEach(e => { if (!em[e.user_id]) em[e.user_id] = { t:0, c:0 }; em[e.user_id].t++; if (e.completed_at) em[e.user_id].c++; });
    (quizData||[]).forEach(r => { if (!qm[r.user_id]) qm[r.user_id] = { s:0, n:0 }; qm[r.user_id].s += r.score; qm[r.user_id].n++; });
    for (const u of data) {
      const e = em[u.id] || { t:0, c:0 }, q = qm[u.id];
      u.courses = e.t; u.completed = e.c;
      u.avgScore = q ? Math.round(q.s / q.n) : 0;
    }
    return data;
  },

  async updateProfile(id, d) {
    const { data, error } = await sb.from('profiles').update(d).eq('id', id).select().maybeSingle();
    if (error) throw error; return data;
  },

  // ── СОЗДАНИЕ ЮЗЕРА (с session swap fix) ──
  _isCreatingUser: false,

  async createUserWithProfile(login, password, profileData) {
    const email = toEmail(login);
    // Сохраняем текущую сессию админа
    const { data: { session: adminSession } } = await sb.auth.getSession();
    if (!adminSession) throw new Error('Нет активной сессии администратора');

    this._isCreatingUser = true;
    try {
      const { data: authData, error: authError } = await sb.auth.signUp({
        email, password,
        options: { data: { name: profileData.name } } // role NOT passed — always 'user' via trigger
      });
      if (authError) {
        if (authError.message?.includes('already registered')) throw new Error('Пользователь с таким email уже существует');
        throw authError;
      }
      const userId = authData.user?.id;
      if (!userId) throw new Error('Не удалось создать пользователя. Отключите Email Confirmations в Supabase.');

      // Восстанавливаем сессию админа
      try {
        await sb.auth.setSession({ access_token: adminSession.access_token, refresh_token: adminSession.refresh_token });
      } catch (sessionErr) {
        console.warn('Session restore failed, re-authenticating...', sessionErr);
        // Если токен expired — сессия всё равно восстановится через onAuthStateChange
      }

      // Ожидание триггера
      let profile = null;
      for (let i = 0; i < 10; i++) {
        await new Promise(r => setTimeout(r, 500));
        const { data } = await sb.from('profiles').select('id').eq('id', userId).maybeSingle();
        if (data) { profile = data; break; }
      }
    if (!profile) {
      await sb.from('profiles').upsert({ id: userId, email, ...profileData });
    } else {
      await sb.from('profiles').update(profileData).eq('id', userId);
    }
    return userId;
    } finally {
      this._isCreatingUser = false;
    }
  },

  // ── ЗАПИСИ НА КУРСЫ ──
  async enroll(courseId) {
    const { data, error } = await sb.from('enrollments').insert({ user_id: Auth.currentUser.id, course_id: courseId }).select().maybeSingle();
    if (error) { if (error.code === '23505') return null; throw error; }
    return data;
  },

  async isEnrolled(courseId) {
    const { count } = await sb.from('enrollments').select('*', { count: 'exact', head: true }).eq('user_id', Auth.currentUser.id).eq('course_id', courseId);
    return count > 0;
  },

  async getMyEnrollments() {
    const { data, error } = await sb.from('enrollments').select('course_id, enrolled_at, completed_at, deadline, courses(*)').eq('user_id', Auth.currentUser?.id);
    if (error) throw error; return data || [];
  },

  async getUserEnrollments(userId) {
    const { data, error } = await sb.from('enrollments').select('course_id').eq('user_id', userId);
    if (error) throw error;
    return (data||[]).map(e => e.course_id);
  },

  async getUserEnrollmentsFull(userId) {
    const { data, error } = await sb.from('enrollments').select('course_id, enrolled_at, completed_at').eq('user_id', userId);
    if (error) throw error; return data || [];
  },

  async enrollUser(userId, courseId) {
    const { data, error } = await sb.from('enrollments').insert({ user_id: userId, course_id: courseId, assigned_by: Auth.currentUser.id }).select().maybeSingle();
    if (error) { if (error.code === '23505') return null; throw error; }
    return data;
  },

  async unenrollUser(userId, courseId) {
    const { error } = await sb.from('enrollments').delete().eq('user_id', userId).eq('course_id', courseId);
    if (error) throw error;
  },

  async getBulkEnrollments(courseId) {
    const { data, error } = await sb.from('enrollments').select('user_id, enrolled_at, completed_at').eq('course_id', courseId);
    if (error) throw error; return data || [];
  },

  // ── УРОКИ ──
  async getLessons(moduleId) {
    const { data, error } = await sb.from('lessons').select('*').eq('module_id', moduleId).order('sort_order');
    if (error) throw error; return data || [];
  },

  async getLessonsByCourse(courseId) {
    const { data: mods } = await sb.from('modules').select('id').eq('course_id', courseId);
    if (!mods?.length) return [];
    const { data, error } = await sb.from('lessons').select('*, modules(title, sort_order, course_id)').in('module_id', mods.map(m => m.id)).order('sort_order');
    if (error) throw error; return data || [];
  },

  async getLesson(lessonId) {
    const { data, error } = await sb.from('lessons').select('*, modules(id, title, course_id, sort_order)').eq('id', lessonId).maybeSingle();
    if (error) throw error; return data;
  },

  async markLessonComplete(lessonId) {
    const { error } = await sb.from('lesson_progress').upsert({
      user_id: Auth.currentUser.id, lesson_id: lessonId, completed: true, completed_at: new Date().toISOString()
    }, { onConflict: 'user_id,lesson_id' });
    if (error) throw error;
  },

  async getCourseWithProgress(courseId) {
    const [{ data: course, error }, { data: modules }] = await Promise.all([
      sb.from('courses').select('*').eq('id', courseId).maybeSingle(),
      sb.from('modules').select('*').eq('course_id', courseId).order('sort_order')
    ]);
    if (error) throw error;

    const moduleIds = (modules||[]).map(m => m.id);
    let allLessons = [];
    if (moduleIds.length) {
      const { data: ls } = await sb.from('lessons').select('*').in('module_id', moduleIds).order('sort_order');
      allLessons = ls || [];
    }

    // M-08: Filter progress by THIS course's lessons only (not all)
    const lessonIds = allLessons.map(l => l.id);
    let completedSet = new Set();
    if (lessonIds.length) {
      const { data: progressData } = await sb.from('lesson_progress').select('lesson_id')
        .eq('user_id', Auth.currentUser.id).in('lesson_id', lessonIds).eq('completed', true);
      completedSet = new Set((progressData||[]).map(r => r.lesson_id));
    }
    const lessonsByModule = {};
    allLessons.forEach(l => {
      if (!lessonsByModule[l.module_id]) lessonsByModule[l.module_id] = [];
      lessonsByModule[l.module_id].push({ ...l, done: completedSet.has(l.id) });
    });

    const enrichedModules = (modules||[]).map(m => ({
      ...m, lessons: lessonsByModule[m.id] || [],
      done: (lessonsByModule[m.id]||[]).length > 0 && (lessonsByModule[m.id]||[]).every(l => l.done)
    }));

    const totalLessons = allLessons.length;
    const doneLessons = allLessons.filter(l => completedSet.has(l.id)).length;
    const progressPct = totalLessons > 0 ? Math.round((doneLessons / totalLessons) * 100) : 0;
    const { count } = await sb.from('enrollments').select('*', { count: 'exact', head: true }).eq('course_id', courseId);

    return { ...course, modules: enrichedModules, progressPct, doneLessons, totalLessons, enrolled: count || 0 };
  },

  async getCourseCompletionPct(courseId) {
    const { data: mods } = await sb.from('modules').select('id').eq('course_id', courseId);
    if (!mods?.length) return 100;
    const { data: lessons } = await sb.from('lessons').select('id').in('module_id', mods.map(m => m.id));
    if (!lessons?.length) return 100;
    const { data: progress } = await sb.from('lesson_progress').select('lesson_id').eq('user_id', Auth.currentUser.id).in('lesson_id', lessons.map(l => l.id)).eq('completed', true);
    return Math.round(((progress||[]).length / lessons.length) * 100);
  },

  // ── УРОКИ CRUD ──
  async createLesson(moduleId, lessonData) {
    const { data: existing } = await sb.from('lessons').select('sort_order').eq('module_id', moduleId).order('sort_order', { ascending: false }).limit(1);
    const nextOrder = existing?.[0] ? existing[0].sort_order + 1 : 1;
    const { data, error } = await sb.from('lessons').insert({ ...lessonData, module_id: moduleId, sort_order: nextOrder }).select().maybeSingle();
    if (error) throw error; return data;
  },

  async updateLesson(id, d) {
    const { data, error } = await sb.from('lessons').update(d).eq('id', id).select().maybeSingle();
    if (error) throw error; return data;
  },

  async deleteLesson(id) { const { error } = await sb.from('lessons').delete().eq('id', id); if (error) throw error; },

  // ── МОДУЛИ CRUD ──
  async getModulesWithLessons(courseId) {
    const { data: modules, error: mErr } = await sb.from('modules').select('*').eq('course_id', courseId).order('sort_order');
    if (mErr) throw mErr;
    if (!modules?.length) return [];
    const { data: lessons } = await sb.from('lessons').select('*').in('module_id', modules.map(m => m.id)).order('sort_order');
    return modules.map(m => ({ ...m, lessons: (lessons||[]).filter(l => l.module_id === m.id) }));
  },

  async createModule(d) { const { data, error } = await sb.from('modules').insert(d).select().maybeSingle(); if (error) throw error; return data; },
  async updateModule(id, d) { const { error } = await sb.from('modules').update(d).eq('id', id); if (error) throw error; },
  async deleteModule(id) { const { error } = await sb.from('modules').delete().eq('id', id); if (error) throw error; },

  // ── ВОПРОСЫ ──
  // Admin/manager: full access with correct_index
  async getQuizQuestions(courseId) {
    const { data, error } = await sb.from('quiz_questions').select('*').eq('course_id', courseId).order('sort_order');
    if (error) throw error; return data || [];
  },
  // User: questions WITHOUT correct_index (via RPC)
  async getQuizForUser(courseId) {
    const { data, error } = await sb.rpc('get_quiz_for_user', { p_course_id: courseId });
    if (error) throw error; return data || [];
  },
  async createQuizQuestion(d) { const { data, error } = await sb.from('quiz_questions').insert(d).select().maybeSingle(); if (error) throw error; return data; },
  async updateQuizQuestion(id, d) { const { error } = await sb.from('quiz_questions').update(d).eq('id', id); if (error) throw error; },
  async deleteQuizQuestion(id) { const { error } = await sb.from('quiz_questions').delete().eq('id', id); if (error) throw error; },

  // Server-side grading via RPC (M-04)
  async gradeQuiz(courseId, answers) {
    const { data, error } = await sb.rpc('grade_quiz', { p_course_id: courseId, p_answers: answers });
    if (error) throw error;
    return data;
  },

  // Legacy: kept for backwards compatibility
  async submitQuizResult(courseId, score, totalQuestions, answers, passed) {
    const { data, error } = await sb.from('quiz_results').insert({ user_id: Auth.currentUser.id, course_id: courseId, score, total_questions: totalQuestions, answers, passed }).select().maybeSingle();
    if (error) throw error;
    if (passed) await sb.from('enrollments').update({ completed_at: new Date().toISOString() }).eq('user_id', Auth.currentUser.id).eq('course_id', courseId);
    return data;
  },

  async getQuizHistory(courseId) {
    const { data } = await sb.from('quiz_results').select('id, score, total_questions, passed, taken_at').eq('user_id', Auth.currentUser.id).eq('course_id', courseId).order('taken_at', { ascending: false });
    return data || [];
  },

  async getLastQuizResult(courseId) {
    const { data } = await sb.from('quiz_results').select('score, passed, taken_at').eq('user_id', Auth.currentUser.id).eq('course_id', courseId).order('taken_at', { ascending: false }).limit(1);
    return data?.[0] || null;
  },

  async getQuizResultsForCourses(courseIds) {
    if (!courseIds.length) return {};
    const { data } = await sb.from('quiz_results').select('course_id, score, passed, taken_at').eq('user_id', Auth.currentUser.id).in('course_id', courseIds).order('taken_at', { ascending: false });
    const map = {}; (data||[]).forEach(r => { if (!map[r.course_id]) map[r.course_id] = r; }); return map;
  },

  // ── РЕЙТИНГИ ──
  async submitReview(courseId, rating) {
    await sb.from('course_reviews').upsert({ user_id: Auth.currentUser.id, course_id: courseId, rating }, { onConflict: 'user_id,course_id' });
    const { data } = await sb.from('course_reviews').select('rating').eq('course_id', courseId);
    if (data?.length) {
      const avg = Math.round((data.reduce((s, r) => s + r.rating, 0) / data.length) * 10) / 10;
      await sb.from('courses').update({ rating: avg }).eq('id', courseId);
    }
  },

  async getMyReview(courseId) {
    const { data } = await sb.from('course_reviews').select('rating').eq('user_id', Auth.currentUser.id).eq('course_id', courseId).maybeSingle();
    return data?.rating || 0;
  },

  // ── ПОДРАЗДЕЛЕНИЯ ──
  async getDivisions() { const { data, error } = await sb.from('divisions').select('*').order('name'); if (error) throw error; return data || []; },
  async createDivision(name, desc='', color='#6366F1') { const { data, error } = await sb.from('divisions').insert({ name, description: desc, color }).select().maybeSingle(); if (error) throw error; return data; },
  async updateDivision(id, d) { const { error } = await sb.from('divisions').update(d).eq('id', id); if (error) throw error; },
  async deleteDivision(id) {
    // Server trigger check_division_usage() prevents deletion if in use
    const { error } = await sb.from('divisions').delete().eq('id', id);
    if (error) {
      // Server returns "Нельзя удалить: подразделение используется (N сотрудников)"
      throw new Error(error.message || 'Ошибка удаления');
    }
  },

  // ── СТАТИСТИКА ──
  async getMyPersonalStats() {
    if (!Auth.currentUser) return { enrolled: 0, completed: 0, avgScore: 0, enrollments: [] };
    const [{ data: enrollments }, { data: quizResults }, { data: progressData }] = await Promise.all([
      sb.from('enrollments').select('course_id, completed_at, enrolled_at, deadline').eq('user_id', Auth.currentUser.id),
      sb.from('quiz_results').select('course_id, score, passed, taken_at').eq('user_id', Auth.currentUser.id).order('taken_at', { ascending: false }),
      sb.from('user_course_progress').select('*').eq('user_id', Auth.currentUser.id)
    ]);
    const qm = {}; (quizResults||[]).forEach(r => { if (!qm[r.course_id]) qm[r.course_id] = r; });
    const pm = {}; (progressData||[]).forEach(p => { pm[p.course_id] = p; });
    const enriched = (enrollments||[]).map(e => ({ ...e, progressPct: pm[e.course_id]?.progress_pct || 0, score: qm[e.course_id]?.score || 0, passed: qm[e.course_id]?.passed || false }));
    const scores = (quizResults||[]).map(r => r.score);
    return { enrolled: enriched.length, completed: enriched.filter(e => e.completed_at).length, avgScore: scores.length ? Math.round(scores.reduce((s,v)=>s+v,0)/scores.length) : 0, enrollments: enriched };
  },

  async getDashboardStats() {
    const [{ count: coursesCount }, { count: activeUsers }, { data: enrollData }] = await Promise.all([
      sb.from('courses').select('*', { count: 'exact', head: true }),
      sb.from('profiles').select('*', { count: 'exact', head: true }).eq('status', 'active'),
      sb.from('enrollments').select('completed_at')
    ]);
    const ec = enrollData?.length || 0;
    const cc = enrollData?.filter(e => e.completed_at).length || 0;
    return { courses: coursesCount || 0, activeUsers: activeUsers || 0, avgCompletion: ec > 0 ? Math.round((cc/ec)*100) : 0 };
  },

  async getDeptStats() {
    const [{ data: profiles }, { data: enrollments }] = await Promise.all([
      sb.from('profiles').select('id, dept').eq('status', 'active'),
      sb.from('enrollments').select('user_id, completed_at')
    ]);
    if (!profiles?.length) return [];
    const udm = {}, dm = {};
    profiles.forEach(p => { udm[p.id] = p.dept; if (!dm[p.dept]) dm[p.dept] = { dept: p.dept, count: 0, total: 0, completed: 0 }; dm[p.dept].count++; });
    (enrollments||[]).forEach(e => { const d = udm[e.user_id]; if (d && dm[d]) { dm[d].total++; if (e.completed_at) dm[d].completed++; } });
    return Object.values(dm).map(d => ({ dept: d.dept, count: d.count, pct: d.total > 0 ? Math.round((d.completed/d.total)*100) : 0 })).sort((a,b) => b.pct - a.pct);
  },

  async getMonthlyStats() {
    const { data } = await sb.from('enrollments').select('completed_at').not('completed_at', 'is', null);
    if (!data?.length) return [];
    const mn = ['Янв','Фев','Мар','Апр','Май','Июн','Июл','Авг','Сен','Окт','Ноя','Дек'];
    const now = new Date(), months = [];
    for (let i = 6; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth()-i, 1); months.push({ key: `${d.getFullYear()}-${d.getMonth()}`, month: mn[d.getMonth()], count: 0 }); }
    const mm = {}; months.forEach(m => { mm[m.key] = m; });
    data.forEach(e => { const d = new Date(e.completed_at), k = `${d.getFullYear()}-${d.getMonth()}`; if (mm[k]) mm[k].count++; });
    return months;
  }
};
