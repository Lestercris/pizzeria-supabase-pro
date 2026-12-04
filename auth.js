// ==========================================
// SESIÓN Y CONTROL DE ACCESO
// ==========================================

const AuthGuard = {
  CLAVE: 'pizzeria_session',
  _refreshEnCurso: null,

  // Guarda la sesión. "caducable" mantiene el comportamiento del panel
  // (50 minutos); la pantalla de cocina se guarda sin caducidad local y
  // renueva su token con refresh_token.
  saveSession: (email, rol, accessToken = null, caducable = true, refreshToken = null, expiresAt = null) => {
    const sessionData = {
      email: email,
      rol: rol,
      token: accessToken,
      timestamp: new Date().getTime(),
      caducable: caducable
    };
    if (refreshToken) sessionData.refresh_token = refreshToken;
    if (expiresAt) sessionData.expires_at = expiresAt;
    localStorage.setItem(AuthGuard.CLAVE, JSON.stringify(sessionData));
  },

  getSession: () => {
    const sessionStr = localStorage.getItem(AuthGuard.CLAVE);
    if (!sessionStr) return null;

    try {
      const session = JSON.parse(sessionStr);

      // Solo comprobamos el tiempo si la sesión es "caducable"
      if (session.caducable) {
        const ahora = new Date().getTime();
        const tiempoTranscurrido = ahora - (session.timestamp || 0);
        const limite = 50 * 60 * 1000; // 50 minutos

        if (tiempoTranscurrido > limite) {
          AuthGuard.clearSession();
          return null;
        }
      }

      return session;
    } catch (e) {
      AuthGuard.clearSession();
      return null;
    }
  },

  clearSession: () => {
    localStorage.removeItem(AuthGuard.CLAVE);
  },

  logout: () => {
    AuthGuard.clearSession();
    localStorage.removeItem('cocina_nombre');
    window.location.reload();
  },

  protectPage: (requiredRoles = []) => {
    const session = AuthGuard.getSession();
    if (!session || !session.token) return false;
    if (requiredRoles.length > 0 && !requiredRoles.includes(session.rol)) return false;
    return true;
  },

  // Fecha de caducidad (ms) del JWT, o null si no se puede leer.
  expiracionToken: (token) => {
    try {
      const parte = String(token || '').split('.')[1];
      if (!parte) return null;
      const base64 = parte.replace(/-/g, '+').replace(/_/g, '/');
      const relleno = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
      const payload = JSON.parse(atob(relleno));
      return payload.exp ? payload.exp * 1000 : null;
    } catch (e) {
      return null;
    }
  },

  expiraPronto: (session, margen = 120000) => {
    if (!session || !session.token) return false;
    const exp = session.expires_at || AuthGuard.expiracionToken(session.token);
    if (!exp) return false;
    return (exp - Date.now()) <= margen;
  },

  refreshSession: async () => {
    if (AuthGuard._refreshEnCurso) return AuthGuard._refreshEnCurso;
    AuthGuard._refreshEnCurso = AuthGuard._refrescarSesion().finally(() => {
      AuthGuard._refreshEnCurso = null;
    });
    return AuthGuard._refreshEnCurso;
  },

  _refrescarSesion: async () => {
    const session = AuthGuard.getSession();
    if (!session || !session.refresh_token) return false;
    if (typeof SUPABASE_URL === 'undefined' || typeof SUPABASE_ANON_KEY === 'undefined') return false;

    try {
      const res = await fetch(SUPABASE_URL + '/auth/v1/token?grant_type=refresh_token', {
        method: 'POST',
        headers: { 'apikey': SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: session.refresh_token })
      });
      if (!res.ok) return false;

      const data = await res.json();
      if (!data.access_token) return false;

      const actual = AuthGuard.getSession() || session;
      actual.token = data.access_token;
      if (data.refresh_token) actual.refresh_token = data.refresh_token;
      if (data.expires_at) {
        actual.expires_at = data.expires_at * 1000;
      } else if (data.expires_in) {
        actual.expires_at = Date.now() + (data.expires_in * 1000);
      }
      localStorage.setItem(AuthGuard.CLAVE, JSON.stringify(actual));
      return true;
    } catch (e) {
      return false;
    }
  },

  // fetch autenticado: renueva el token antes de que caduque y reintenta
  // una vez si Supabase responde 401.
  fetchWithAuth: async (url, options = {}) => {
    let session = AuthGuard.getSession();
    if (!session || !session.token) throw new Error('SESION_CADUCADA');

    if (AuthGuard.expiraPronto(session)) {
      await AuthGuard.refreshSession();
      session = AuthGuard.getSession();
    }
    if (!session || !session.token) throw new Error('SESION_CADUCADA');

    const peticion = (token) => {
      const headers = {
        'apikey': SUPABASE_ANON_KEY,
        'Authorization': 'Bearer ' + token,
        ...(options.headers || {})
      };
      return fetch(url, { ...options, headers });
    };

    let res = await peticion(session.token);

    if (res.status === 401 && session.refresh_token) {
      const renovado = await AuthGuard.refreshSession();
      if (renovado) {
        const nueva = AuthGuard.getSession();
        if (nueva && nueva.token) res = await peticion(nueva.token);
      }
    }

    return res;
  }
};
