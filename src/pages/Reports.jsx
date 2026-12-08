import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../services/supabaseClient';
import { BarChart3, Share2, Copy, Check, Calendar, Award } from 'lucide-react';

function getPaymentDateValue(row) {
  const raw = row.payment_date || row.paid_at || row.date || row.created_at || '';
  return String(raw).slice(0, 10);
}

function getAmountValue(row) {
  return Number(row.amount ?? row.paid_amount ?? row.value ?? 0) || 0;
}

export default function Reports() {
  const [units, setUnits] = useState([]);
  const [contracts, setContracts] = useState([]);
  const [payments, setPayments] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [loading, setLoading] = useState(true);

  // تاريخ الدفع المختار للمشاركة والفلترة
  const [selectedDate, setSelectedDate] = useState('');
  const [copied, setCopied] = useState(false);

  // تاريخ الأصالة (تاريخ إصدار/تحديث التقرير)
  const [authenticityDate, setAuthenticityDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );

  useEffect(() => {
    async function loadReportsData() {
      setLoading(true);
      const [{ data: uData }, { data: cData }, { data: pData }, { data: eData }] = await Promise.all([
        supabase.from('units').select('id, status, unit_number, unit_type'),
        supabase
          .from('contracts')
          .select('id, unit_id, tenant_id, rent_amount, start_date, end_date, status'),
        supabase
          .from('payments')
          .select('*, contracts(id, unit_id, rent_amount, units(unit_number, unit_type, properties(name)), tenants(full_name))')
          .order('id', { ascending: false }),
        supabase.from('expenses').select('*'),
      ]);

      const uList = uData || [];
      const cList = cData || [];
      const pList = pData || [];
      const eList = eData || [];

      setUnits(uList);
      setContracts(cList);
      setPayments(pList);
      setExpenses(eList);

      const dates = pList.map(getPaymentDateValue).filter(Boolean);
      if (dates.length > 0) {
        setSelectedDate(dates[0]);
      } else {
        setSelectedDate(new Date().toISOString().slice(0, 10));
      }

      setAuthenticityDate(new Date().toISOString().slice(0, 10));
      setLoading(false);
    }

    loadReportsData();
  }, []);

  const summary = useMemo(() => {
    const todayStr = new Date().toISOString().slice(0, 10);

    // العقود السارية فعلياً (نفس منطق الرئيسية)
    const activeContracts = contracts.filter(
      (c) => c.status !== 'ملغي' && String(c.end_date || '') >= todayStr
    );

    const activeContractedRent = activeContracts.reduce(
      (sum, c) => sum + (Number(c.rent_amount) || 0),
      0
    );

    // تحديد الوحدات المؤجرة فعلياً بناءً على العقود السارية أو حالة الوحدة
    const rentedUnitIds = new Set(
      activeContracts.map((c) => String(c.unit_id)).filter(Boolean)
    );

    const isUnitRented = (u) =>
      rentedUnitIds.has(String(u.id)) || u.status === 'مؤجرة';

    const rentedCount = units.filter((u) => isUnitRented(u)).length;
    const maintenanceCount = units.filter(
      (u) => !isUnitRented(u) && u.status && u.status !== 'متاحة'
    ).length;
    const availableCount = Math.max(0, units.length - rentedCount - maintenanceCount);

    const totalIncome = payments.reduce((sum, p) => sum + getAmountValue(p), 0);
    const totalExpenses = expenses.reduce((sum, e) => sum + getAmountValue(e), 0);
    const netProfit = totalIncome - totalExpenses;
    const totalUnits = units.length;
    const occupancyRate = totalUnits > 0 ? Math.round((rentedCount / totalUnits) * 100) : 0;

    return {
      rentedCount,
      availableCount,
      maintenanceCount,
      totalUnits,
      activeContractsCount: activeContracts.length,
      activeContractedRent,
      totalIncome,
      totalExpenses,
      netProfit,
      occupancyRate,
    };
  }, [units, contracts, payments, expenses]);

  // الدفعات المطابقة لتاريخ الدفع المحدد
  const paymentsByDate = useMemo(() => {
    if (!selectedDate) return [];
    return payments.filter((p) => getPaymentDateValue(p) === selectedDate);
  }, [payments, selectedDate]);

  const selectedDateTotal = useMemo(
    () => paymentsByDate.reduce((sum, p) => sum + getAmountValue(p), 0),
    [paymentsByDate]
  );

  function buildShareMessageByDate() {
    const lines = [
      `تقرير الدفعات المحصلة بتاريخ: ${selectedDate || '-'}`,
      `عدد الدفعات في هذا التاريخ: ${paymentsByDate.length}`,
      `إجمالي المبالغ المحصلة في التاريخ: ${selectedDateTotal.toLocaleString()} ر.س`,
      `إجمالي إيجارات العقود السارية: ${summary.activeContractedRent.toLocaleString()} ر.س`,
      '-----------------------------',
    ];

    if (paymentsByDate.length === 0) {
      lines.push('لا توجد دفعات مسجلة في هذا التاريخ.');
    } else {
      paymentsByDate.forEach((p, index) => {
        const unitNum = p.contracts?.units?.unit_number ?? '-';
        const unitType = p.contracts?.units?.unit_type ?? '';
        const tenantName = p.contracts?.tenants?.full_name ?? '-';
        const amt = getAmountValue(p).toLocaleString();
        const method = p.payment_method ? ` (${p.payment_method})` : '';
        lines.push(
          `${index + 1}. ${unitType ? `${unitType} ` : ''}رقم ${unitNum} - ${tenantName}: ${amt} ر.س${method}`
        );
      });
    }

    lines.push('-----------------------------');
    lines.push(`تاريخ الأصالة: ${authenticityDate}`);

    return lines.join('\n');
  }

  async function handleShareByDate() {
    const text = buildShareMessageByDate();

    if (navigator.share) {
      try {
        await navigator.share({ text });
        return;
      } catch {
        // المتابعة لفتح واتساب أو النسخ
      }
    }

    const waUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  }

  async function handleCopyByDate() {
    const text = buildShareMessageByDate();
    if (!navigator.clipboard) return alert('النسخ غير مدعوم في هذا المتصفح');
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  if (loading) {
    return (
      <div style={cardStyle}>
        جاري تحميل بيانات التقارير...
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* البطاقات العلوية */}
      <div style={cardStyle}>
        <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '8px', color: '#1f2937' }}>
          <BarChart3 size={20} color="#1f4e3d" /> ملخص التقارير المالية والإشغال
        </h3>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '15px' }}>
          <div style={statBoxStyle}>
            <div style={labelStyle}>إجمالي إيجارات العقود السارية</div>
            <div style={{ ...valueStyle, color: '#1f4e3d' }}>
              {summary.activeContractedRent.toLocaleString()} ر.س
            </div>
            <div style={{ fontSize: '12px', color: '#6b7280', marginTop: '4px' }}>
              ({summary.activeContractsCount} عقد ساري)
            </div>
          </div>

          <div style={statBoxStyle}>
            <div style={labelStyle}>إجمالي الإيرادات المحصلة</div>
            <div style={{ ...valueStyle, color: '#16a34a' }}>
              {summary.totalIncome.toLocaleString()} ر.س
            </div>
          </div>

          <div style={statBoxStyle}>
            <div style={labelStyle}>إجمالي المصروفات</div>
            <div style={{ ...valueStyle, color: '#dc2626' }}>
              {summary.totalExpenses.toLocaleString()} ر.س
            </div>
          </div>

          <div style={statBoxStyle}>
            <div style={labelStyle}>صافي الربح (من المحصل)</div>
            <div style={{ ...valueStyle, color: summary.netProfit >= 0 ? '#1f4e3d' : '#dc2626' }}>
              {summary.netProfit.toLocaleString()} ر.س
            </div>
          </div>

          <div style={statBoxStyle}>
            <div style={labelStyle}>نسبة الإشغال ({summary.occupancyRate}%)</div>
            <div style={{ fontSize: '15px', fontWeight: 'bold', color: '#1f2937', marginTop: '10px' }}>
              {summary.rentedCount} مؤجرة / {summary.availableCount} متاحة
              {summary.maintenanceCount > 0 ? ` / ${summary.maintenanceCount} صيانة` : ''}
            </div>
          </div>
        </div>
      </div>

      {/* قسم الدوائر المقسمة وتاريخ الأصالة تحتها */}
      <div style={cardStyle}>
        <h3 style={{ marginTop: 0, color: '#1f2937', marginBottom: '16px' }}>
          الرسوم الدائرية المقسمة
        </h3>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '20px' }}>
          {/* الدائرة الأولى: توزيع حالات الوحدات */}
          <SegmentedDonutCard
            title="توزيع حالة الشقق والمحلات"
            centerLabel="الإشغال"
            centerValue={`${summary.occupancyRate}%`}
            segments={[
              { label: 'مؤجرة', value: summary.rentedCount, color: '#16a34a' },
              { label: 'متاحة', value: summary.availableCount, color: '#0ea5e9' },
              { label: 'صيانة / أخرى', value: summary.maintenanceCount, color: '#f59e0b' },
            ]}
            unitSuffix="وحدة"
          />

          {/* الدائرة الثانية: الإيرادات مقابل المصروفات */}
          <SegmentedDonutCard
            title="الإيرادات المحصلة مقابل المصروفات"
            centerLabel="صافي الربح"
            centerValue={`${summary.netProfit.toLocaleString()}`}
            segments={[
              { label: 'الإيرادات المحصلة', value: summary.totalIncome, color: '#16a34a' },
              { label: 'المصروفات', value: summary.totalExpenses, color: '#dc2626' },
            ]}
            unitSuffix="ر.س"
          />
        </div>

        {/* تاريخ الأصالة تحت الدوائر المقسمة */}
        <div
          style={{
            marginTop: '20px',
            padding: '12px 16px',
            borderRadius: '10px',
            backgroundColor: '#f8fafc',
            border: '1px solid #e2e8f0',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '10px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#1f2937', fontWeight: 'bold', fontSize: '14px' }}>
            <Award size={18} color="#1f4e3d" />
            <span>تاريخ الأصالة:</span>
            <span style={{ color: '#1f4e3d' }}>{authenticityDate}</span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <label style={{ fontSize: '12px', color: '#4b5563' }}>تعديل تاريخ الأصالة:</label>
            <input
              type="date"
              value={authenticityDate}
              onChange={(e) => setAuthenticityDate(e.target.value)}
              style={{ ...inputStyle, width: 'auto', padding: '6px 10px' }}
            />
          </div>
        </div>
      </div>

      {/* قسم المشاركة حسب تاريخ الدفع */}
      <div style={cardStyle}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '12px',
            marginBottom: '16px',
          }}
        >
          <div>
            <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px', color: '#1f2937' }}>
              <Calendar size={20} color="#1f4e3d" /> مشاركة الدفعات حسب تاريخ الدفع
            </h3>
            <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: '#6b7280' }}>
              اختر تاريخ الدفع لإرسال كشف دفعات ذلك اليوم مباشرة للوالد.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              style={{ ...inputStyle, width: 'auto' }}
            />

            <button type="button" onClick={handleShareByDate} style={shareBtnStyle}>
              <Share2 size={16} /> مشاركة تاريخ الدفع للوالد
            </button>

            <button type="button" onClick={handleCopyByDate} style={copyBtnStyle}>
              {copied ? <Check size={16} /> : <Copy size={16} />}
              {copied ? 'تم النسخ' : 'نسخ الكشف'}
            </button>
          </div>
        </div>

        <div
          style={{
            backgroundColor: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: '10px',
            padding: '14px',
            marginBottom: '14px',
            display: 'flex',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '10px',
            fontWeight: 'bold',
            color: '#1f2937',
          }}
        >
          <span>التاريخ المحدد: {selectedDate || '-'}</span>
          <span>عدد الدفعات: {paymentsByDate.length}</span>
          <span style={{ color: '#16a34a' }}>
            إجمالي الدفعات في التاريخ: {selectedDateTotal.toLocaleString()} ر.س
          </span>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table style={tableStyle}>
            <thead>
              <tr style={theadRowStyle}>
                <th style={cellStyle}>الوحدة والمستأجر</th>
                <th style={cellStyle}>المبلغ</th>
                <th style={cellStyle}>تاريخ الدفع</th>
                <th style={cellStyle}>طريقة الدفع</th>
              </tr>
            </thead>
            <tbody>
              {paymentsByDate.map((p) => {
                const unitNum = p.contracts?.units?.unit_number ?? '-';
                const tenantName = p.contracts?.tenants?.full_name ?? '-';
                return (
                  <tr key={p.id} style={tbodyRowStyle}>
                    <td style={{ ...cellStyle, fontWeight: 'bold' }}>
                      {unitNum} - {tenantName}
                    </td>
                    <td style={{ ...cellStyle, color: '#16a34a', fontWeight: 'bold' }}>
                      {getAmountValue(p).toLocaleString()} ر.س
                    </td>
                    <td style={cellStyle}>{getPaymentDateValue(p) || '-'}</td>
                    <td style={cellStyle}>{p.payment_method || '-'}</td>
                  </tr>
                );
              })}

              {paymentsByDate.length === 0 && (
                <tr>
                  <td colSpan="4" style={{ padding: '20px', textAlign: 'center', color: '#6b7280' }}>
                    لا توجد دفعات مسجلة في التاريخ ({selectedDate || '-'}).
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function SegmentedDonutCard({ title, centerLabel, centerValue, segments, unitSuffix }) {
  const total = segments.reduce((sum, s) => sum + (Number(s.value) || 0), 0);

  const gradientStops = useMemo(() => {
    if (total <= 0) return '#e5e7eb 0deg 360deg';
    let currentDeg = 0;
    const parts = [];

    segments.forEach((seg) => {
      const val = Number(seg.value) || 0;
      if (val > 0) {
        const deg = (val / total) * 360;
        const nextDeg = currentDeg + deg;
        parts.push(`${seg.color} ${currentDeg.toFixed(2)}deg ${nextDeg.toFixed(2)}deg`);
        currentDeg = nextDeg;
      }
    });

    if (currentDeg < 360) {
      parts.push(`#e5e7eb ${currentDeg.toFixed(2)}deg 360deg`);
    }

    return parts.join(', ');
  }, [segments, total]);

  return (
    <div
      style={{
        border: '1px solid #e5e7eb',
        borderRadius: '12px',
        padding: '18px',
        backgroundColor: '#ffffff',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '16px',
      }}
    >
      <div style={{ fontWeight: 'bold', color: '#1f2937', fontSize: '15px' }}>{title}</div>

      <div
        style={{
          width: '165px',
          height: '165px',
          borderRadius: '50%',
          background: `conic-gradient(${gradientStops})`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          position: 'relative',
        }}
      >
        <div
          style={{
            width: '112px',
            height: '112px',
            borderRadius: '50%',
            backgroundColor: '#ffffff',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: 'inset 0 1px 4px rgba(0,0,0,0.06)',
          }}
        >
          <span style={{ fontSize: '11px', color: '#6b7280', fontWeight: 'bold' }}>{centerLabel}</span>
          <span style={{ fontSize: '18px', fontWeight: 'bold', color: '#1f2937', marginTop: '2px' }}>
            {centerValue}
          </span>
        </div>
      </div>

      <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {segments.map((seg) => {
          const val = Number(seg.value) || 0;
          const pct = total > 0 ? Math.round((val / total) * 100) : 0;
          return (
            <div
              key={seg.label}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                fontSize: '13px',
                color: '#374151',
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 'bold' }}>
                <span
                  style={{
                    width: '12px',
                    height: '12px',
                    borderRadius: '3px',
                    backgroundColor: seg.color,
                    display: 'inline-block',
                  }}
                />
                {seg.label}
              </span>
              <span style={{ fontWeight: 'bold' }}>
                {val.toLocaleString()} {unitSuffix} ({pct}%)
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const cardStyle = {
  background: 'white',
  padding: '20px',
  borderRadius: '12px',
  boxShadow: '0 2px 6px rgba(0,0,0,0.05)',
  color: '#1f2937',
};
const statBoxStyle = {
  border: '1px solid #e5e7eb',
  borderRadius: '10px',
  padding: '16px',
  textAlign: 'center',
  backgroundColor: '#fafafa',
};
const labelStyle = { color: '#4b5563', fontSize: '14px', fontWeight: 'bold' };
const valueStyle = { fontSize: '24px', fontWeight: 'bold', marginTop: '8px' };
const inputStyle = {
  padding: '9px 12px',
  borderRadius: '8px',
  border: '1px solid #d1d5db',
  backgroundColor: '#ffffff',
  color: '#111827',
  fontSize: '14px',
};
const shareBtnStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: '6px',
  backgroundColor: '#16a34a',
  color: 'white',
  border: 'none',
  borderRadius: '8px',
  padding: '10px 14px',
  cursor: 'pointer',
  fontWeight: 'bold',
  fontSize: '13px',
};
const copyBtnStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: '6px',
  backgroundColor: '#f3f4f6',
  color: '#1f2937',
  border: '1px solid #d1d5db',
  borderRadius: '8px',
  padding: '10px 14px',
  cursor: 'pointer',
  fontWeight: 'bold',
  fontSize: '13px',
};
const tableStyle = { width: '100%', borderCollapse: 'collapse', textAlign: 'right', color: '#1f2937' };
const theadRowStyle = { borderBottom: '2px solid #eee', color: '#374151' };
const tbodyRowStyle = { borderBottom: '1px solid #f0f0f0' };
const cellStyle = { padding: '12px' };