import { useEffect, useState } from 'react';
import { supabase } from '../services/supabaseClient';
import { Building2, PlusCircle, Trash2, MapPin, Pencil, ExternalLink, Crosshair } from 'lucide-react';

function parseCoords(value) {
  const raw = String(value || '').trim();
  const match = raw.match(/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng };
}

function buildEmbedUrl(locationValue) {
  const raw = String(locationValue || '').trim();
  if (!raw) {
    return 'https://maps.google.com/maps?q=23.5167,46.8500&z=13&output=embed';
  }

  const coords = parseCoords(raw);
  if (coords) {
    return `https://maps.google.com/maps?q=${coords.lat},${coords.lng}&z=16&output=embed`;
  }

  const atMatch = raw.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
  if (atMatch) {
    return `https://maps.google.com/maps?q=${atMatch[1]},${atMatch[2]}&z=16&output=embed`;
  }

  return `https://maps.google.com/maps?q=${encodeURIComponent(raw)}&z=15&output=embed`;
}

function buildMapUrl(locationValue) {
  const raw = String(locationValue || '').trim();
  if (!raw) {
    return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent('حوطة بني تميم');
  }

  if (/^https?:\/\//i.test(raw)) {
    return raw;
  }

  const coords = parseCoords(raw);
  if (coords) {
    return `https://www.google.com/maps?q=${coords.lat},${coords.lng}`;
  }

  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(raw)}`;
}

export default function Properties({ isAdmin = false }) {
  const [properties, setProperties] = useState([]);
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLocating, setIsLocating] = useState(false);

  const [previewLocation, setPreviewLocation] = useState('حوطة بني تميم');
  const [previewTitle, setPreviewTitle] = useState('حوطة بني تميم');

  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [editNotes, setEditNotes] = useState('');

  async function fetchProperties() {
    const { data, error } = await supabase
      .from('properties')
      .select('*')
      .order('id', { ascending: true });

    if (error) return alert('خطأ في جلب العقارات: ' + error.message);

    const list = data || [];
    setProperties(list);

    if (list.length > 0 && list[0].location) {
      setPreviewLocation(list[0].location);
      setPreviewTitle(list[0].name || 'موقع العقار');
    }
  }

  useEffect(() => {
    fetchProperties();
  }, []);

  useEffect(() => {
    if (!isAdmin) {
      setEditingId(null);
    }
  }, [isAdmin]);

  function handleDetectCurrentLocation(targetSetter) {
    if (!navigator.geolocation) {
      return alert('المتصفح لا يدعم تحديد الموقع الجغرافي.');
    }
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(6);
        const lng = pos.coords.longitude.toFixed(6);
        const coordsStr = `${lat}, ${lng}`;
        targetSetter(coordsStr);
        setPreviewLocation(coordsStr);
        setPreviewTitle('الموقع المحدد');
        setIsLocating(false);
      },
      (err) => {
        setIsLocating(false);
        alert('تعذر تحديد الموقع: ' + err.message);
      },
      { enableHighAccuracy: true }
    );
  }

  async function handleAdd(e) {
    e.preventDefault();
    if (isSubmitting) return;

    const finalLocation = location.trim() || 'حوطة بني تميم';
    setIsSubmitting(true);
    try {
      const { data, error } = await supabase
        .from('properties')
        .insert([{
          name: name.trim(),
          location: finalLocation,
          notes: notes.trim() || null
        }])
        .select()
        .single();

      if (error) throw error;

      if (data) {
        setProperties(prev => [...prev, data].sort((a, b) => Number(a.id) - Number(b.id)));
      } else {
        await fetchProperties();
      }

      setPreviewLocation(finalLocation);
      setPreviewTitle(name.trim());
      setName('');
      setLocation('');
      setNotes('');
    } catch (err) {
      alert('حدث خطأ أثناء الإضافة: ' + err.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  function startEdit(prop) {
    if (!isAdmin) return alert('صلاحية التعديل متاحة للمدير فقط.');
    setEditingId(prop.id);
    setEditName(prop.name || '');
    setEditLocation(prop.location || '');
    setEditNotes(prop.notes || '');
  }

  function cancelEdit() {
    setEditingId(null);
    setEditName('');
    setEditLocation('');
    setEditNotes('');
  }

  async function handleUpdate(e, id) {
    e.preventDefault();
    if (!isAdmin || isSubmitting) return;

    const trimmedName = editName.trim();
    if (!trimmedName) {
      return alert('يرجى إدخال اسم العقار.');
    }

    setIsSubmitting(true);
    try {
      const updatedLoc = editLocation.trim() || 'حوطة بني تميم';
      const updatedNotes = editNotes.trim() || null;

      const { data, error } = await supabase
        .from('properties')
        .update({
          name: trimmedName,
          location: updatedLoc,
          notes: updatedNotes
        })
        .eq('id', id)
        .select()
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        throw new Error('لم يتم تحديث أي سجل في قاعدة البيانات. تحقق من صلاحيات التعديل (RLS) في Supabase.');
      }

      setProperties(prev =>
        prev
          .map(item => (item.id === id ? data : item))
          .sort((a, b) => Number(a.id) - Number(b.id))
      );

      setPreviewLocation(data.location || updatedLoc);
      setPreviewTitle(data.name || trimmedName);
      cancelEdit();
      alert('تم تحديث بيانات العقار وموقعه بنجاح.');
    } catch (err) {
      alert('حدث خطأ أثناء التحديث: ' + err.message);
      await fetchProperties();
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleDelete(id) {
    if (!isAdmin) return alert('صلاحية الحذف متاحة للمدير فقط.');
    if (!confirm('متأكد من حذف العقار؟')) return;

    const { error } = await supabase.from('properties').delete().eq('id', id);
    if (error) return alert('تعذر حذف العقار: ' + error.message);

    setProperties(prev => prev.filter(item => item.id !== id));
    if (editingId === id) cancelEdit();
  }

  const activeLocationForMap = location.trim() || previewLocation;
  const embedSrc = buildEmbedUrl(activeLocationForMap);
  const externalMapHref = buildMapUrl(activeLocationForMap);

  return (
    <div>
      <div style={cardStyle}>
        <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '8px', color: '#1f2937' }}>
          <PlusCircle size={20} color="#1f4e3d" /> إضافة عمارة أو مجمع عقاري
        </h3>
        <form onSubmit={handleAdd} style={formGridStyle}>
          <input
            required
            placeholder="اسم العقار (مثال: عمارة رقم 1)"
            value={name}
            onChange={e => setName(e.target.value)}
            style={inputStyle}
          />

          <div style={{ display: 'flex', gap: '6px' }}>
            <input
              placeholder="الحي / الموقع أو إحداثيات (مثال: الحلة، حوطة بني تميم)"
              value={location}
              onChange={e => setLocation(e.target.value)}
              style={inputStyle}
            />
            <button
              type="button"
              onClick={() => handleDetectCurrentLocation(setLocation)}
              disabled={isLocating}
              title="تحديد موقعي الحالي للعمارة"
              style={locateBtnStyle}
            >
              <Crosshair size={16} />
              {isLocating ? '...' : 'موقعي'}
            </button>
          </div>

          <input
            placeholder="ملاحظات"
            value={notes}
            onChange={e => setNotes(e.target.value)}
            style={inputStyle}
          />

          <button
            type="submit"
            disabled={isSubmitting}
            style={{
              ...btnStyle,
              opacity: isSubmitting ? 0.6 : 1,
              cursor: isSubmitting ? 'not-allowed' : 'pointer'
            }}
          >
            {isSubmitting ? 'جاري الحفظ...' : 'إضافة العقار'}
          </button>
        </form>
      </div>

      {/* الخريطة المدمجة لموقع العمارة */}
      <div style={{ ...cardStyle, marginTop: '20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
          <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px', color: '#1f2937' }}>
            خريطة الموقع: {location.trim() ? (name.trim() || 'العمارة الجديدة') : previewTitle}
          </h3>
          <a
            href={externalMapHref}
            target="_blank"
            rel="noopener noreferrer"
            style={mapBtnStyle}
          >
            فتح في خرائط قوقل <ExternalLink size={14} />
          </a>
        </div>

        <div style={{ borderRadius: '10px', overflow: 'hidden', border: '1px solid #e5e7eb', height: '320px' }}>
          <iframe
            key={embedSrc}
            title="خريطة موقع العقار"
            src={embedSrc}
            width="100%"
            height="100%"
            style={{ border: 0 }}
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
          />
        </div>
      </div>

      {/* قائمة العقارات */}
      <div style={{ ...cardStyle, marginTop: '20px', overflowX: 'auto' }}>
        <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '8px', color: '#1f2937' }}>
          <Building2 size={20} color="#1f4e3d" /> قائمة العقارات ({properties.length})
        </h3>
        <table style={tableStyle}>
          <thead>
            <tr style={theadRowStyle}>
              <th style={cellStyle}>اسم العقار</th>
              <th style={cellStyle}>الموقع</th>
              <th style={cellStyle}>ملاحظات</th>
              <th style={cellStyle}>إجراء</th>
            </tr>
          </thead>
          <tbody>
            {properties.map(p => {
              const isEditing = isAdmin && editingId === p.id;
              const mapUrl = buildMapUrl(p.location);
              const coords = parseCoords(p.location);

              return (
                <tr key={p.id} style={tbodyRowStyle}>
                  <td style={{ ...cellStyle, fontWeight: 'bold' }}>
                    {isEditing ? (
                      <input
                        required
                        value={editName}
                        onChange={e => setEditName(e.target.value)}
                        style={inputStyle}
                      />
                    ) : (
                      p.name
                    )}
                  </td>

                  <td style={cellStyle}>
                    {isEditing ? (
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <input
                          placeholder="الموقع / الحي أو الإحداثيات"
                          value={editLocation}
                          onChange={e => setEditLocation(e.target.value)}
                          style={inputStyle}
                        />
                        <button
                          type="button"
                          onClick={() => handleDetectCurrentLocation(setEditLocation)}
                          style={locateBtnStyle}
                          title="تحديد موقعي الحالي"
                        >
                          <Crosshair size={15} />
                        </button>
                      </div>
                    ) : p.location ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <MapPin size={15} color="#1f4e3d" />
                          {coords ? `إحداثيات (${coords.lat}, ${coords.lng})` : p.location}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setPreviewLocation(p.location);
                            setPreviewTitle(p.name);
                          }}
                          style={showOnMapBtnStyle}
                        >
                          عرض بالخريطة
                        </button>
                        {mapUrl && (
                          <a
                            href={mapUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={mapBtnStyle}
                          >
                            قوقل ماب <ExternalLink size={13} />
                          </a>
                        )}
                      </div>
                    ) : (
                      '-'
                    )}
                  </td>

                  <td style={cellStyle}>
                    {isEditing ? (
                      <input
                        placeholder="ملاحظات"
                        value={editNotes}
                        onChange={e => setEditNotes(e.target.value)}
                        style={inputStyle}
                      />
                    ) : (
                      p.notes || '-'
                    )}
                  </td>

                  <td style={{ ...cellStyle, display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    {isEditing ? (
                      <>
                        <button
                          type="button"
                          onClick={(e) => handleUpdate(e, p.id)}
                          disabled={isSubmitting}
                          style={saveEditBtnStyle}
                        >
                          حفظ
                        </button>
                        <button
                          type="button"
                          onClick={cancelEdit}
                          style={cancelEditBtnStyle}
                        >
                          إلغاء
                        </button>
                      </>
                    ) : isAdmin ? (
                      <>
                        <button
                          type="button"
                          onClick={() => startEdit(p)}
                          style={editBtnStyle}
                          title="تعديل بيانات العقار والموقع"
                        >
                          <Pencil size={15} /> تعديل
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(p.id)}
                          style={delBtnStyle}
                          title="حذف العقار"
                        >
                          <Trash2 size={16} />
                        </button>
                      </>
                    ) : (
                      <span style={{ fontSize: '12px', color: '#6b7280', fontWeight: 'bold' }}>
                        إضافة فقط
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
            {properties.length === 0 && (
              <tr>
                <td colSpan="4" style={{ padding: '20px', textAlign: 'center', color: '#6b7280' }}>
                  لا توجد عقارات مضافة حالياً.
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
const formGridStyle = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '12px', alignItems: 'center' };
const inputStyle = { padding: '10px', borderRadius: '8px', border: '1px solid #d1d5db', width: '100%', boxSizing: 'border-box', backgroundColor: '#ffffff', color: '#111827' };
const btnStyle = { backgroundColor: '#1f4e3d', color: 'white', border: 'none', borderRadius: '8px', padding: '12px', cursor: 'pointer', fontWeight: 'bold' };
const locateBtnStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '4px',
  backgroundColor: '#f3f4f6',
  color: '#1f2937',
  border: '1px solid #d1d5db',
  borderRadius: '8px',
  padding: '0 10px',
  cursor: 'pointer',
  fontSize: '12px',
  fontWeight: 'bold',
  whiteSpace: 'nowrap'
};
const showOnMapBtnStyle = {
  backgroundColor: '#eff6ff',
  color: '#1d4ed8',
  border: '1px solid #bfdbfe',
  borderRadius: '6px',
  padding: '4px 8px',
  fontSize: '12px',
  fontWeight: 'bold',
  cursor: 'pointer'
};
const mapBtnStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '4px',
  backgroundColor: '#ecfdf5',
  color: '#065f46',
  border: '1px solid #a7f3d0',
  borderRadius: '6px',
  padding: '4px 8px',
  fontSize: '12px',
  fontWeight: 'bold',
  textDecoration: 'none'
};
const editBtnStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '4px',
  backgroundColor: '#eff6ff',
  color: '#1d4ed8',
  border: '1px solid #bfdbfe',
  borderRadius: '6px',
  padding: '6px 10px',
  cursor: 'pointer',
  fontSize: '12px',
  fontWeight: 'bold'
};
const saveEditBtnStyle = {
  backgroundColor: '#1f4e3d',
  color: '#ffffff',
  border: 'none',
  borderRadius: '6px',
  padding: '6px 12px',
  cursor: 'pointer',
  fontSize: '12px',
  fontWeight: 'bold'
};
const cancelEditBtnStyle = {
  backgroundColor: '#f3f4f6',
  color: '#374151',
  border: '1px solid #d1d5db',
  borderRadius: '6px',
  padding: '6px 10px',
  cursor: 'pointer',
  fontSize: '12px',
  fontWeight: 'bold'
};
const delBtnStyle = { backgroundColor: '#fee2e2', color: '#dc2626', border: 'none', borderRadius: '6px', padding: '6px 10px', cursor: 'pointer' };
const tableStyle = { width: '100%', borderCollapse: 'collapse', textAlign: 'right', color: '#1f2937' };
const theadRowStyle = { borderBottom: '2px solid #eee', color: '#374151' };
const tbodyRowStyle = { borderBottom: '1px solid #f0f0f0' };
const cellStyle = { padding: '12px' };