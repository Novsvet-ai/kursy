// ═══════════════════════════════════════
// НОВЫЙСВЕТ LMS — Auth UI Module
// ═══════════════════════════════════════

const AuthUI = {
  init() {
    Auth.onAuthChange(async (event, session) => {
      // Skip auth events during admin user creation (session swap)
      if (DB._isCreatingUser) return;
      if (event === 'SIGNED_IN' && session) {
        Auth.currentUser = session.user;
        await Auth.loadProfile();
        if (Auth.currentProfile?.status === 'blocked') {
          await Auth.signOut(); this.showLogin();
          const err = document.getElementById('loginError');
          if (err) { err.textContent = 'Ваш аккаунт заблокирован'; err.classList.add('visible'); }
          return;
        }
        this.showApp();
      } else if (event === 'SIGNED_OUT') {
        this.showLogin();
      }
    });
  },

  async checkSession() {
    const session = await Auth.getSession();
    if (session) {
      Auth.currentUser = session.user;
      await Auth.loadProfile();
      if (Auth.currentProfile?.status === 'blocked') { await Auth.signOut(); this.showLogin(); return; }
      this.showApp();
    } else {
      this.showLogin();
    }
  },

  showLogin() {
    document.getElementById('loginPage').style.display = 'flex';
    document.getElementById('appPage').style.display = 'none';
  },

  showApp() {
    document.getElementById('loginPage').style.display = 'none';
    document.getElementById('appPage').style.display = 'flex';
    this.updateUserUI();
    this.setupRoleBasedNav();
    navigateTo('dashboard');
  },

  updateUserUI() {
    const p = Auth.currentProfile; if (!p) return;
    const n = document.getElementById('footerName');
    const e = document.getElementById('footerEmail');
    const a = document.getElementById('footerAvatar');
    if (n) n.textContent = p.name;
    if (e) e.textContent = p.login || p.position || p.email;
    if (a) a.textContent = p.avatar || p.name.substring(0,2).toUpperCase();
  },

  setupRoleBasedNav() {
    const as = document.getElementById('adminNavSection');
    if (as) as.style.display = Auth.isAdmin() || Auth.isManager() ? 'block' : 'none';
    const un = document.querySelector('[data-page="admin-users"]');
    if (un) un.style.display = Auth.isAdmin() ? 'flex' : 'none';
  },

  async handleLogin(e) {
    if (e) e.preventDefault();
    const login = document.getElementById('loginInput')?.value.trim();
    const password = document.getElementById('loginPassword')?.value;
    const errEl = document.getElementById('loginError');
    const btn = document.getElementById('loginBtn');
    if (!login || !password) { errEl.textContent = 'Введите логин и пароль'; errEl.classList.add('visible'); return; }
    btn.disabled = true; btn.textContent = 'Вход...'; errEl.classList.remove('visible');
    try {
      await Auth.signIn(login, password);
    } catch (err) {
      errEl.textContent = err.message === 'Invalid login credentials' ? 'Неверный логин или пароль' : err.message;
      errEl.classList.add('visible');
    } finally { btn.disabled = false; btn.textContent = 'Войти'; }
  },

  async handleLogout() { await Auth.signOut(); this.showLogin(); }
};
