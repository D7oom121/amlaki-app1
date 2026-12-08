import { useEffect, useState } from 'react';
import { supabase } from '../services/supabaseClient';
import { Wallet, PlusCircle, Share2, Copy, Check } from 'lucide-react';

function getPaymentStatus(contract, paymentsList, upToPaymentId = null) {
  const totalRent = Number(contract?.rent_amount || 0);

  // ترتيب دفعات هذا العقد من الأقدم للأحدث لحساب الخصم التراكمي بدقة
  const contractPayments = paymentsList
    .filter((p) => String(p.contract_id) === String(contract?.id))
    .slice()
    .sort((a, b) => Number(a.id) - Number(b.id));

  let relevantPayments = contractPayments;
  if (upToPaymentId !== null) {
    const idx = contractPayments.findIndex((p) => String(p.id) === String(upToPaymentId));
    if (idx !== -1) {
      relevantPayments = contractPayments.slice(0, idx + 1);
    }
  }

  const paidAmount = relevantPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const remaining = Math.max(totalRent - paidAmount, 0);

  if (totalRent > 0 && remaining <= 0) {
    return {
      label: 'تم',
      badgeText: 'تم',
      totalRent,
      paidAmount,
      remaining: 0,
      bg: '#dcfce7',
      color: '#166534',
    };
  }

  // التحقق إذا كان المسدد يساوي نصف المبلغ تقريباً (سماحية بسيطة 2% للفواصل أو التقريب)
  const ratio = totalRent > 0 ? paidAmount / totalRent : 0;
  const isHalfPaid = totalRent > 0 && Math.abs(ratio - 0.5) <= 0.02;

  if (isHalfPaid) {
    return {
      label: `باقي نص الدفعة (${remaining.toLocaleString()} ر.س)`,
      badgeText: 'باقي نص الدفعة',
      totalRent,
      paidAmount,
      remaining,
      bg: '#fef3c7',
      color: '#92400e',
    };
  }

  if (paidAmount > 0) {
    return {
      label: `متبقي ${remaining.toLocaleString()} ر.س`,
      badgeText: `متبقي ${remaining.toLocaleString()} ر.س`,
      totalRent,
      paidAmount,
      remaining,
      bg: '#e0f2fe',
      color: '#075985',
    };
  }

  return {
    label: `مستحق ${totalRent.toLocaleString()} ر.س`,
    badgeText: `مستحق ${totalRent.toLocaleString()} ر.س`,
    totalRent,
    paidAmount: 0,
    remaining: totalRent,
    bg: '#fee2e2',
    color: '#991b1b',
  };
}

export default function Payments({ isAdmin }) {
  const [payments, setPayments] = useState([]);
  const [contracts, setContracts] = useState([]);
  const [contractId, setContractId] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('نقداً');
  const [notes, setNotes] = useState('');
  const [copiedId, setCopiedId] = useState(null);

  async function fetchData() {
    const [{ data: pData }, { data: cData }] = await Promise.all([
      supabase
        .from('payments')
        .select('*, contracts(id, rent_amount, units(unit_number, unit_type, properties(name)), tenants(full_name))')
        .order('id', { ascending: false }),
      supabase
        .from('contracts')
        .select('id, rent_amount, units(unit_number, unit_type, properties(name)), tenants(full_name)')
        .order('id', { ascending: false }),
    ]);

    setPayments(pData || []);
    setContracts(cData || []);
    if (cData?.length && !contractId) {
      setContractId(String(cData[0].id));
    }
  }

  useEffect(() => {
    fetchData();
  }, []);

  async function handleAdd(e) {
    e.preventDefault();
    if (!contractId) return alert('الرجاء اختيار العقد / المستأجر أولاً');

    const { error } = await supabase.from('payments').insert([
      {
        contract_id: Number(contractId),
        amount: Number(amount),
        payment_date: paymentDate || new Date().toISOString().slice(0, 10),
        payment_method: paymentMethod,
        notes: notes.trim() || null,
      },
    ]);

    if (error) return alert('حدث خطأ أثناء حفظ الدفعة: ' + error.message);

    setAmount('');
    setPaymentDate('');
    setPaymentMethod('نقداً');
    setNotes('');
    fetchData();
  }

  function formatSinglePaymentMessage(p) {
    const unitNum = p.contracts?.units?.unit_number ?? '-';
    const unitType = p.contracts?.units?.unit_type ?? '';
    const propName = p.contracts?.units?.properties?.name ?? '';
    const tenantName = p.contracts?.tenants?.full_name ?? '-';
    const dateVal = p.payment_date ?? p.created_at?.slice(0, 10) ?? '-';
    const methodVal = p.payment_method ?? '-';
    const notesVal = p.notes ?? '-';
    const amtVal = Number(p.amount ?? 0).toLocaleString();

    const matchedContract =
      contracts.find((c) => String(c.id) === String(p.contract_id)) || p.contracts;
    const statusInfo = getPaymentStatus(matchedContract, payments, p.id);

    return [
      'إشعار استلام دفعة إيجار',
      `الوحدة: ${unitType ? `${unitType} ` : ''}رقم ${unitNum}${propName ? ` (${propName})` : ''}`,
      `المستأجر: ${tenantName}`,
      `المبلغ المدفوع في هذه الدفعة: ${amtVal} ر.س`,
      `إجمالي المسدد حتى هذه الدفعة: ${statusInfo.paidAmount.toLocaleString()} ر.س من ${statusInfo.totalRent.toLocaleString()} ر.س`,
      `حالة السداد: ${statusInfo.label}`,
      `تاريخ السداد: ${dateVal}`,
      `طريقة الدفع: ${methodVal}`,
      `ملاحظات: ${notesVal}`,
    ].join('\n');
  }

  function formatAllPaymentsSummary() {
    const total = payments.reduce((sum, item) => sum + Number(item.amount ?? 0), 0);
    const lines = [
      'ملخص الدفعات المحصلة',
      `إجمالي المحصل: ${total.toLocaleString()} ر.س (${payments.length} دفعة)`,
      '------------------------',
    ];

    payments.forEach((p, idx) => {
      const unitNum = p.contracts?.units?.unit_number ?? '-';
      const tenantName = p.contracts?.tenants?.full_name ?? '-';
      const amtVal = Number(p.amount ?? 0).toLocaleString();
      const dateVal = p.payment_date ?? '-';
      const matchedContract =
        contracts.find((c) => String(c.id) === String(p.contract_id)) || p.contracts;
      const statusInfo = getPaymentStatus(matchedContract, payments, p.id);
      lines.push(
        `${idx + 1}. وحدة ${unitNum} - ${tenantName}: ${amtVal} ر.س (${dateVal}) | ${statusInfo.label}`
      );
    });

    return lines.join('\n');
  }

  async function shareText(text, key) {
    if (navigator.share) {
      try {
        await navigator.share({ text });
        return;
      } catch {
        // إذا ألغى المستخدم نافذة المشاركة أو لم تدعم المتصفح، نفتح واتساب أو ننسخ
      }
    }

    const waUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');

    if (navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(text);
        setCopiedId(key);
        setTimeout(() => setCopiedId(null), 2000);
      } catch {
        // تجاهل خطأ النسخ التلقائي
      }
    }
  }

  async function copyText(text, key) {
    if (!navigator.clipboard) return alert('النسخ غير مدعوم في هذا المتصفح');
    await navigator.clipboard.writeText(text);
    setCopiedId(key);
    setTimeout(() => setCopiedId(null), 2000);
  }

  const selectedContractObj = contracts.find((c) => String(c.id) === String(contractId));
  const selectedStatus = selectedContractObj ? getPaymentStatus(selectedContractObj, payments) : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* نموذج تسجيل دفعة إيجار */}
      <div style={cardStyle}>
        <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '8px', color: '#1f2937' }}>
          <PlusCircle size={20} color="#1f4e3d" /> تسجيل دفعة إيجار
        </h3>

        <form onSubmit={handleAdd} style={formGridStyle}>
          <select value={contractId} onChange={(e) => setContractId(e.target.value)} style={inputStyle}>
            <option value="">-- اختر العقد / المستأجر --</option>
            {contracts.map((c) => {
              const st = getPaymentStatus(c, payments);
              return (
                <option key={c.id} value={c.id}>
                  {c.units?.unit_number ?? c.id} - {c.tenants?.full_name ?? 'عقد'} ({st.label})
                </option>
              );
            })}
          </select>

          <input
            required
            type="number"
            placeholder="المبلغ المدفوع"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            style={inputStyle}
          />

          <input
            type="date"
            value={paymentDate}
            onChange={(e) => setPaymentDate(e.target.value)}
            style={inputStyle}
          />

          <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} style={inputStyle}>
            <option value="نقداً">نقداً</option>
            <option value="تحويل بنكي">تحويل بنكي</option>
            <option value="اداع">شبكة</option>
          </select>

          <input
            type="text"
            placeholder="ملاحظات"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            style={inputStyle}
          />

          <button type="submit" style={btnStyle}>
            حفظ الدفعة
          </button>
        </form>

        {selectedStatus && (
          <div
            style={{
              marginTop: '12px',
              padding: '10px 14px',
              borderRadius: '8px',
              backgroundColor: '#f8fafc',
              border: '1px solid #e2e8f0',
              display: 'flex',
              flexWrap: 'wrap',
              gap: '14px',
              alignItems: 'center',
              fontSize: '13px',
            }}
          >
            <span>
              إجمالي العقد: <strong>{selectedStatus.totalRent.toLocaleString()} ر.س</strong>
            </span>
            <span>
              إجمالي المسدد: <strong style={{ color: '#16a34a' }}>{selectedStatus.paidAmount.toLocaleString()} ر.س</strong>
            </span>
            <span>
              المتبقي: <strong style={{ color: '#b91c1c' }}>{selectedStatus.remaining.toLocaleString()} ر.س</strong>
            </span>
            <span
              style={{
                backgroundColor: selectedStatus.bg,
                color: selectedStatus.color,
                padding: '3px 10px',
                borderRadius: '20px',
                fontWeight: 'bold',
              }}
            >
              {selectedStatus.label}
            </span>
          </div>
        )}
      </div>

      {/* سجل الدفعات المحصلة */}
      <div style={{ ...cardStyle, overflowX: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '14px' }}>
          <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px', color: '#1f2937' }}>
            <Wallet size={20} color="#1f4e3d" /> سجل الدفعات المحصلة
          </h3>

          {payments.length > 0 && (
            <button
              type="button"
              onClick={() => shareText(formatAllPaymentsSummary(), 'all')}
              style={shareAllBtnStyle}
            >
              <Share2 size={16} /> مشاركة ايصال الدفع
            </button>
          )}
        </div>

        <table style={tableStyle}>
          <thead>
            <tr style={theadRowStyle}>
              <th style={cellStyle}>الوحدة والمستأجر</th>
              <th style={cellStyle}>الدفعة</th>
              <th style={cellStyle}>المسدد / العقد</th>
              <th style={cellStyle}>حالة السداد</th>
              <th style={cellStyle}>تاريخ السداد</th>
              <th style={cellStyle}>طريقة الدفع</th>
              <th style={cellStyle}>ملاحظات</th>
              <th style={cellStyle}>إجراء</th>
            </tr>
          </thead>
          <tbody>
            {payments.map((p) => {
              const unitNum = p.contracts?.units?.unit_number ?? '-';
              const tenantName = p.contracts?.tenants?.full_name ?? '-';
              const matchedContract =
                contracts.find((c) => String(c.id) === String(p.contract_id)) || p.contracts;
              const statusInfo = getPaymentStatus(matchedContract, payments, p.id);
              const msg = formatSinglePaymentMessage(p);
              const isCopied = copiedId === p.id;

              return (
                <tr key={p.id} style={tbodyRowStyle}>
                  <td style={{ ...cellStyle, fontWeight: 'bold' }}>
                    {unitNum} - {tenantName}
                  </td>
                  <td style={{ ...cellStyle, color: '#16a34a', fontWeight: 'bold' }}>
                    {Number(p.amount ?? 0).toLocaleString()} ر.س
                  </td>
                  <td style={cellStyle}>
                    {statusInfo.paidAmount.toLocaleString()} / {statusInfo.totalRent.toLocaleString()} ر.س
                  </td>
                  <td style={cellStyle}>
                    <span
                      style={{
                        backgroundColor: statusInfo.bg,
                        color: statusInfo.color,
                        padding: '4px 10px',
                        borderRadius: '20px',
                        fontSize: '12px',
                        fontWeight: 'bold',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {statusInfo.label}
                    </span>
                  </td>
                  <td style={cellStyle}>{p.payment_date ?? '-'}</td>
                  <td style={cellStyle}>{p.payment_method ?? '-'}</td>
                  <td style={cellStyle}>{p.notes || '-'}</td>
                  <td style={cellStyle}>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() => shareText(msg, p.id)}
                        style={shareRowBtnStyle}
                        title="مشاركة عبر واتساب أو مشاركة النظام"
                      >
                        <Share2 size={14} /> مشاركة
                      </button>
                      <button
                        type="button"
                        onClick={() => copyText(msg, p.id)}
                        style={copyRowBtnStyle}
                        title="نسخ نص الرسالة"
                      >
                        {isCopied ? <Check size={14} /> : <Copy size={14} />}
                        {isCopied ? 'تم النسخ' : 'نسخ'}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}

            {payments.length === 0 && (
              <tr>
                <td colSpan="8" style={{ padding: '20px', textAlign: 'center', color: '#6b7280' }}>
                  لا توجد دفعات مسجلة حالياً.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const cardStyle = { background: 'white', padding: '20px', borderRadius: '12px', boxShadow: '0 2px 6px rgba(0,0,0,0.05)', color: '#1f2937' };
const formGridStyle = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '12px', alignItems: 'center' };
const inputStyle = { padding: '10px', borderRadius: '8px', border: '1px solid #d1d5db', width: '100%', boxSizing: 'border-box', backgroundColor: '#ffffff', color: '#111827' };
const btnStyle = { backgroundColor: '#1f4e3d', color: 'white', border: 'none', borderRadius: '8px', padding: '11px 16px', cursor: 'pointer', fontWeight: 'bold' };
const shareAllBtnStyle = { display: 'flex', alignItems: 'center', gap: '6px', backgroundColor: '#16a34a', color: 'white', border: 'none', borderRadius: '8px', padding: '8px 14px', cursor: 'pointer', fontWeight: 'bold', fontSize: '13px' };
const shareRowBtnStyle = { display: 'flex', alignItems: 'center', gap: '4px', backgroundColor: '#dcfce7', color: '#166534', border: '1px solid #86efac', borderRadius: '6px', padding: '6px 10px', cursor: 'pointer', fontWeight: 'bold', fontSize: '12px' };
const copyRowBtnStyle = { display: 'flex', alignItems: 'center', gap: '4px', backgroundColor: '#f3f4f6', color: '#374151', border: '1px solid #d1d5db', borderRadius: '6px', padding: '6px 10px', cursor: 'pointer', fontWeight: 'bold', fontSize: '12px' };
const tableStyle = { width: '100%', borderCollapse: 'collapse', textAlign: 'right', color: '#1f2937' };
const theadRowStyle = { borderBottom: '2px solid #eee', color: '#374151' };
const tbodyRowStyle = { borderBottom: '1px solid #f0f0f0' };
const cellStyle = { padding: '12px' };