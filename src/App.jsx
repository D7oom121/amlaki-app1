import { useEffect, useState } from 'react';
import { supabase } from './services/supabaseClient';
import Dashboard from './pages/Dashboard';
import Properties from './pages/Properties';
import Units from './pages/Units';
import Tenants from './pages/Tenants';
import Contracts from './pages/Contracts';
import Payments from './pages/Payments';
import Expenses from './pages/Expenses';
import Reports from './pages/Reports';

export default function App() {
  const [activePage, setActivePage] = useState('dashboard');
  const [session, setSession] = useState(null);
  const [role, setRole] = useState('staff');
  const [loadingAuth, setLoadingAuth] = useState(true);

  // بيانات شاشة تسجيل الدخول
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);

  const navItems = [
    { id: 'dashboard', label: 'الرئيسية' },
    { id: 'properties', label: 'العقارات' },
    { id: 'units', label: 'الشقق والمحلات' },
    { id: 'tenants', label: 'المستأجرون' },
    { id: 'contracts', label: 'العقود' },
    { id: 'payments', label: 'الدفعات' },
    { id: 'expenses', label: 'المصروفات' },
    { id: 'reports', label: 'التقارير' },
  ];

  async function fetchUserRole(userId) {
    const { data } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', userId)
      .single();
    setRole(data?.role || 'staff');
    setLoadingAuth(false);
  }

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      if (session?.user) {
        fetchUserRole(session.user.id);
      } else {
        setLoadingAuth(false);
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      if (session?.user) {
        fetchUserRole(session.user.id);
      } else {
        setRole('staff');
        setLoadingAuth(false);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoginError('');
    setLoginLoading(true);

    const emailToLogin = username.includes('@')
      ? username.trim().toLowerCase()
      : `${username.trim().toLowerCase()}@app.local`;

    const { error } = await supabase.auth.signInWithPassword({
      email: emailToLogin,
      password,
    });

    if (error) {
      setLoginError('اسم المستخدم أو كلمة المرور غير صحيحة');
    }
    setLoginLoading(false);
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
  };

  const isAdmin = role === 'admin';

  if (loadingAuth) {
    return (
      <div style={{ fontFamily: 'sans-serif', display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100vh', backgroundColor: '#f4f6f5' }}>
        جاري التحقق من الجلسة...
      </div>
    );
  }

  if (!session) {
    return (
      <div dir="rtl" style={{ fontFamily: 'sans-serif', display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100vh', backgroundColor: '#f4f6f5', padding: '20px' }}>
        <form onSubmit={handleLogin} style={{ background: 'white', padding: '28px', borderRadius: '12px', boxShadow: '0 4px 14px rgba(0,0,0,0.08)', width: '100%', maxWidth: '360px' }}>
          <h2 style={{ marginTop: 0, marginBottom: '20px', color: '#1f4e3d', textAlign: 'center' }}>تسجيل الدخول</h2>

          <div style={{ marginBottom: '14px' }}>
            <label style={{ display: 'block', marginBottom: '6px', fontWeight: 'bold' }}>اسم المستخدم</label>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="مثال: admin أو staff1"
              style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #ccc', boxSizing: 'border-box' }}
            />
          </div>

          <div style={{ marginBottom: '16px' }}>
            <label style={{ display: 'block', marginBottom: '6px', fontWeight: 'bold' }}>كلمة المرور</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #ccc', boxSizing: 'border-box' }}
            />
          </div>

          {loginError && (
            <p style={{ color: '#dc2626', marginTop: 0, marginBottom: '14px', fontSize: '14px' }}>
              {loginError}
            </p>
          )}

          <button
            type="submit"
            disabled={loginLoading}
            style={{ width: '100%', backgroundColor: '#1f4e3d', color: 'white', border: 'none', borderRadius: '8px', padding: '12px', fontWeight: 'bold', cursor: 'pointer' }}
          >
            {loginLoading ? 'جاري الدخول...' : 'دخول'}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div dir="rtl" style={{ fontFamily: 'sans-serif', backgroundColor: '#f4f6f5', minHeight: '100vh', padding: '20px' }}>
      <header style={{
        backgroundColor: '#1f4e3d',
        color: 'white',
        padding: '16px 24px',
        borderRadius: '12px',
        marginBottom: '20px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '12px'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <h1 style={{ margin: 0, fontSize: '20px' }}>إدارة الشقق والمحلات</h1>
          <span style={{ backgroundColor: 'rgba(255,255,255,0.18)', padding: '4px 10px', borderRadius: '20px', fontSize: '12px' }}>
            {isAdmin ? 'مدير' : 'موظف'}
          </span>
        </div>

        <nav style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          {navItems.map(item => (
            <button
              key={item.id}
              onClick={() => setActivePage(item.id)}
              style={{
                backgroundColor: activePage === item.id ? '#ffffff' : 'rgba(255,255,255,0.15)',
                color: activePage === item.id ? '#1f4e3d' : '#ffffff',
                border: 'none',
                padding: '8px 14px',
                borderRadius: '8px',
                cursor: 'pointer',
                fontWeight: 'bold'
              }}
            >
              {item.label}
            </button>
          ))}
          <button
            onClick={handleLogout}
            style={{
              backgroundColor: '#dc2626',
              color: '#ffffff',
              border: 'none',
              padding: '8px 14px',
              borderRadius: '8px',
              cursor: 'pointer',
              fontWeight: 'bold'
            }}
          >
            خروج
          </button>
        </nav>
      </header>

      {activePage === 'dashboard' && <Dashboard isAdmin={isAdmin} />}
      {activePage === 'properties' && <Properties isAdmin={isAdmin} />}
      {activePage === 'units' && <Units isAdmin={isAdmin} />}
      {activePage === 'tenants' && <Tenants isAdmin={isAdmin} />}
      {activePage === 'contracts' && <Contracts isAdmin={isAdmin} />}
      {activePage === 'payments' && <Payments isAdmin={isAdmin} />}
      {activePage === 'expenses' && <Expenses isAdmin={isAdmin} />}
      {activePage === 'reports' && <Reports isAdmin={isAdmin} />}
    </div>
  );
}