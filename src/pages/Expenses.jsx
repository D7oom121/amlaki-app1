import { useEffect, useState } from 'react';
import { supabase } from '../services/supabaseClient';
import { Wrench, PlusCircle, Trash2 } from 'lucide-react';

export default function Expenses({isAdmin}) {
  const [expenses, setExpenses] = useState([]);
  const [properties, setProperties] = useState([]);
  const [propertyId, setPropertyId] = useState('');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState('');
  const [notes, setNotes] = useState('');

  async function fetchData() {
    const { data: eData } = await supabase
      .from('expenses')
      .select('*, properties(name)')
      .order('expense_date', { ascending: false });
    const { data: pData } = await supabase.from('properties').select('id, name');

    setExpenses(eData || []);
    setProperties(pData || []);
  }

  useEffect(() => {
    fetchData();
  }, []);

  async function handleAdd(e) {
    e.preventDefault();
    const { error } = await supabase.from('expenses').insert([{
      property_id: propertyId || null,
      title,
      amount: Number(amount),
      expense_date: expenseDate,
      notes
    }]);
    if (error) return alert(error.message);

    setTitle('');
    setAmount('');
    setExpenseDate('');
    setNotes('');
    fetchData();
  }

  async function handleDelete(id) {
    if (!confirm('متأكد من حذف المصروف؟')) return;
    await supabase.from('expenses').delete().eq('id', id);
    fetchData();
  }

  return (
    <div>
      <div style={cardStyle}>
        <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
          <PlusCircle size={20} color="#1f4e3d" /> تسجيل مصروف أو صيانة
        </h3>
        <form onSubmit={handleAdd} style={formGridStyle}>
          <select value={propertyId} onChange={e => setPropertyId(e.target.value)} style={inputStyle}>
            <option value="">-- العقار (اختياري) --</option>
            {properties.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <input required placeholder="بيان المصروف (مثال: صيانة سباكة)" value={title} onChange={e => setTitle(e.target.value)} style={inputStyle} />
          <input required type="number" placeholder="المبلغ" value={amount} onChange={e => setAmount(e.target.value)} style={inputStyle} />
          <input required type="date" value={expenseDate} onChange={e => setExpenseDate(e.target.value)} style={inputStyle} />
          <input placeholder="ملاحظات" value={notes} onChange={e => setNotes(e.target.value)} style={inputStyle} />
          <button type="submit" style={btnStyle}>حفظ المصروف</button>
        </form>
      </div>

      <div style={{ ...cardStyle, marginTop: '20px', overflowX: 'auto' }}>
        <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Wrench size={20} color="#1f4e3d" /> سجل المصروفات
        </h3>
        <table style={tableStyle}>
          <thead>
            <tr style={theadRowStyle}>
              <th style={cellStyle}>البيان</th>
              <th style={cellStyle}>العقار</th>
              <th style={cellStyle}>المبلغ</th>
              <th style={cellStyle}>التاريخ</th>
              <th style={cellStyle}>ملاحظات</th>
              <th style={cellStyle}>إجراء</th>
            </tr>
          </thead>
          <tbody>
            {expenses.map(ex => (
              <tr key={ex.id} style={tbodyRowStyle}>
                <td style={cellStyle}>{ex.title}</td>
                <td style={cellStyle}>{ex.properties?.name || 'عام'}</td>
                <td style={{ ...cellStyle, color: '#dc2626', fontWeight: 'bold' }}>{ex.amount} ر.س</td>
                <td style={cellStyle}>{ex.expense_date}</td>
                <td style={cellStyle}>{ex.notes || '-'}</td>
                <td style={cellStyle}>
                  {isAdmin && (
                    <button onClick={() => handleDelete(ex.id)} style={delBtnStyle}><Trash2 size={16} /></button>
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

const cardStyle = { background: 'white', padding: '20px', borderRadius: '12px', boxShadow: '0 2px 6px rgba(0,0,0,0.05)' };
const formGridStyle = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '12px' };
const inputStyle = { padding: '10px', borderRadius: '8px', border: '1px solid #ddd', width: '100%', boxSizing: 'border-box' };
const btnStyle = { backgroundColor: '#1f4e3d', color: 'white', border: 'none', borderRadius: '8px', padding: '12px', cursor: 'pointer', fontWeight: 'bold' };
const delBtnStyle = { backgroundColor: '#fee2e2', color: '#dc2626', border: 'none', borderRadius: '6px', padding: '6px 10px', cursor: 'pointer' };
const tableStyle = { width: '100%', borderCollapse: 'collapse', textAlign: 'right' };
const theadRowStyle = { borderBottom: '2px solid #eee', color: '#555' };
const tbodyRowStyle = { borderBottom: '1px solid #f0f0f0' };
const cellStyle = { padding: '12px' };