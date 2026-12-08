import { useEffect, useState } from 'react';
import { supabase } from '../services/supabaseClient';
import { DoorOpen, PlusCircle, Trash2, Pencil, Check, X } from 'lucide-react';

function compareUnitNumbers(a, b) {
  const numA = Number(String(a?.unit_number ?? '').trim());
  const numB = Number(String(b?.unit_number ?? '').trim());

  const isNumA = !Number.isNaN(numA) && String(a?.unit_number ?? '').trim() !== '';
  const isNumB = !Number.isNaN(numB) && String(b?.unit_number ?? '').trim() !== '';

  if (isNumA && isNumB && numA !== numB) {
    return numA - numB;
  }

  return String(a?.unit_number ?? '').localeCompare(String(b?.unit_number ?? ''), 'ar', {
    numeric: true,
    sensitivity: 'base',
  });
}

export default function Units({ isAdmin }) {
  const [units, setUnits] = useState([]);
  const [properties, setProperties] = useState([]);
  const [contracts, setContracts] = useState([]);
  const [propertyId, setPropertyId] = useState('');
  const [unitNumber, setUnitNumber] = useState('');
  const [unitType, setUnitType] = useState('شقة');
  const [shopName, setShopName] = useState('');
  const [status, setStatus] = useState('متاحة');

  // حالة التعديل المباشر داخل الصف
  const [editingId, setEditingId] = useState(null);
  const [editPropertyId, setEditPropertyId] = useState('');
  const [editUnitNumber, setEditUnitNumber] = useState('');
  const [editUnitType, setEditUnitType] = useState('شقة');
  const [editShopName, setEditShopName] = useState('');
  const [editStatus, setEditStatus] = useState('متاحة');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // خانة البحث وفلتر الحالة والنوع
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');

  async function fetchData() {
    const [
      { data: uData },
      { data: pData },
      { data: cData },
    ] = await Promise.all([
      supabase.from('units').select('*, properties(name)').order('unit_number', { ascending: true }),
      supabase.from('properties').select('id, name').order('id', { ascending: true }),
      supabase.from('contracts').select('id, unit_id, end_date, status'),
    ]);

    const sortedUnits = [...(uData || [])].sort((a, b) => {
      const byUnit = compareUnitNumbers(a, b);
      if (byUnit !== 0) return byUnit;
      return Number(a.id || 0) - Number(b.id || 0);
    });

    setUnits(sortedUnits);
    setProperties(pData || []);
    setContracts(cData || []);
  }

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    if (!isAdmin) {
      setEditingId(null);
    }
  }, [isAdmin]);

  // تحديد الحالة الفعلية للوحدة بناءً على قاعدة البيانات والعقود السارية
  function getEffectiveUnitStatus(unit) {
    if (!unit) return 'متاحة';
    if (unit.status && unit.status !== 'متاحة') return unit.status;

    const todayStr = new Date().toISOString().slice(0, 10);
    const hasActiveContract = contracts.some(
      (c) =>
        String(c.unit_id) === String(unit.id) &&
        c.status !== 'ملغي' &&
        String(c.end_date || '') >= todayStr
    );

    return hasActiveContract ? 'مؤجرة' : 'متاحة';
  }

  async function handleAdd(e) {
    e.preventDefault();
    const cleanNumber = unitNumber.trim();
    const cleanShopName = unitType === 'محل تجاري' ? shopName.trim() : '';

    // تنبيه في حال وجود نفس رقم الوحدة ونفس النوع في نفس العقار
    const isDuplicate = units.some(
      u =>
        String(u.unit_number).trim() === cleanNumber &&
        String(u.unit_type || '').trim() === String(unitType).trim() &&
        String(u.property_id || '') === String(propertyId || '')
    );
    if (isDuplicate) {
      const proceed = confirm(
        `تنبيه: (${unitType} رقم ${cleanNumber}) مسجلة مسبقاً في هذا العقار، هل تريد إضافتها على أي حال؟`
      );
      if (!proceed) return;
    }

    const { error } = await supabase.from('units').insert([{
      property_id: propertyId || null,
      unit_number: cleanNumber,
      unit_type: unitType,
      shop_name: cleanShopName || null,
      status
    }]);
    if (error) return alert(error.message);

    setUnitNumber('');
    setShopName('');
    fetchData();
  }

  function handleStartEdit(unit) {
    if (!isAdmin) {
      return alert('صلاحية التعديل متاحة للمدير فقط.');
    }
    setEditingId(unit.id);
    setEditPropertyId(unit.property_id ? String(unit.property_id) : '');
    setEditUnitNumber(String(unit.unit_number ?? ''));
    setEditUnitType(unit.unit_type || 'شقة');
    setEditShopName(unit.shop_name || '');
    setEditStatus(getEffectiveUnitStatus(unit));
  }

  function handleCancelEdit() {
    setEditingId(null);
    setEditPropertyId('');
    setEditUnitNumber('');
    setEditUnitType('شقة');
    setEditShopName('');
    setEditStatus('متاحة');
  }

  async function handleSaveEdit(id) {
    if (!isAdmin || !id || isSavingEdit) return;

    const cleanNumber = editUnitNumber.trim();
    if (!cleanNumber) return alert('الرجاء إدخال رقم الوحدة.');

    const cleanShopName = editUnitType === 'محل تجاري' ? editShopName.trim() : '';

    setIsSavingEdit(true);
    try {
      const { error } = await supabase
        .from('units')
        .update({
          property_id: editPropertyId || null,
          unit_number: cleanNumber,
          unit_type: editUnitType,
          shop_name: cleanShopName || null,
          status: editStatus
        })
        .eq('id', id);

      if (error) {
        return alert('خطأ في حفظ التعديل (تأكد من سياسة UPDATE و RLS في Supabase): ' + error.message);
      }

      setEditingId(null);
      await fetchData();
    } finally {
      setIsSavingEdit(false);
    }
  }

  async function handleStatusChange(id, newStatus) {
    const { error } = await supabase
      .from('units')
      .update({ status: newStatus })
      .eq('id', id);
    if (error) return alert('خطأ في تحديث الحالة (تأكد من وجود سياسة UPDATE في Supabase): ' + error.message);
    fetchData();
  }

  async function handleDelete(id) {
    if (!confirm('متأكد من حذف الوحدة؟')) return;
    const { error } = await supabase.from('units').delete().eq('id', id);
    if (error) return alert('غير مصرح بالحذف: ' + error.message);
    if (String(editingId) === String(id)) {
      handleCancelEdit();
    }
    fetchData();
  }

  const trimmedSearch = searchQuery.trim().toLowerCase();

  const matchesSearch = (u) => {
    if (!trimmedSearch) return true;
    const numMatch = String(u.unit_number || '').trim().toLowerCase().includes(trimmedSearch);
    const shopMatch = String(u.shop_name || '').trim().toLowerCase().includes(trimmedSearch);
    return numMatch || shopMatch;
  };

  const exactMatches = trimmedSearch ? units.filter(matchesSearch) : [];

  const filteredUnits = units.filter(u => {
    const effectiveStatus = getEffectiveUnitStatus(u);
    const isAvailable = effectiveStatus === 'متاحة';
    if (statusFilter === 'available' && !isAvailable) return false;
    if (statusFilter === 'unavailable' && isAvailable) return false;
    if (typeFilter !== 'all' && String(u.unit_type || '') !== typeFilter) return false;
    if (!matchesSearch(u)) return false;
    return true;
  });

  const apartmentsCount = units.filter(u => u.unit_type === 'شقة').length;
  const shopsCount = units.filter(u => u.unit_type === 'محل تجاري').length;
  const roomsCount = units.filter(u => u.unit_type === 'غرفه').length;

  return (
    <div>
      {/* نموذج إضافة وحدة */}
      <div style={cardStyle}>
        <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '8px', color: '#1f2937' }}>
          <PlusCircle size={20} color="#1f4e3d" /> إضافة شقة أو محل تجاري أو غرفة
        </h3>
        <form onSubmit={handleAdd} style={formGridStyle}>
          <select value={propertyId} onChange={e => setPropertyId(e.target.value)} style={inputStyle}>
            <option value="">-- اختر العقار (اختياري) --</option>
            {properties.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>

          <input
            required
            placeholder="رقم الوحدة (مثال: 1 أو 2)"
            value={unitNumber}
            onChange={e => setUnitNumber(e.target.value)}
            style={inputStyle}
          />

          <select
            value={unitType}
            onChange={e => {
              const nextType = e.target.value;
              setUnitType(nextType);
              if (nextType !== 'محل تجاري') setShopName('');
            }}
            style={inputStyle}
          >
            <option value="شقة">شقة</option>
            <option value="محل تجاري">محل تجاري</option>
            <option value="غرفه">غرفه</option>
          </select>

          {unitType === 'محل تجاري' && (
            <input
              placeholder="اسم المحل التجاري (مثال: مغسلة / بقالة)"
              value={shopName}
              onChange={e => setShopName(e.target.value)}
              style={inputStyle}
            />
          )}

          <select value={status} onChange={e => setStatus(e.target.value)} style={inputStyle}>
            <option value="متاحة">متاحة</option>
            <option value="مؤجرة">مؤجرة</option>
            <option value="صيانة">صيانة</option>
          </select>

          <button type="submit" style={btnStyle}>إضافة الوحدة</button>
        </form>
      </div>

      {/* قائمة الشقق والمحلات والبحث */}
      <div style={{ ...cardStyle, marginTop: '20px', overflowX: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
          <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px', color: '#1f2937' }}>
            <DoorOpen size={20} color="#1f4e3d" /> قائمة الوحدات ({filteredUnits.length} من {units.length})
          </h3>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button type="button" onClick={() => setStatusFilter('all')} style={filterBtn(statusFilter === 'all', '#1f4e3d')}>الكل</button>
            <button type="button" onClick={() => setStatusFilter('available')} style={filterBtn(statusFilter === 'available', '#16a34a')}>متاحة</button>
            <button type="button" onClick={() => setStatusFilter('unavailable')} style={filterBtn(statusFilter === 'unavailable', '#dc2626')}>غير متاحة</button>
          </div>
        </div>

        {/* أزرار التصفية حسب النوع */}
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '15px' }}>
          <button type="button" onClick={() => setTypeFilter('all')} style={filterBtn(typeFilter === 'all', '#374151')}>
            كل الأنواع ({units.length})
          </button>
          <button type="button" onClick={() => setTypeFilter('شقة')} style={filterBtn(typeFilter === 'شقة', '#1d4ed8')}>
            الشقق ({apartmentsCount})
          </button>
          <button type="button" onClick={() => setTypeFilter('محل تجاري')} style={filterBtn(typeFilter === 'محل تجاري', '#b45309')}>
            المحلات التجارية ({shopsCount})
          </button>
          <button type="button" onClick={() => setTypeFilter('غرفه')} style={filterBtn(typeFilter === 'غرفه', '#6d28d9')}>
            الغرف ({roomsCount})
          </button>
        </div>

        {/* شريط البحث برقم الوحدة أو اسم المحل */}
        <div style={{ display: 'flex', gap: '10px', marginBottom: '15px', alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', flex: '1', maxWidth: '380px' }}>
            <input
              type="text"
              placeholder="ابحث برقم الوحدة أو اسم المحل التجاري..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              style={inputStyle}
            />
          </div>
          {trimmedSearch && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              style={{ padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', background: '#f9fafb', cursor: 'pointer', fontWeight: 'bold' }}
            >
              مسح
            </button>
          )}
        </div>

        {/* رسالة نتيجة البحث */}
        {trimmedSearch && (
          <div style={{ marginBottom: '15px' }}>
            {exactMatches.length === 0 ? (
              <div style={{ background: '#fee2e2', color: '#991b1b', border: '1px solid #fca5a5', padding: '12px 16px', borderRadius: '8px', fontWeight: 'bold' }}>
                غير متاح — لا توجد وحدة مطابقة لـ ({searchQuery.trim()}) في القائمة.
              </div>
            ) : (
              <div style={{ background: '#f0fdf4', color: '#166534', border: '1px solid #86efac', padding: '12px 16px', borderRadius: '8px', fontWeight: 'bold' }}>
                موجود: تم العثور على ({exactMatches.length}) وحدة — (
                {exactMatches.filter(u => getEffectiveUnitStatus(u) === 'متاحة').length} متاحة /{' '}
                {exactMatches.filter(u => getEffectiveUnitStatus(u) !== 'متاحة').length} غير متاحة)
              </div>
            )}
          </div>
        )}

        <table style={tableStyle}>
          <thead>
            <tr style={theadRowStyle}>
              <th style={cellStyle}>رقم الوحدة</th>
              <th style={cellStyle}>النوع</th>
              <th style={cellStyle}>اسم المحل / التفاصيل</th>
              <th style={cellStyle}>العقار التابع</th>
              <th style={cellStyle}>التوفر</th>
              <th style={cellStyle}>تغيير الحالة</th>
              <th style={cellStyle}>إجراء</th>
            </tr>
          </thead>
          <tbody>
            {filteredUnits.map(u => {
              const effectiveStatus = getEffectiveUnitStatus(u);
              const isAvailable = effectiveStatus === 'متاحة';
              const isEditingRow = isAdmin && editingId === u.id;

              if (isEditingRow) {
                return (
                  <tr key={u.id} style={{ ...tbodyRowStyle, backgroundColor: '#eff6ff' }}>
                    <td style={cellStyle}>
                      <input
                        value={editUnitNumber}
                        onChange={e => setEditUnitNumber(e.target.value)}
                        style={{ ...inlineInputStyle, width: '80px' }}
                      />
                    </td>
                    <td style={cellStyle}>
                      <select
                        value={editUnitType}
                        onChange={e => {
                          const nextType = e.target.value;
                          setEditUnitType(nextType);
                          if (nextType !== 'محل تجاري') setEditShopName('');
                        }}
                        style={inlineInputStyle}
                      >
                        <option value="شقة">شقة</option>
                        <option value="محل تجاري">محل تجاري</option>
                        <option value="غرفه">غرفه</option>
                      </select>
                    </td>
                    <td style={cellStyle}>
                      {editUnitType === 'محل تجاري' ? (
                        <input
                          placeholder="اسم المحل"
                          value={editShopName}
                          onChange={e => setEditShopName(e.target.value)}
                          style={{ ...inlineInputStyle, width: '140px' }}
                        />
                      ) : (
                        '-'
                      )}
                    </td>
                    <td style={cellStyle}>
                      <select
                        value={editPropertyId}
                        onChange={e => setEditPropertyId(e.target.value)}
                        style={inlineInputStyle}
                      >
                        <option value="">بدون عقار</option>
                        {properties.map(p => (
                          <option key={p.id} value={p.id}>{p.name}</option>
                        ))}
                      </select>
                    </td>
                    <td style={cellStyle}>
                      <span
                        style={{
                          backgroundColor: editStatus === 'متاحة' ? '#dcfce7' : '#fee2e2',
                          color: editStatus === 'متاحة' ? '#166534' : '#991b1b',
                          padding: '4px 10px',
                          borderRadius: '20px',
                          fontSize: '12px',
                          fontWeight: 'bold'
                        }}
                      >
                        {editStatus}
                      </span>
                    </td>
                    <td style={cellStyle}>
                      <select
                        value={editStatus}
                        onChange={e => setEditStatus(e.target.value)}
                        style={inlineInputStyle}
                      >
                        <option value="متاحة">متاحة</option>
                        <option value="مؤجرة">مؤجرة</option>
                        <option value="صيانة">صيانة</option>
                      </select>
                    </td>
                    <td style={{ ...cellStyle, display: 'flex', gap: '6px', alignItems: 'center' }}>
                      <button
                        type="button"
                        disabled={isSavingEdit}
                        onClick={() => handleSaveEdit(u.id)}
                        title="حفظ التعديل"
                        style={saveBtnStyle}
                      >
                        <Check size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={handleCancelEdit}
                        title="إلغاء التعديل"
                        style={cancelBtnStyle}
                      >
                        <X size={15} />
                      </button>
                    </td>
                  </tr>
                );
              }

              return (
                <tr key={u.id} style={tbodyRowStyle}>
                  <td style={{ ...cellStyle, fontWeight: 'bold' }}>{u.unit_number}</td>
                  <td style={cellStyle}>{u.unit_type}</td>
                  <td style={cellStyle}>{u.shop_name || '-'}</td>
                  <td style={cellStyle}>{u.properties?.name || '-'}</td>
                  <td style={cellStyle}>
                    <span
                      style={{
                        backgroundColor: isAvailable ? '#dcfce7' : '#fee2e2',
                        color: isAvailable ? '#166534' : '#991b1b',
                        padding: '4px 10px',
                        borderRadius: '20px',
                        fontSize: '13px',
                        fontWeight: 'bold'
                      }}
                    >
                      {isAvailable ? 'متاح' : `غير متاح (${effectiveStatus})`}
                    </span>
                  </td>
                  <td style={cellStyle}>
                    <select
                      value={effectiveStatus}
                      onChange={e => handleStatusChange(u.id, e.target.value)}
                      style={{ padding: '6px 10px', borderRadius: '6px', border: '1px solid #d1d5db', backgroundColor: '#fff', color: '#111827' }}
                    >
                      <option value="متاحة">متاحة</option>
                      <option value="مؤجرة">مؤجرة</option>
                      <option value="صيانة">صيانة</option>
                    </select>
                  </td>
                  <td style={{ ...cellStyle, display: 'flex', gap: '6px', alignItems: 'center' }}>
                    {isAdmin && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleStartEdit(u)}
                          title="تعديل الوحدة"
                          style={editBtnStyle}
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(u.id)}
                          title="حذف الوحدة"
                          style={delBtnStyle}
                        >
                          <Trash2 size={16} />
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
            {filteredUnits.length === 0 && (
              <tr>
                <td colSpan="7" style={{ padding: '20px', textAlign: 'center', color: '#6b7280' }}>
                  لا توجد وحدات مطابقة للتصفية أو البحث.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function filterBtn(active, color) {
  return {
    padding: '7px 14px',
    borderRadius: '8px',
    border: `1.5px solid ${color}`,
    backgroundColor: active ? color : '#ffffff',
    color: active ? '#ffffff' : color,
    fontWeight: 'bold',
    cursor: 'pointer',
    fontSize: '13px'
  };
}

const cardStyle = { background: 'white', padding: '20px', borderRadius: '12px', boxShadow: '0 2px 6px rgba(0,0,0,0.05)', color: '#1f2937' };
const formGridStyle = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '12px' };
const inputStyle = { padding: '10px', borderRadius: '8px', border: '1px solid #ddd', width: '100%', boxSizing: 'border-box', backgroundColor: '#ffffff', color: '#111827' };
const inlineInputStyle = { padding: '6px 8px', borderRadius: '6px', border: '1px solid #93c5fd', backgroundColor: '#ffffff', color: '#111827', fontSize: '13px' };
const btnStyle = { backgroundColor: '#1f4e3d', color: 'white', border: 'none', borderRadius: '8px', padding: '12px', cursor: 'pointer', fontWeight: 'bold' };
const editBtnStyle = { backgroundColor: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe', borderRadius: '6px', padding: '6px 10px', cursor: 'pointer' };
const saveBtnStyle = { backgroundColor: '#16a34a', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '6px 10px', cursor: 'pointer' };
const cancelBtnStyle = { backgroundColor: '#f3f4f6', color: '#374151', border: '1px solid #d1d5db', borderRadius: '6px', padding: '6px 10px', cursor: 'pointer' };
const delBtnStyle = { backgroundColor: '#fee2e2', color: '#dc2626', border: 'none', borderRadius: '6px', padding: '6px 10px', cursor: 'pointer' };
const tableStyle = { width: '100%', borderCollapse: 'collapse', textAlign: 'right', color: '#1f2937' };
const theadRowStyle = { borderBottom: '2px solid #eee', color: '#555' };
const tbodyRowStyle = { borderBottom: '1px solid #f0f0f0' };
const cellStyle = { padding: '12px' };