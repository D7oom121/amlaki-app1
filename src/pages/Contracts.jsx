import { useEffect, useState } from 'react';
import { supabase } from '../services/supabaseClient';
import { FileText, PlusCircle, Trash2 } from 'lucide-react';

function getTodayDateStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeDateStr(val) {
  if (!val) return '';
  return String(val).slice(0, 10);
}

function getMonthsFromCycle(cycle) {
  switch (cycle) {
    case 'شهر':
    case 'شهري':
      return 1;
    case 'ثلاث شهور':
    case '3 شهور':
    case 'ربع سنوي':
      return 3;
    case 'ست شهور':
    case '6 شهور':
    case 'نصف سنوي':
      return 6;
    case 'سنة':
    case 'سنوي':
    default:
      return 12;
  }
}

function calculateEndDateFromCycle(startDateStr, cycle) {
  const cleanStart = normalizeDateStr(startDateStr);
  if (!cleanStart) return '';
  const parts = cleanStart.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return '';

  const [year, month, day] = parts;
  const monthsToAdd = getMonthsFromCycle(cycle);
  const totalMonths = (month - 1) + monthsToAdd;
  const targetYear = year + Math.floor(totalMonths / 12);
  const targetMonthIndex = ((totalMonths % 12) + 12) % 12;

  const lastDayOfTargetMonth = new Date(Date.UTC(targetYear, targetMonthIndex + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, lastDayOfTargetMonth);

  const mm = String(targetMonthIndex + 1).padStart(2, '0');
  const dd = String(clampedDay).padStart(2, '0');
  return `${targetYear}-${mm}-${dd}`;
}

export default function Contracts({ isAdmin }) {
  const [contracts, setContracts] = useState([]);
  const [units, setUnits] = useState([]);
  const [tenants, setTenants] = useState([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [unitId, setUnitId] = useState('');
  const [tenantId, setTenantId] = useState('');
  const [rentAmount, setRentAmount] = useState('');
  const [paymentCycle, setPaymentCycle] = useState('سنة');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  async function fetchData() {
    const [{ data: cData }, { data: uData }, { data: tData }] = await Promise.all([
      supabase
        .from('contracts')
        .select('*, units(unit_number, unit_type, properties(name)), tenants(full_name)')
        .order('id', { ascending: false }),
      supabase
        .from('units')
        .select('id, unit_number, unit_type, status, properties(name)')
        .order('unit_number', { ascending: true }),
      supabase
        .from('tenants')
        .select('id, full_name')
        .order('id', { ascending: false })
    ]);

    setContracts(cData || []);
    setUnits(uData || []);
    setTenants(tData || []);
  }

  useEffect(() => {
    fetchData();
  }, []);

  const todayStr = getTodayDateStr();

  // فقط الشقق المتاحة فعلياً وليس عليها عقد ساري حالياً
  const eligibleApartments = units.filter((u) => {
    if (u.unit_type !== 'شقة') return false;
    if (u.status !== 'متاحة') return false;

    const hasActiveContract = contracts.some(
      (c) =>
        String(c.unit_id) === String(u.id) &&
        c.status !== 'ملغي' &&
        normalizeDateStr(c.end_date) >= todayStr
    );
    return !hasActiveContract;
  });

  function handleStartDateChange(e) {
    const newStart = e.target.value;
    setStartDate(newStart);
    if (newStart) {
      setEndDate(calculateEndDateFromCycle(newStart, paymentCycle));
    }
  }

  function handleCycleChange(e) {
    const newCycle = e.target.value;
    setPaymentCycle(newCycle);
    if (startDate) {
      setEndDate(calculateEndDateFromCycle(startDate, newCycle));
    }
  }

  async function handleAdd(e) {
    e.preventDefault();
    if (isSubmitting) return;

    const chosenUnit = units.find((u) => String(u.id) === String(unitId));
    if (!chosenUnit) {
      return alert('الرجاء اختيار شقة صالحة من القائمة.');
    }

    if (chosenUnit.unit_type !== 'شقة') {
      return alert('لا يمكن تسجيل عقد! يُسمح بتسجيل العقود على الوحدات من نوع (شقة) فقط.');
    }

    const isStillEligible = eligibleApartments.some((u) => String(u.id) === String(chosenUnit.id));
    if (!isStillEligible) {
      return alert('هذه الشقة غير متاحة أو مرتبطة بعقد ساري حالياً.');
    }

    if (!tenantId) {
      return alert('الرجاء اختيار المستأجر.');
    }

    const cleanStart = normalizeDateStr(startDate);
    const cleanEnd = normalizeDateStr(endDate);

    if (!cleanStart || !cleanEnd) {
      return alert('الرجاء تحديد تاريخ بداية العقد وتاريخ النهاية.');
    }

    if (cleanEnd < cleanStart) {
      return alert('تاريخ نهاية العقد يجب أن يكون بعد أو مساوياً لتاريخ البداية.');
    }

    setIsSubmitting(true);
    try {
      const { error } = await supabase.from('contracts').insert([{
        unit_id: chosenUnit.id,
        tenant_id: tenantId,
        rent_amount: Number(rentAmount),
        payment_cycle: paymentCycle,
        start_date: cleanStart,
        end_date: cleanEnd,
        status: 'ساري'
      }]);
      if (error) throw error;

      const { error: uErr } = await supabase
        .from('units')
        .update({ status: 'مؤجرة' })
        .eq('id', chosenUnit.id);
      if (uErr) throw uErr;

      setUnitId('');
      setTenantId('');
      setRentAmount('');
      setPaymentCycle('سنة');
      setStartDate('');
      setEndDate('');
      await fetchData();
      alert(`تم إنشاء العقد للشقة رقم (${chosenUnit.unit_number}) بنجاح.`);
    } catch (err) {
      alert('حدث خطأ أثناء حفظ العقد: ' + err.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleDelete(contract) {
    if (!confirm('متأكد من حذف العقد؟')) return;

    const targetUnitId = contract?.unit_id;
    const { error } = await supabase.from('contracts').delete().eq('id', contract.id);
    if (error) return alert('تعذر حذف العقد: ' + error.message);

    if (targetUnitId) {
      const remainingActive = contracts.some(
        (c) =>
          String(c.id) !== String(contract.id) &&
          String(c.unit_id) === String(targetUnitId) &&
          c.status !== 'ملغي' &&
          normalizeDateStr(c.end_date) >= todayStr
      );
      if (!remainingActive) {
        await supabase.from('units').update({ status: 'متاحة' }).eq('id', targetUnitId);
      }
    }

    fetchData();
  }

  return (
    <div>
      <div style={cardStyle}>
        <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '8px', color: '#1f2937' }}>
          <PlusCircle size={20} color="#1f4e3d" /> إنشاء عقد جديد (على شقة متاحة فقط)
        </h3>

        {eligibleApartments.length === 0 ? (
          <div style={{ background: '#fef3c7', color: '#92400e', padding: '12px 14px', borderRadius: '8px', fontWeight: 'bold', fontSize: '14px' }}>
            لا توجد شقق متاحة حالياً لتسجيل عقد جديد؛ أضف شقة جديدة من «الشقق والمحلات» أو انتظر انتهاء عقد قائم.
          </div>
        ) : (
          <form onSubmit={handleAdd} style={formGridStyle}>
            <div>
              <label style={labelStyle}>الشقة المتاحة:</label>
              <select required value={unitId} onChange={e => setUnitId(e.target.value)} style={inputStyle}>
                <option value="">-- اختر الشقة المتاحة --</option>
                {eligibleApartments.map(u => (
                  <option key={u.id} value={u.id}>
                    شقة رقم {u.unit_number} {u.properties?.name ? `(${u.properties.name})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={labelStyle}>المستأجر:</label>
              <select required value={tenantId} onChange={e => setTenantId(e.target.value)} style={inputStyle}>
                <option value="">-- اختر المستأجر --</option>
                {tenants.map(t => (
                  <option key={t.id} value={t.id}>{t.full_name}</option>
                ))}
              </select>
            </div>

            <div>
              <label style={labelStyle}>قيمة الإيجار:</label>
              <input
                required
                type="number"
                min="1"
                placeholder="قيمة الإيجار"
                value={rentAmount}
                onChange={e => setRentAmount(e.target.value)}
                style={inputStyle}
              />
            </div>

            <div>
              <label style={labelStyle}>دورة الدفع:</label>
              <select value={paymentCycle} onChange={handleCycleChange} style={inputStyle}>
                <option value="شهر">شهر</option>
                <option value="ثلاث شهور">ثلاث شهور</option>
                <option value="ست شهور">ست شهور</option>
                <option value="سنة">سنة</option>
              </select>
            </div>

            <div>
              <label style={labelStyle}>بداية العقد:</label>
              <input required type="date" value={startDate} onChange={handleStartDateChange} style={inputStyle} />
            </div>

            <div>
              <label style={labelStyle}>نهاية العقد:</label>
              <input required type="date" value={endDate} onChange={e => setEndDate(e.target.value)} style={inputStyle} />
            </div>

            <div>
              <label style={{ ...labelStyle, opacity: 0 }}>حفظ:</label>
              <button
                type="submit"
                disabled={isSubmitting}
                style={{
                  ...btnStyle,
                  width: '100%',
                  opacity: isSubmitting ? 0.6 : 1,
                  cursor: isSubmitting ? 'not-allowed' : 'pointer'
                }}
              >
                {isSubmitting ? 'جاري الحفظ...' : 'حفظ العقد'}
              </button>
            </div>
          </form>
        )}
      </div>

      <div style={{ ...cardStyle, marginTop: '20px', overflowX: 'auto' }}>
        <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '8px', color: '#1f2937' }}>
          <FileText size={20} color="#1f4e3d" /> جميع العقود ({contracts.length})
        </h3>
        <table style={tableStyle}>
          <thead>
            <tr style={theadRowStyle}>
              <th style={cellStyle}>الوحدة</th>
              <th style={cellStyle}>النوع</th>
              <th style={cellStyle}>المستأجر</th>
              <th style={cellStyle}>الإيجار</th>
              <th style={cellStyle}>الدورة</th>
              <th style={cellStyle}>من</th>
              <th style={cellStyle}>إلى</th>
              <th style={cellStyle}>إجراء</th>
            </tr>
          </thead>
          <tbody>
            {contracts.map(c => (
              <tr key={c.id} style={tbodyRowStyle}>
                <td style={{ ...cellStyle, fontWeight: 'bold' }}>{c.units?.unit_number || '-'}</td>
                <td style={cellStyle}>{c.units?.unit_type || '-'}</td>
                <td style={cellStyle}>{c.tenants?.full_name || '-'}</td>
                <td style={cellStyle}>{Number(c.rent_amount || 0).toLocaleString()} ر.س</td>
                <td style={cellStyle}>{c.payment_cycle}</td>
                <td style={{ ...cellStyle, whiteSpace: 'nowrap' }} dir="ltr">{normalizeDateStr(c.start_date)}</td>
                <td style={{ ...cellStyle, whiteSpace: 'nowrap' }} dir="ltr">{normalizeDateStr(c.end_date)}</td>
                <td style={cellStyle}>
                  {isAdmin && (
                    <button onClick={() => handleDelete(c)} style={delBtnStyle} title="حذف العقد">
                      <Trash2 size={16} />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const cardStyle = { background: 'white', padding: '20px', borderRadius: '12px', boxShadow: '0 2px 6px rgba(0,0,0,0.05)', color: '#1f2937' };
const formGridStyle = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '12px', alignItems: 'end' };
const labelStyle = { display: 'block', fontSize: '12px', fontWeight: 'bold', color: '#374151', marginBottom: '4px' };
const inputStyle = { padding: '10px', borderRadius: '8px', border: '1px solid #ddd', width: '100%', boxSizing: 'border-box', backgroundColor: '#ffffff', color: '#111827' };
const btnStyle = { backgroundColor: '#1f4e3d', color: 'white', border: 'none', borderRadius: '8px', padding: '11px', cursor: 'pointer', fontWeight: 'bold' };
const delBtnStyle = { backgroundColor: '#fee2e2', color: '#dc2626', border: 'none', borderRadius: '6px', padding: '6px 10px', cursor: 'pointer' };
const tableStyle = { width: '100%', borderCollapse: 'collapse', textAlign: 'right', color: '#1f2937' };
const theadRowStyle = { borderBottom: '2px solid #eee', color: '#555' };
const tbodyRowStyle = { borderBottom: '1px solid #f0f0f0' };
const cellStyle = { padding: '12px' };