const handleLogin = async (e) => {
  e.preventDefault();
  setError('');
  setLoading(true);

  // تحويل اسم المستخدم إلى صيغة الإيميل الداخلية
  const emailToLogin = username.includes('@')
    ? username.trim().toLowerCase()
    : `${username.trim().toLowerCase()}@app.local`;

  const { error } = await supabase.auth.signInWithPassword({
    email: emailToLogin,
    password,
  });

  if (error) {
    setError('اسم المستخدم أو كلمة المرور غير صحيحة');
  }
  setLoading(false);
};