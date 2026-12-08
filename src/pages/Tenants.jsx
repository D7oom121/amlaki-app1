import { useEffect, useState } from 'react';
import { supabase } from '../services/supabaseClient';
import { Users, PlusCircle, Trash2 } from 'lucide-react';

function calculateEndDate(startDateStr, months) {
  if (!startDateStr || !months) return '';
  const parts = startDateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return '';

  const [year, month, day] = parts;
  const totalMonths = (month - 1) + Number(months);
  const targetYear = year + Math.floor(totalMonths / 12);
  const targetMonthIndex = ((totalMonths % 12) + 12) % 12;

  const lastDayOfTargetMonth = new Date(targetYear, targetMonthIndex + 1, 0).getDate();
  const clampedDay = Math.min(day, lastDayOfTargetMonth);

  const mm = String(targetMonthIndex + 1).padStart(2, '0');
  const dd = String(clampedDay).padStart(2, '0');
  return `${targetYear}-${mm}-${dd}`;
}

export default function Tenants({ isAdmin }) {
  const [tenants, setTenants] = useState([]);
  const [units, setUnits] = useState([]);
  const [contracts, setContracts] = useState([]);

  const [selectedUnitId, setSelectedUnitId] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [idNumber, setIdNumber] = useState('');
  const [rentAmount, setRentAmount] = useState('');
  const [durationMonths, setDurationMonths] = useState('12');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function fetchData() {
    const [{ data: tData }, { data: uData }, { data: cData }] = await Promise.all([
      supabase.from('tenants').select('*').order('id', { ascending: true }),
      supabase.from('units').select('*, properties(name)').order('unit_number', { ascending: true }),
      supabase.from('contracts').select('*, units(unit_number, unit_type, properties(name))')
    ]);

    setTenants(tData || []);
    setUnits(uData || []);
    setContracts(cData || []);
  }

  useEffect(() => {
    fetchData();
  }, []);

  const todayStr = new Date().toISOString().slice(0, 10);

  const availableUnits = units.filter((u) => {
    if (u.status !== 'متاحة') return false;
    const hasActiveContract = contracts.some(
      (c) =>
        String(c.unit_id) === String(u.id) &&
        c.status !== 'ملغي' &&
        String(c.end_date || '') >= todayStr
    );
    return !hasActiveContract;
  });

  function getTenantContract(tenantId) {
    const matches = contracts.filter((c) => String(c.tenant_id) === String(tenantId));
    if (!matches.length) return null;
    return [...matches].sort((a, b) => new Date(b.end_date || 0) - new Date(a.end_date || 0))[0];
  }

  function handleDurationChange(e) {
    const months = e.target.value;
    setDurationMonths(months);
    if (startDate && months) {
      setEndDate(calculateEndDate(startDate, months));
    }
  }

  function handleStartDateChange(e) {
    const newStart = e.target.value;
    setStartDate(newStart);
    if (newStart && durationMonths) {
      setEndDate(calculateEndDate(newStart, durationMonths));
    } else {
      setEndDate('');
    }
  }

  async function handleAdd(e) {
    e.preventDefault();
    if (isSubmitting) return;

    if (!selectedUnitId) {
      return alert('لا يمكن إضافة مستأجر بدون اختيار وحدة متاحة ومضافة مسبقاً.');
    }

    const chosenUnit = units.find((u) => String(u.id) === String(selectedUnitId));
    if (!chosenUnit || !availableUnits.some((u) => String(u.id) === String(chosenUnit.id))) {
      return alert('الوحدة المختارة غير متاحة أو مرتبطة بعقد ساري حالياً.');
    }

    setIsSubmitting(true);
    try {
      const { error: uErr } = await supabase
        .from('units')
        .update({ status: 'مؤجرة' })
        .eq('id', chosenUnit.id);
      if (uErr) throw uErr;

      const { data: createdTenant, error: tErr } = await supabase
        .from('tenants')
        .insert([{
          full_name: fullName.trim(),
          phone: phone.trim() || null,
          id_number: idNumber.trim() || null
        }])
        .select()
        .single();
      if (tErr) throw tErr;

      const computedEndDate = endDate || (startDate ? calculateEndDate(startDate, durationMonths) : '');
      if (rentAmount && startDate && computedEndDate) {
        const { error: cErr } = await supabase
          .from('contracts')
          .insert([{
            unit_id: chosenUnit.id,
            tenant_id: createdTenant.id,
            rent_amount: Number(rentAmount),
            start_date: startDate,
            end_date: computedEndDate,
            status: 'ساري'
          }]);
        if (cErr) throw cErr;
      }

      setSelectedUnitId('');
      setFullName('');
      setPhone('');
      setIdNumber('');
      setRentAmount('');
      setDurationMonths('12');
      setStartDate('');
      setEndDate('');
      await fetchData();
      alert(`تم تسجيل المستأجر وربطه بـ (${chosenUnit.unit_type} رقم ${chosenUnit.unit_number}) بنجاح.`);
    } catch (err) {
      alert('حدث خطأ: ' + err.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleDelete(id) {
    if (!isAdmin) return alert('صلاحية الحذف متاحة للمدير فقط.');
    if (!confirm('متأكد من حذف المستأجر؟')) return;
    const { error } = await supabase.from('tenants').delete().eq('id', id);
    if (error) return alert('تعذر الحذف: ' + error.message);
    fetchData();
  }

  return (
    <div>
      <div style={cardStyle}>
        <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '8px', color: '#1f2937' }}>
          <PlusCircle size={20} color="#1f4e3d" /> إضافة مستأجر جديد (مرتبط بوحدة متاحة)
        </h3>

        {availableUnits.length === 0 ? (
          <div style={{ background: '#fef3c7', color: '#92400e', padding: '12px 14px', borderRadius: '8px', fontWeight: 'bold', fontSize: '14px' }}>
            لا توجد وحدات متاحة حالياً؛ أضف شقة أو محل جديد من تبويب «الشقق والمحلات» أولاً لتتمكن من تسجيل مستأجر.
          </div>
        ) : (
          <form onSubmit={handleAdd} style={formGridStyle}>
            <select
              required
              value={selectedUnitId}
              onChange={(e) => setSelectedUnitId(e.target.value)}
              style={inputStyle}
            >
              <option value="">-- اختر وحدة متاحة --</option>
              {availableUnits.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.unit_type} رقم {u.unit_number} — {u.properties?.name || 'بدون عقار'}
                </option>
              ))}
            </select>

            <input
              required
              placeholder="الاسم الكامل"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              style={inputStyle}
            />
            <input
              required
              placeholder="رقم الجوال"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              style={inputStyle}
            />
            <input
              placeholder="رقم الهوية / الإقامة"
              value={idNumber}
              onChange={(e) => setIdNumber(e.target.value)}
              style={inputStyle}
            />
            <input
              type="number"
              placeholder="قيمة الإيجار (اختياري)"
              value={rentAmount}
              onChange={(e) => setRentAmount(e.target.value)}
              style={inputStyle}
            />
            <div>
              <label style={labelStyle}>مدة الإيجار:</label>
              <select value={durationMonths} onChange={handleDurationChange} style={inputStyle}>
                <option value="1">شهر واحد</option>
                <option value="3">3 أشهر</option>
                <option value="6">6 أشهر</option>
                <option value="12">سنة (12 شهر)</option>
                <option value="24">سنتان (24 شهر)</option>
              </select>
            </div>
            <div>
              <label style={labelStyle}>بداية العقد:</label>
              <input
                type="date"
                value={startDate}
                onChange={handleStartDateChange}
                style={inputStyle}
              />
            </div>
            <div>
              <label style={labelStyle}>نهاية العقد (تلقائي):</label>
              <input
                type="date"
                value={endDate}
                readOnly
                style={{ ...inputStyle, backgroundColor: '#f3f4f6', fontWeight: 'bold', color: '#1f4e3d' }}
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              style={{
                ...btnStyle,
                opacity: isSubmitting ? 0.6 : 1,
                cursor: isSubmitting ? 'not-allowed' : 'pointer'
              }}
            >
              {isSubmitting ? 'جاري الحفظ...' : 'حفظ المستأجر'}
            </button>
          </form>
        )}
      </div>

      <div style={{ ...cardStyle, marginTop: '20px', overflowX: 'auto' }}>
        <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '8px', color: '#1f2937' }}>
          <Users size={20} color="#1f4e3d" /> سجل المستأجرين ({tenants.length})
        </h3>
        <table style={tableStyle}>
          <thead>
            <tr style={theadRowStyle}>
              <th style={cellStyle}>الاسم</th>
              <th style={cellStyle}>الجوال</th>
              <th style={cellStyle}>رقم الهوية / الإقامة</th>
              <th style={cellStyle}>الوحدة / العقار</th>
              <th style={cellStyle}>حالة العقد</th>
              <th style={cellStyle}>إجراء</th>
            </tr>
          </thead>
          <tbody>
            {tenants.map((t) => {
              const linkedContract = getTenantContract(t.id);
              const isActive =
                linkedContract &&
                linkedContract.status !== 'ملغي' &&
                String(linkedContract.end_date || '') >= todayStr;

              return (
                <tr key={t.id} style={tbodyRowStyle}>
                  <td style={{ ...cellStyle, fontWeight: 'bold' }}>{t.full_name}</td>
                  <td style={cellStyle}>{t.phone || '-'}</td>
                  <td style={cellStyle}>{t.id_number || '-'}</td>
                  <td style={cellStyle}>
                    {linkedContract?.units
                      ? `${linkedContract.units.unit_type} رقم ${linkedContract.units.unit_number} (${linkedContract.units.properties?.name || '-'})`
                      : 'غير مرتبط بعقد'}
                  </td>
                  <td style={cellStyle}>
                    <span
                      style={{
                        backgroundColor: isActive ? '#dcfce7' : '#fee2e2',
                        color: isActive ? '#166534' : '#991b1b',
                        padding: '4px 10px',
                        borderRadius: '20px',
                        fontSize: '12px',
                        fontWeight: 'bold'
                      }}
                    >
                      {isActive ? 'عقد ساري' : linkedContract ? 'منتهي' : 'غير مرتبط'}
                    </span>
                  </td>
                  <td style={cellStyle}>
                    {isAdmin && (
                      <button type="button" onClick={() => handleDelete(t.id)} style={delBtnStyle}>
                        <Trash2 size={16} />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const cardStyle = { background: 'white', padding: '20px', borderRadius: '12px', boxShadow: '0 2px 6px rgba(0,0,0,0.05)', color: '#1f2937' };
const formGridStyle = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px', alignItems: 'end' };
const inputStyle = { padding: '10px', borderRadius: '8px', border: '1px solid #ddd', width: '100%', boxSizing: 'border-box', backgroundColor: '#ffffff', color: '#111827' };
const labelStyle = { display: 'block', fontSize: '12px', fontWeight: 'bold', color: '#374151', marginBottom: '4px' };
const btnStyle = { backgroundColor: '#1f4e3d', color: 'white', border: 'none', borderRadius: '8px', padding: '12px', cursor: 'pointer', fontWeight: 'bold' };
const delBtnStyle = { backgroundColor: '#fee2e2', color: '#dc2626', border: 'none', borderRadius: '6px', padding: '6px 10px', cursor: 'pointer' };
const tableStyle = { width: '100%', borderCollapse: 'collapse', textAlign: 'right', color: '#1f2937' };
const theadRowStyle = { borderBottom: '2px solid #eee', color: '#555' };
const tbodyRowStyle = { borderBottom: '1px solid #f0f0f0' };
const cellStyle = { padding: '12px' };