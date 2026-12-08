import { useEffect, useState, useRef } from 'react';
import { supabase } from '../services/supabaseClient';
import { Building2, CheckCircle, AlertTriangle, Users, PlusCircle, Search, RefreshCw, Pencil } from 'lucide-react';

// تحويل تاريخ YYYY-MM-DD إلى رقم أيام دقيق بدون فرق ساعات أو مناطق زمنية
function dateStrToDayNumber(dateStr) {
  if (!dateStr) return null;
  const clean = String(dateStr).slice(0, 10);
  const parts = clean.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  const [year, month, day] = parts;
  return Math.floor(Date.UTC(year, month - 1, day) / (1000 * 60 * 60 * 24));
}

function getTodayDateStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// حساب الفرق الحقيقي بالأيام: موجب = متبقي، 0 = ينتهي اليوم، سالب = منتهي منذ X يوم
function getDaysDifference(endDateStr) {
  const endDay = dateStrToDayNumber(endDateStr);
  const todayDay = dateStrToDayNumber(getTodayDateStr());
  if (endDay === null || todayDay === null) return 0;
  return endDay - todayDay;
}

// دالة حساب تاريخ نهاية العقد تلقائياً بناءً على تاريخ البداية وعدد الأشهر
function calculateEndDate(startDateStr, months) {
  if (!startDateStr || !months) return '';
  const parts = String(startDateStr).slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return '';

  const [year, month, day] = parts;
  const totalMonths = (month - 1) + Number(months);
  const targetYear = year + Math.floor(totalMonths / 12);
  const targetMonthIndex = ((totalMonths % 12) + 12) % 12;

  const lastDayOfTargetMonth = new Date(Date.UTC(targetYear, targetMonthIndex + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, lastDayOfTargetMonth);

  const mm = String(targetMonthIndex + 1).padStart(2, '0');
  const dd = String(clampedDay).padStart(2, '0');
  return `${targetYear}-${mm}-${dd}`;
}

// استخراج أول رقم موجود في النص لترتيب العماير رقمياً بشكل صحيح (1، 2، 3، 4...)
function extractLeadingNumber(text) {
  const match = String(text || '').match(/\d+/);
  return match ? Number(match[0]) : Number.MAX_SAFE_INTEGER;
}

function comparePropertyNames(aName, bName) {
  const strA = String(aName || '').trim();
  const strB = String(bName || '').trim();
  const numA = extractLeadingNumber(strA);
  const numB = extractLeadingNumber(strB);

  if (numA !== Number.MAX_SAFE_INTEGER && numB !== Number.MAX_SAFE_INTEGER && numA !== numB) {
    return numA - numB;
  }
  return strA.localeCompare(strB, 'ar', { numeric: true, sensitivity: 'base' });
}

// أولوية ترتيب أنواع الوحدات داخل كل عمارة
const TYPE_ORDER = {
  'شقة': 1,
  'محل تجاري': 2,
  'غرفه': 3,
  'غرفة': 3,
};

// ترتيب الوحدات: العمارة رقمياً -> ثم النوع -> ثم رقم الوحدة تصاعدياً
function sortUnitsSmartly(a, b) {
  const propA = a?.properties?.name || 'zzz';
  const propB = b?.properties?.name || 'zzz';
  const byProp = comparePropertyNames(propA, propB);
  if (byProp !== 0) return byProp;

  const typeRankA = TYPE_ORDER[String(a?.unit_type || '').trim()] ?? 99;
  const typeRankB = TYPE_ORDER[String(b?.unit_type || '').trim()] ?? 99;
  if (typeRankA !== typeRankB) return typeRankA - typeRankB;

  const rawA = String(a?.unit_number ?? '').trim();
  const rawB = String(b?.unit_number ?? '').trim();
  const numA = Number(rawA);
  const numB = Number(rawB);

  const isNumA = rawA !== '' && !Number.isNaN(numA);
  const isNumB = rawB !== '' && !Number.isNaN(numB);

  if (isNumA && isNumB && numA !== numB) {
    return numA - numB;
  }

  return rawA.localeCompare(rawB, 'ar', { numeric: true, sensitivity: 'base' });
}

export default function Dashboard({ isAdmin = false }) {
  const [properties, setProperties] = useState([]);
  const [units, setUnits] = useState([]);
  const [contracts, setContracts] = useState([]);
  const [errorMsg, setErrorMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // حالات البحث والفلترة عن الشقق والمحلات
  const [searchUnitNumber, setSearchUnitNumber] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [propertyFilter, setPropertyFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');

  // تنبيه قرب انتهاء العقود
  const [showExpiryAlert, setShowExpiryAlert] = useState(true);
  const notifiedContractsRef = useRef(new Set());

  // الوحدة المختارة بالضغط عليها من البطاقات
  const [selectedUnitId, setSelectedUnitId] = useState(null);
  const contractFormRef = useRef(null);
  const renewFormRef = useRef(null);
  const editFormRef = useRef(null);

  // حقول إضافة عقد ومستأجر
  const [propertyId, setPropertyId] = useState('');
  const [unitNumber, setUnitNumber] = useState('');
  const [unitType, setUnitType] = useState('شقة');
  const [tenantName, setTenantName] = useState('');
  const [tenantIdNumber, setTenantIdNumber] = useState('');
  const [tenantPhone, setTenantPhone] = useState('');
  const [rentAmount, setRentAmount] = useState('');
  const [durationMonths, setDurationMonths] = useState('12');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // حالات نافذة تجديد العقد
  const [renewContract, setRenewContract] = useState(null);
  const [renewDuration, setRenewDuration] = useState('12');
  const [renewStartDate, setRenewStartDate] = useState('');
  const [renewEndDate, setRenewEndDate] = useState('');
  const [renewRentAmount, setRenewRentAmount] = useState('');

  // حالات نافذة تعديل العقد الحالي
  const [editContract, setEditContract] = useState(null);
  const [editTenantName, setEditTenantName] = useState('');
  const [editTenantIdNumber, setEditTenantIdNumber] = useState('');
  const [editTenantPhone, setEditTenantPhone] = useState('');
  const [editRentAmount, setEditRentAmount] = useState('');
  const [editStartDate, setEditStartDate] = useState('');
  const [editEndDate, setEditEndDate] = useState('');

  function getUnitActiveContract(unitId) {
    const unitContracts = contracts.filter((c) => String(c.unit_id) === String(unitId));
    if (unitContracts.length === 0) return null;
    return [...unitContracts].sort((a, b) => new Date(b.end_date) - new Date(a.end_date))[0];
  }

  function isUnitActuallyAvailable(unit) {
    if (!unit) return false;
    if (unit.status && unit.status !== 'متاحة' && unit.status !== 'مؤجرة') {
      return false;
    }

    const todayStr = getTodayDateStr();
    const hasActiveContract = contracts.some(
      (c) =>
        String(c.unit_id) === String(unit.id) &&
        c.status !== 'ملغي' &&
        String(c.end_date || '').slice(0, 10) >= todayStr
    );
    return !hasActiveContract;
  }

  function triggerBrowserExpiryAlerts(list) {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (!Array.isArray(list) || list.length === 0) return;

    const sendNow = () => {
      list.forEach((c) => {
        if (notifiedContractsRef.current.has(c.id)) return;
        notifiedContractsRef.current.add(c.id);

        const daysLeft = getDaysDifference(c.end_date);
        const unitLabel = `${c.units?.unit_type || 'شقة'} رقم ${c.units?.unit_number || '-'}`;
        const tenantLabel = c.tenants?.full_name || 'مستأجر';

        new Notification('تنبيه قرب انتهاء عقد إيجار', {
          body: `عقد ${tenantLabel} (${unitLabel}) ينتهي خلال ${daysLeft} يوم (${c.end_date}).`,
        });
      });
    };

    if (Notification.permission === 'granted') {
      sendNow();
    } else if (Notification.permission !== 'denied') {
      Notification.requestPermission().then((perm) => {
        if (perm === 'granted') sendNow();
      });
    }
  }

  async function loadData() {
    setErrorMsg('');

    const { data: propsData, error: propsErr } = await supabase
      .from('properties')
      .select('id, name')
      .order('name', { ascending: true });

    if (propsErr) {
      setErrorMsg('خطأ في قراءة العقارات: ' + propsErr.message);
      return;
    }

    const { data: unitsData, error: uErr } = await supabase
      .from('units')
      .select('*, properties(name)')
      .order('unit_number', { ascending: true });

    if (uErr) {
      setErrorMsg('خطأ في قراءة الوحدات: ' + uErr.message);
      return;
    }

    const { data: contractsData, error: cErr } = await supabase
      .from('contracts')
      .select('*, units(unit_number, unit_type, shop_name, properties(name)), tenants(full_name, phone, id_number)')
      .order('end_date', { ascending: true });

    if (cErr) {
      setErrorMsg('خطأ في قراءة العقود: ' + cErr.message);
      return;
    }

    const todayStr = getTodayDateStr();

    const expiredActiveContracts = (contractsData || []).filter(
      (c) => c.status === 'ساري' && c.end_date && String(c.end_date).slice(0, 10) < todayStr
    );
    if (expiredActiveContracts.length > 0) {
      await Promise.all(
        expiredActiveContracts.map((c) =>
          supabase.from('contracts').update({ status: 'منتهي' }).eq('id', c.id)
        )
      );
    }

    const expiredRentedUnits = (unitsData || []).filter((u) => {
      if (u.status !== 'مؤجرة') return false;
      const stillHasActive = (contractsData || []).some(
        (c) =>
          String(c.unit_id) === String(u.id) &&
          c.status !== 'ملغي' &&
          String(c.end_date || '').slice(0, 10) >= todayStr
      );
      return !stillHasActive;
    });

    let finalUnits = unitsData || [];
    let finalContracts = contractsData || [];

    if (expiredRentedUnits.length > 0) {
      await Promise.all(
        expiredRentedUnits.map((u) =>
          supabase.from('units').update({ status: 'متاحة' }).eq('id', u.id)
        )
      );
      const { data: refreshedUnits } = await supabase
        .from('units')
        .select('*, properties(name)')
        .order('unit_number', { ascending: true });
      if (refreshedUnits) finalUnits = refreshedUnits;
    }

    if (expiredActiveContracts.length > 0) {
      const { data: refreshedContracts } = await supabase
        .from('contracts')
        .select('*, units(unit_number, unit_type, shop_name, properties(name)), tenants(full_name, phone, id_number)')
        .order('end_date', { ascending: true });
      if (refreshedContracts) finalContracts = refreshedContracts;
    }

    const sortedUnits = [...finalUnits].sort((a, b) => {
      const bySmart = sortUnitsSmartly(a, b);
      if (bySmart !== 0) return bySmart;
      return Number(a.id || 0) - Number(b.id || 0);
    });

    const sortedProps = [...(propsData || [])].sort((a, b) => comparePropertyNames(a.name, b.name));

    setProperties(sortedProps);
    if (sortedProps.length > 0 && !propertyId) {
      const propWithUnits = sortedProps.find((p) =>
        sortedUnits.some((u) => String(u.property_id) === String(p.id))
      );
      setPropertyId(String((propWithUnits || sortedProps[0]).id));
    }
    setUnits(sortedUnits);
    setContracts(finalContracts);
  }

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (contracts.length === 0) return;
    const soon = contracts.filter((c) => {
      if (c.status === 'ملغي') return false;
      const diff = getDaysDifference(c.end_date);
      return diff >= 0 && diff <= 30;
    });
    if (soon.length > 0) {
      setShowExpiryAlert(true);
      triggerBrowserExpiryAlerts(soon);
    }
  }, [contracts]);

  useEffect(() => {
    if (!isAdmin) {
      setEditContract(null);
      setRenewContract(null);
    }
  }, [isAdmin]);

  function handleDurationChange(e) {
    const selectedMonths = e.target.value;
    setDurationMonths(selectedMonths);
    if (startDate && selectedMonths) {
      setEndDate(calculateEndDate(startDate, selectedMonths));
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

  function handleSelectUnit(unit) {
    const lockedType = unit.unit_type || 'شقة';
    setSelectedUnitId(unit.id);
    if (unit.property_id) {
      setPropertyId(String(unit.property_id));
    }
    setUnitNumber(String(unit.unit_number));
    setUnitType(lockedType);

    contractFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function clearSelectedUnit() {
    setSelectedUnitId(null);
    setUnitNumber('');
    setUnitType('شقة');
  }

  async function handleAddContract(e) {
    e.preventDefault();
    if (isSubmitting) return;
    if (!propertyId) return alert('الرجاء اختيار العمارة / العقار أولاً');

    const cleanUnitNum = String(unitNumber).trim();
    if (!cleanUnitNum) return alert('الرجاء إدخال أو اختيار رقم الشقة أو المحل');

    const matchingUnit = selectedUnitId
      ? units.find((u) => String(u.id) === String(selectedUnitId))
      : units.find(
          (u) =>
            String(u.unit_number).trim() === cleanUnitNum &&
            (!propertyId || String(u.property_id) === String(propertyId))
        );

    if (!matchingUnit) {
      alert(
        `لا يمكن إضافة مستأجر جديد! الوحدة رقم (${cleanUnitNum}) غير مضافة في قسم "الشقق والمحلات". أضفها أولاً من تبويب الشقق والمحلات ثم أعد المحاولة.`
      );
      return;
    }

    const fixedUnitType = matchingUnit.unit_type || unitType || 'شقة';

    const existingContract = getUnitActiveContract(matchingUnit.id);
    const todayStr = getTodayDateStr();
    const hasActiveContract =
      existingContract &&
      existingContract.status !== 'ملغي' &&
      String(existingContract.end_date || '').slice(0, 10) >= todayStr;

    if (hasActiveContract) {
      alert(
        `لا يمكن تكرار العقد! الوحدة (${fixedUnitType} رقم ${matchingUnit.unit_number}) مؤجرة ومكتملة البيانات للمستأجر (${existingContract.tenants?.full_name || '-'}) حتى تاريخ (${existingContract.end_date}).`
      );
      return;
    }

    const computedEndDate = endDate || calculateEndDate(startDate, durationMonths);
    if (!startDate || !computedEndDate) {
      return alert('الرجاء تحديد تاريخ بداية العقد ومدة الإيجار.');
    }

    setIsSubmitting(true);
    try {
      const { error: updateErr } = await supabase
        .from('units')
        .update({
          status: 'مؤجرة',
        })
        .eq('id', matchingUnit.id);
      if (updateErr) throw updateErr;

      const { data: tenantData, error: tErr } = await supabase
        .from('tenants')
        .insert([{
          full_name: tenantName.trim(),
          id_number: tenantIdNumber.trim() || null,
          phone: tenantPhone.trim()
        }])
        .select()
        .single();
      if (tErr) throw tErr;

      const { error: cErr } = await supabase
        .from('contracts')
        .insert([{
          unit_id: matchingUnit.id,
          tenant_id: tenantData.id,
          start_date: startDate,
          end_date: computedEndDate,
          rent_amount: Number(rentAmount),
          status: 'ساري'
        }]);
      if (cErr) throw cErr;

      setSelectedUnitId(null);
      setUnitNumber('');
      setUnitType('شقة');
      setTenantName('');
      setTenantIdNumber('');
      setTenantPhone('');
      setRentAmount('');
      setDurationMonths('12');
      setStartDate('');
      setEndDate('');
      await loadData();
      alert(`تم تسجيل العقد للوحدة (${fixedUnitType} رقم ${matchingUnit.unit_number}) بنجاح!`);
    } catch (err) {
      alert('حدث خطأ: ' + err.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleOpenEdit(contract) {
    if (!isAdmin) {
      return alert('صلاحية التعديل متاحة للمدير فقط.');
    }
    setRenewContract(null);
    setEditContract(contract);
    setEditTenantName(contract.tenants?.full_name || '');
    setEditTenantIdNumber(contract.tenants?.id_number || '');
    setEditTenantPhone(contract.tenants?.phone || '');
    setEditRentAmount(String(contract.rent_amount ?? ''));
    setEditStartDate(contract.start_date || '');
    setEditEndDate(contract.end_date || '');

    setTimeout(() => {
      editFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 50);
  }

  async function handleConfirmEdit(e) {
    e.preventDefault();
    if (!isAdmin || !editContract || isSubmitting) return;

    setIsSubmitting(true);
    try {
      if (editContract.tenant_id) {
        const { error: tErr } = await supabase
          .from('tenants')
          .update({
            full_name: editTenantName.trim(),
            id_number: editTenantIdNumber.trim() || null,
            phone: editTenantPhone.trim()
          })
          .eq('id', editContract.tenant_id);
        if (tErr) throw tErr;
      }

      const todayStr = getTodayDateStr();
      const newStatus = String(editEndDate || '').slice(0, 10) >= todayStr ? 'ساري' : 'منتهي';

      const { error: cErr } = await supabase
        .from('contracts')
        .update({
          start_date: editStartDate,
          end_date: editEndDate,
          rent_amount: Number(editRentAmount),
          status: newStatus
        })
        .eq('id', editContract.id);
      if (cErr) throw cErr;

      if (editContract.unit_id) {
        const unitNewStatus = newStatus === 'ساري' ? 'مؤجرة' : 'متاحة';
        const { error: uErr } = await supabase
          .from('units')
          .update({ status: unitNewStatus })
          .eq('id', editContract.unit_id);
        if (uErr) throw uErr;
      }

      setEditContract(null);
      await loadData();
      alert('تم تحديث بيانات العقد بنجاح!');
    } catch (err) {
      alert('حدث خطأ أثناء التعديل: ' + err.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleOpenRenew(contract) {
    if (!isAdmin) {
      return alert('صلاحية تجديد العقود متاحة للمدير فقط.');
    }
    const daysLeft = getDaysDifference(contract.end_date);
    if (daysLeft > 60) {
      const ok = window.confirm(
        `تنبيه: هذا العقد ما زال سارياً وباقي على انتهائه (${daysLeft} يوم).\nإذا كنت تريد تصحيح بيانات العقد الحالي استخدم زر "تعديل" بدلاً من إضافة أيام تجديد جديدة.\nهل تريد المتابعة وإضافة فترة تجديد جديدة تبدأ من ${contract.end_date}؟`
      );
      if (!ok) return;
    }

    setEditContract(null);
    const defaultStart = contract.end_date || '';
    const defaultDuration = '12';
    setRenewContract(contract);
    setRenewDuration(defaultDuration);
    setRenewStartDate(defaultStart);
    setRenewEndDate(calculateEndDate(defaultStart, defaultDuration));
    setRenewRentAmount(String(contract.rent_amount ?? ''));

    setTimeout(() => {
      renewFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 50);
  }

  function handleRenewDurationChange(e) {
    const months = e.target.value;
    setRenewDuration(months);
    if (renewStartDate && months) {
      setRenewEndDate(calculateEndDate(renewStartDate, months));
    }
  }

  function handleRenewStartChange(e) {
    const newStart = e.target.value;
    setRenewStartDate(newStart);
    if (newStart && renewDuration) {
      setRenewEndDate(calculateEndDate(newStart, renewDuration));
    }
  }

  async function handleConfirmRenew(e) {
    e.preventDefault();
    if (!isAdmin || !renewContract || isSubmitting) return;

    setIsSubmitting(true);
    try {
      const { error: cErr } = await supabase
        .from('contracts')
        .update({
          start_date: renewStartDate,
          end_date: renewEndDate,
          rent_amount: Number(renewRentAmount),
          status: 'ساري'
        })
        .eq('id', renewContract.id);
      if (cErr) throw cErr;

      if (renewContract.unit_id) {
        const { error: uErr } = await supabase
          .from('units')
          .update({ status: 'مؤجرة' })
          .eq('id', renewContract.unit_id);
        if (uErr) throw uErr;
      }

      setRenewContract(null);
      await loadData();
      alert('تم تجديد العقد وتحديث التواريخ بنجاح!');
    } catch (err) {
      alert('حدث خطأ أثناء التجديد: ' + err.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  const todayStr = getTodayDateStr();
  const activeContracts = contracts.filter(c => String(c.end_date || '').slice(0, 10) >= todayStr);
  const expiringSoon = contracts.filter(c => {
    const diff = getDaysDifference(c.end_date);
    return diff >= 0 && diff <= 30;
  });
  const expiredContracts = contracts.filter(c => String(c.end_date || '').slice(0, 10) < todayStr);

  const availableUnitsCount = units.filter(u => isUnitActuallyAvailable(u)).length;
  const trimmedSearch = searchUnitNumber.trim().toLowerCase();

  const filteredUnits = units.filter(u => {
    const isAvailable = isUnitActuallyAvailable(u);
    if (statusFilter === 'available' && !isAvailable) return false;
    if (statusFilter === 'unavailable' && isAvailable) return false;
    if (propertyFilter !== 'all' && String(u.property_id || '') !== String(propertyFilter)) return false;
    if (typeFilter !== 'all' && String(u.unit_type || '').trim() !== typeFilter) return false;
    if (trimmedSearch) {
      const matchNum = String(u.unit_number || '').trim().toLowerCase() === trimmedSearch;
      const matchShop = String(u.shop_name || '').trim().toLowerCase().includes(trimmedSearch);
      if (!matchNum && !matchShop) return false;
    }
    return true;
  });

  const exactMatchedUnits = trimmedSearch
    ? units.filter(u => {
        const matchNum = String(u.unit_number || '').trim().toLowerCase() === trimmedSearch;
        const matchShop = String(u.shop_name || '').trim().toLowerCase().includes(trimmedSearch);
        return matchNum || matchShop;
      })
    : [];

  const groupedByProperty = filteredUnits.reduce((acc, unit) => {
    const propKey = unit.property_id ? String(unit.property_id) : 'unassigned';
    const propTitle = unit.properties?.name || 'وحدات غير مرتبطة بعمارة';
    if (!acc[propKey]) {
      acc[propKey] = { key: propKey, name: propTitle, items: [] };
    }
    acc[propKey].items.push(unit);
    return acc;
  }, {});

  const groupedPropertiesList = Object.values(groupedByProperty).sort((a, b) =>
    comparePropertyNames(a.name, b.name)
  );

  const selectedUnitObj = selectedUnitId
    ? units.find((u) => String(u.id) === String(selectedUnitId))
    : null;
  const effectiveSelectedType = selectedUnitObj?.unit_type || unitType || 'شقة';
  const isSelectionLocked = Boolean(selectedUnitObj);

  const lockedSelectStyle = {
    ...inputStyle,
    backgroundColor: isSelectionLocked ? '#f3f4f6' : '#ffffff',
    color: isSelectionLocked ? '#374151' : '#111827',
    fontWeight: isSelectionLocked ? 'bold' : 'normal',
    cursor: isSelectionLocked ? 'not-allowed' : 'pointer',
  };

  function renderUnitCard(u) {
    const isAvailable = isUnitActuallyAvailable(u);
    const isSelected = selectedUnitId === u.id;
    const unitContract = getUnitActiveContract(u.id);

    const typeBadgeColors = {
      'شقة': { bg: '#dbeafe', text: '#1e40af' },
      'محل تجاري': { bg: '#fef3c7', text: '#92400e' },
      'غرفه': { bg: '#ede9fe', text: '#5b21b6' },
      'غرفة': { bg: '#ede9fe', text: '#5b21b6' },
    };
    const badgeColor = typeBadgeColors[u.unit_type] || { bg: '#f3f4f6', text: '#374151' };

    return (
      <div
        key={u.id}
        onClick={() => handleSelectUnit(u)}
        title="اضغط لاختيار هذه الوحدة وتعبئة بيانات المستأجر والعقد"
        style={{
          border: isSelected
            ? '2px solid #1f4e3d'
            : `1.5px solid ${isAvailable ? '#86efac' : '#fca5a5'}`,
          backgroundColor: isSelected ? '#dcfce7' : isAvailable ? '#f0fdf4' : '#fef2f2',
          borderRadius: '10px',
          padding: '11px 12px',
          height: '134px',
          boxSizing: 'border-box',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          gap: '4px',
          cursor: 'pointer',
          overflow: 'hidden',
          transition: 'transform 0.1s ease, box-shadow 0.1s ease',
          boxShadow: isSelected ? '0 4px 10px rgba(31, 78, 61, 0.18)' : 'none'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
            <span
              style={{
                backgroundColor: badgeColor.bg,
                color: badgeColor.text,
                padding: '2px 7px',
                borderRadius: '6px',
                fontSize: '11px',
                fontWeight: 'bold',
                whiteSpace: 'nowrap'
              }}
            >
              {u.unit_type}
            </span>
            <span
              style={{
                fontWeight: 'bold',
                fontSize: '15px',
                color: '#111827',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis'
              }}
            >
              رقم {u.unit_number}
            </span>
          </div>

          <span
            style={{
              backgroundColor: isAvailable ? '#16a34a' : '#dc2626',
              color: '#ffffff',
              padding: '2px 8px',
              borderRadius: '20px',
              fontSize: '10px',
              fontWeight: 'bold',
              whiteSpace: 'nowrap'
            }}
          >
            {isAvailable ? 'متاح' : 'غير متاح'}
          </span>
        </div>

        <div style={{ fontSize: '11.5px', color: '#1f2937', lineHeight: 1.35, overflow: 'hidden' }}>
          {unitContract ? (
            <>
              <div style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                المستأجر: <strong>{unitContract.tenants?.full_name || '-'}</strong>
              </div>
              <div style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: '#374151' }}>
                <strong style={{ color: '#166534' }}>{Number(unitContract.rent_amount || 0).toLocaleString()} ر.س</strong>
                {' • '}
                <span dir="ltr">{unitContract.end_date}</span>
              </div>
            </>
          ) : u.shop_name ? (
            <div style={{ color: '#92400e', fontWeight: 'bold', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              المحل: {u.shop_name}
            </div>
          ) : !isAvailable ? (
            <div style={{ color: '#991b1b', fontWeight: 'bold', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              غير مسجل له مستأجر
            </div>
          ) : (
            <div style={{ color: '#6b7280', fontSize: '11px' }}>
              وحدة جاهزة للتأجير
            </div>
          )}
        </div>

        <div
          style={{
            fontSize: '11.5px',
            color: unitContract ? '#1f4e3d' : isAvailable ? '#15803d' : '#991b1b',
            fontWeight: 'bold',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis'
          }}
        >
          {isSelected
            ? '✓ تم اختيارها بالأسفل'
            : unitContract
              ? '✓ مكتمل'
              : 'اضغط لتعبئة العقد والمستأجر ←'}
        </div>
      </div>
    );
  }

  return (
    <div>
      {errorMsg && (
        <div style={{ background: '#fee2e2', color: '#b91c1c', padding: '12px', borderRadius: '8px', marginBottom: '15px' }}>
          {errorMsg}
        </div>
      )}

      {/* تنبيه قرب انتهاء العقود */}
      {showExpiryAlert && expiringSoon.length > 0 && (
        <div
          style={{
            backgroundColor: '#fffbeb',
            border: '1.5px solid #f59e0b',
            borderRadius: '12px',
            padding: '14px 18px',
            marginBottom: '20px',
            color: '#78350f',
            boxShadow: '0 2px 8px rgba(245, 158, 11, 0.12)',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '10px',
              flexWrap: 'wrap',
              marginBottom: '10px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 'bold', fontSize: '15px' }}>
              <AlertTriangle size={20} color="#d97706" />
              <span>تنبيه: يوجد ({expiringSoon.length}) عقد ينتهي خلال 30 يوماً أو أقل</span>
            </div>

            <button
              type="button"
              onClick={() => setShowExpiryAlert(false)}
              style={{
                backgroundColor: '#fef3c7',
                color: '#92400e',
                border: '1px solid #fcd34d',
                borderRadius: '6px',
                padding: '4px 10px',
                cursor: 'pointer',
                fontWeight: 'bold',
                fontSize: '12px',
              }}
            >
              إخفاء التنبيه
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {expiringSoon.map((c) => {
              const daysLeft = getDaysDifference(c.end_date);
              return (
                <div
                  key={c.id}
                  style={{
                    backgroundColor: '#ffffff',
                    border: '1px solid #fde68a',
                    borderRadius: '8px',
                    padding: '10px 12px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '8px',
                    fontSize: '13px',
                  }}
                >
                  <div>
                    <strong>{c.tenants?.full_name || 'مستأجر'}</strong> —{' '}
                    <span>
                      {c.units?.unit_type || 'شقة'} رقم {c.units?.unit_number} ({c.units?.properties?.name || '-'})
                    </span>{' '}
                    — ينتهي في <strong>{c.end_date}</strong> (
                    <span style={{ color: '#b45309', fontWeight: 'bold' }}>باقي {daysLeft} يوم</span>)
                  </div>

                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => handleOpenRenew(c)}
                      style={{
                        backgroundColor: '#d97706',
                        color: '#ffffff',
                        border: 'none',
                        borderRadius: '6px',
                        padding: '6px 12px',
                        cursor: 'pointer',
                        fontWeight: 'bold',
                        fontSize: '12px',
                      }}
                    >
                      تجديد الآن
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* البطاقات الإحصائية */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '15px', marginBottom: '25px' }}>
        <StatCard title="إجمالي الشقق والمحلات" value={units.length} icon={<Building2 color="#1f4e3d" />} />
        <StatCard title="وحدات متاحة" value={availableUnitsCount} icon={<CheckCircle color="#16a34a" />} color="#16a34a" />
        <StatCard title="عقود سارية" value={activeContracts.length} icon={<CheckCircle color="#1f4e3d" />} color="#1f4e3d" />
        <StatCard title="تنتهي خلال 30 يوم" value={expiringSoon.length} icon={<AlertTriangle color="#d97706" />} color="#d97706" />
        <StatCard title="عقود منتهية" value={expiredContracts.length} icon={<Users color="#dc2626" />} color="#dc2626" />
      </div>

      {/* قسم البحث وعرض حالة الشقق والمحلات مقسّمة حسب العمارة */}
      <div style={{ ...cardStyle, marginBottom: '20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '12px' }}>
          <div>
            <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px', color: '#1f2937' }}>
              <Search size={20} color="#1f4e3d" /> الاستعلام السريع وحالة الشقق والمحلات
            </h3>
            <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: '#6b7280' }}>
              مرتبة حسب كل عمارة، ثم الشقق والمحلات والغرف بالتسلسل الرقمي. اضغط على أي وحدة لتعبئة عقدها بالأسفل.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button type="button" onClick={() => setStatusFilter('all')} style={filterBtnStyle(statusFilter === 'all', '#1f4e3d')}>
              الكل ({units.length})
            </button>
            <button type="button" onClick={() => setStatusFilter('available')} style={filterBtnStyle(statusFilter === 'available', '#16a34a')}>
              متاح ({availableUnitsCount})
            </button>
            <button type="button" onClick={() => setStatusFilter('unavailable')} style={filterBtnStyle(statusFilter === 'unavailable', '#dc2626')}>
              غير متاح ({units.length - availableUnitsCount})
            </button>
          </div>
        </div>

        {/* أزرار التصفية حسب العمارة */}
        {properties.length > 0 && (
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '10px' }}>
            <button
              type="button"
              onClick={() => setPropertyFilter('all')}
              style={filterBtnStyle(propertyFilter === 'all', '#0f766e')}
            >
              كل العماير ({properties.length})
            </button>
            {properties.map((p) => {
              const countInProp = units.filter((u) => String(u.property_id) === String(p.id)).length;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPropertyFilter(String(p.id))}
                  style={filterBtnStyle(String(propertyFilter) === String(p.id), '#0f766e')}
                >
                  {p.name} ({countInProp})
                </button>
              );
            })}
          </div>
        )}

        {/* أزرار التصفية حسب النوع */}
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '15px' }}>
          <button type="button" onClick={() => setTypeFilter('all')} style={filterBtnStyle(typeFilter === 'all', '#374151')}>
            كل الأنواع
          </button>
          <button type="button" onClick={() => setTypeFilter('شقة')} style={filterBtnStyle(typeFilter === 'شقة', '#1d4ed8')}>
            الشقق ({units.filter(u => u.unit_type === 'شقة').length})
          </button>
          <button type="button" onClick={() => setTypeFilter('محل تجاري')} style={filterBtnStyle(typeFilter === 'محل تجاري', '#b45309')}>
            المحلات التجارية ({units.filter(u => u.unit_type === 'محل تجاري').length})
          </button>
          <button type="button" onClick={() => setTypeFilter('غرفه')} style={filterBtnStyle(typeFilter === 'غرفه', '#6d28d9')}>
            الغرف ({units.filter(u => u.unit_type === 'غرفه' || u.unit_type === 'غرفة').length})
          </button>
        </div>

        {/* خانة البحث برقم الشقة أو المحل */}
        <div style={{ display: 'flex', gap: '10px', marginBottom: '18px', flexWrap: 'wrap' }}>
          <input
            type="text"
            value={searchUnitNumber}
            onChange={(e) => setSearchUnitNumber(e.target.value)}
            placeholder="اكتب رقم الوحدة أو اسم المحل للتحقق (مثال: 3)..."
            style={{ ...inputStyle, maxWidth: '380px', fontSize: '15px' }}
          />
          {trimmedSearch && (
            <button
              type="button"
              onClick={() => setSearchUnitNumber('')}
              style={{ padding: '10px 16px', borderRadius: '8px', border: '1px solid #d1d5db', background: '#f9fafb', cursor: 'pointer', fontWeight: 'bold', color: '#374151' }}
            >
              مسح البحث
            </button>
          )}
        </div>

        {/* نتيجة البحث الفوري */}
        {trimmedSearch && (
          <div style={{ marginBottom: '16px' }}>
            {exactMatchedUnits.length === 0 ? (
              <div style={{ background: '#fee2e2', border: '1px solid #fca5a5', color: '#991b1b', padding: '14px 16px', borderRadius: '10px', fontWeight: 'bold' }}>
                غير متاح — ({searchUnitNumber.trim()}) غير مسجل في قائمة الشقق والمحلات.
              </div>
            ) : (
              <div style={{ background: '#f8fafc', border: '1px solid #cbd5e1', padding: '12px 16px', borderRadius: '10px', color: '#1e293b', fontWeight: 'bold' }}>
                تم العثور على ({exactMatchedUnits.length}) وحدة مطابقة لـ ({searchUnitNumber.trim()}):
              </div>
            )}
          </div>
        )}

        {/* عرض كل عمارة في صندوق مستقل ومنظم */}
        {groupedPropertiesList.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            {groupedPropertiesList.map((group) => {
              const availableInGroup = group.items.filter(u => isUnitActuallyAvailable(u)).length;
              return (
                <div
                  key={group.key}
                  style={{
                    border: '1.5px solid #e5e7eb',
                    borderRadius: '12px',
                    padding: '16px',
                    backgroundColor: '#fafafa',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '8px',
                      marginBottom: '14px',
                      paddingBottom: '10px',
                      borderBottom: '1.5px solid #e5e7eb',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 'bold', fontSize: '17px', color: '#1f4e3d' }}>
                      <Building2 size={20} color="#1f4e3d" />
                      <span>{group.name}</span>
                    </div>

                    <div style={{ display: 'flex', gap: '8px', fontSize: '12px', fontWeight: 'bold' }}>
                      <span style={{ background: '#e5e7eb', color: '#374151', padding: '4px 10px', borderRadius: '20px' }}>
                        الإجمالي: {group.items.length}
                      </span>
                      <span style={{ background: '#dcfce7', color: '#166534', padding: '4px 10px', borderRadius: '20px' }}>
                        متاح: {availableInGroup}
                      </span>
                      <span style={{ background: '#fee2e2', color: '#991b1b', padding: '4px 10px', borderRadius: '20px' }}>
                        مؤجر: {group.items.length - availableInGroup}
                      </span>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '12px', alignItems: 'stretch' }}>
                    {group.items.map((u) => renderUnitCard(u))}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          !trimmedSearch && (
            <div style={{ textAlign: 'center', padding: '20px', color: '#6b7280' }}>
              لا توجد وحدات مطابقة للتصفية الحالية.
            </div>
          )
        )}
      </div>

      {/* نموذج إضافة مستأجر وعقد */}
      <div ref={contractFormRef} style={cardStyle}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '14px' }}>
          <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px', color: '#1f2937' }}>
            <PlusCircle size={20} color="#1f4e3d" /> إضافة مستأجر وعقد جديد
          </h3>

          {selectedUnitObj && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', background: '#dcfce7', color: '#166534', padding: '6px 12px', borderRadius: '8px', fontSize: '13px', fontWeight: 'bold' }}>
              <span>
                محدد: {selectedUnitObj.properties?.name || '-'} — {effectiveSelectedType} رقم {selectedUnitObj.unit_number}
              </span>
              <button
                type="button"
                onClick={clearSelectedUnit}
                style={{ background: '#166534', color: 'white', border: 'none', borderRadius: '6px', padding: '3px 8px', cursor: 'pointer', fontSize: '12px' }}
              >
                إلغاء التحديد
              </button>
            </div>
          )}
        </div>

        <form onSubmit={handleAddContract} style={formGridStyle}>
          <div>
            <label style={labelStyle}>العمارة / العقار:</label>
            <select
              required
              disabled={isSelectionLocked}
              value={propertyId}
              onChange={(e) => {
                if (isSelectionLocked) return;
                setPropertyId(e.target.value);
                setUnitNumber('');
                setSelectedUnitId(null);
                setUnitType('شقة');
              }}
              title={isSelectionLocked ? 'العمارة مثبتة حسب الوحدة المختارة' : 'اختر العمارة'}
              style={lockedSelectStyle}
            >
              <option value="">-- اختر العمارة / العقار --</option>
              {properties.map(p => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label style={labelStyle}>رقم الوحدة:</label>
            <select
              required
              disabled={isSelectionLocked}
              value={selectedUnitId || ''}
              onChange={(e) => {
                if (isSelectionLocked) return;
                const chosenId = e.target.value;
                const found = units.find((u) => String(u.id) === String(chosenId));
                if (found) {
                  setSelectedUnitId(found.id);
                  setUnitNumber(String(found.unit_number));
                  setUnitType(found.unit_type || 'شقة');
                } else {
                  setSelectedUnitId(null);
                  setUnitNumber('');
                  setUnitType('شقة');
                }
              }}
              title={isSelectionLocked ? 'رقم الوحدة مثبت' : 'اختر الشقة أو المحل أو الغرفة'}
              style={lockedSelectStyle}
            >
              <option value="">-- اختر الوحدة --</option>
              {units
                .filter((u) => !propertyId || String(u.property_id) === String(propertyId))
                .map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.unit_type} رقم {u.unit_number}{u.shop_name ? ` (${u.shop_name})` : ''} — ({isUnitActuallyAvailable(u) ? 'متاحة' : 'غير متاحة'})
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label style={labelStyle}>نوع الوحدة:</label>
            <select
              value={effectiveSelectedType}
              disabled={isSelectionLocked}
              onChange={e => {
                if (!isSelectionLocked) setUnitType(e.target.value);
              }}
              title={isSelectionLocked ? 'نوع الوحدة ثابت حسب الوحدة المختارة' : 'نوع الوحدة'}
              style={lockedSelectStyle}
            >
              <option value="شقة">شقة</option>
              <option value="محل تجاري">محل تجاري</option>
              <option value="غرفه">غرفه</option>
            </select>
          </div>

          <div>
            <label style={labelStyle}>اسم المستأجر:</label>
            <input
              required
              placeholder="اسم المستأجر"
              value={tenantName}
              onChange={e => setTenantName(e.target.value)}
              style={inputStyle}
            />
          </div>

          <div>
            <label style={labelStyle}>رقم الهوية أو الإقامة:</label>
            <input
              type="text"
              placeholder="رقم الهوية أو الإقامة"
              value={tenantIdNumber}
              onChange={e => setTenantIdNumber(e.target.value)}
              style={inputStyle}
            />
          </div>

          <div>
            <label style={labelStyle}>رقم الجوال:</label>
            <input
              required
              placeholder="05xxxxxxxx"
              value={tenantPhone}
              onChange={e => setTenantPhone(e.target.value)}
              style={inputStyle}
            />
          </div>

          <div>
            <label style={labelStyle}>قيمة الإيجار:</label>
            <input
              required
              type="number"
              placeholder="قيمة الإيجار"
              value={rentAmount}
              onChange={e => setRentAmount(e.target.value)}
              style={inputStyle}
            />
          </div>

          <div>
            <label style={labelStyle}>مدة الإيجار:</label>
            <select value={durationMonths} onChange={handleDurationChange} style={inputStyle}>
              <option value="1">شهر واحد</option>
              <option value="3">3 أشهر</option>
              <option value="6">6 أشهر (نصف سنة)</option>
              <option value="12">سنة (12 شهر)</option>
              <option value="24">سنتان (24 شهر)</option>
              <option value="36">3 سنوات (36 شهر)</option>
            </select>
          </div>

          <div>
            <label style={labelStyle}>بداية العقد:</label>
            <input
              required
              type="date"
              value={startDate}
              onChange={handleStartDateChange}
              style={inputStyle}
            />
          </div>

          <div>
            <label style={labelStyle}>نهاية العقد (تلقائي):</label>
            <input
              required
              type="date"
              value={endDate}
              readOnly
              style={{ ...inputStyle, backgroundColor: '#f3f4f6', fontWeight: 'bold', color: '#1f4e3d' }}
            />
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
      </div>

      {/* نافذة تعديل العقد للمدير */}
      {isAdmin && editContract && (
        <div ref={editFormRef} style={{ ...cardStyle, marginTop: '20px', border: '2px solid #1d4ed8', backgroundColor: '#eff6ff' }}>
          <h3 style={{ marginTop: 0, color: '#1e3a8a', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Pencil size={18} /> تعديل بيانات العقد ({editContract.units?.unit_type} رقم {editContract.units?.unit_number})
          </h3>
          <form onSubmit={handleConfirmEdit} style={formGridStyle}>
            <div>
              <label style={labelStyle}>اسم المستأجر:</label>
              <input
                required
                placeholder="اسم المستأجر"
                value={editTenantName}
                onChange={e => setEditTenantName(e.target.value)}
                style={inputStyle}
              />
            </div>
            <div>
              <label style={labelStyle}>رقم الهوية أو الإقامة:</label>
              <input
                type="text"
                placeholder="رقم الهوية أو الإقامة"
                value={editTenantIdNumber}
                onChange={e => setEditTenantIdNumber(e.target.value)}
                style={inputStyle}
              />
            </div>
            <div>
              <label style={labelStyle}>رقم الجوال:</label>
              <input
                required
                placeholder="رقم الجوال"
                value={editTenantPhone}
                onChange={e => setEditTenantPhone(e.target.value)}
                style={inputStyle}
              />
            </div>
            <div>
              <label style={labelStyle}>قيمة الإيجار:</label>
              <input
                required
                type="number"
                placeholder="قيمة الإيجار"
                value={editRentAmount}
                onChange={e => setEditRentAmount(e.target.value)}
                style={inputStyle}
              />
            </div>
            <div>
              <label style={labelStyle}>بداية العقد:</label>
              <input
                required
                type="date"
                value={editStartDate}
                onChange={e => setEditStartDate(e.target.value)}
                style={inputStyle}
              />
            </div>
            <div>
              <label style={labelStyle}>نهاية العقد:</label>
              <input
                required
                type="date"
                value={editEndDate}
                onChange={e => setEditEndDate(e.target.value)}
                style={inputStyle}
              />
            </div>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-end' }}>
              <button type="submit" disabled={isSubmitting} style={{ ...btnStyle, flex: 1 }}>
                حفظ التعديل
              </button>
              <button
                type="button"
                onClick={() => setEditContract(null)}
                style={{ padding: '11px', borderRadius: '8px', border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer', fontWeight: 'bold' }}
              >
                إلغاء
              </button>
            </div>
          </form>
        </div>
      )}

      {/* نافذة تجديد العقد للمدير */}
      {isAdmin && renewContract && (
        <div ref={renewFormRef} style={{ ...cardStyle, marginTop: '20px', border: '2px solid #d97706', backgroundColor: '#fffbeb' }}>
          <h3 style={{ marginTop: 0, color: '#92400e', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <RefreshCw size={18} /> تجديد عقد ({renewContract.tenants?.full_name} — {renewContract.units?.unit_type} رقم {renewContract.units?.unit_number})
          </h3>
          <form onSubmit={handleConfirmRenew} style={formGridStyle}>
            <div>
              <label style={labelStyle}>مدة التجديد:</label>
              <select value={renewDuration} onChange={handleRenewDurationChange} style={inputStyle}>
                <option value="1">شهر واحد</option>
                <option value="3">3 أشهر</option>
                <option value="6">6 أشهر (نصف سنة)</option>
                <option value="12">سنة (12 شهر)</option>
                <option value="24">سنتان (24 شهر)</option>
              </select>
            </div>
            <div>
              <label style={labelStyle}>بداية التجديد:</label>
              <input required type="date" value={renewStartDate} onChange={handleRenewStartChange} style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>نهاية التجديد (تلقائي):</label>
              <input required type="date" value={renewEndDate} readOnly style={{ ...inputStyle, backgroundColor: '#f3f4f6', fontWeight: 'bold' }} />
            </div>
            <div>
              <label style={labelStyle}>قيمة الإيجار:</label>
              <input required type="number" value={renewRentAmount} onChange={e => setRenewRentAmount(e.target.value)} style={inputStyle} />
            </div>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-end' }}>
              <button type="submit" disabled={isSubmitting} style={{ ...btnStyle, backgroundColor: '#d97706', flex: 1 }}>
                تأكيد التجديد
              </button>
              <button
                type="button"
                onClick={() => setRenewContract(null)}
                style={{ padding: '11px', borderRadius: '8px', border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer', fontWeight: 'bold' }}
              >
                إلغاء
              </button>
            </div>
          </form>
        </div>
      )}

      {/* جدول سجل العقود وحالة الانتهاء */}
      <div style={{ ...cardStyle, marginTop: '20px', overflowX: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '14px' }}>
          <h3 style={{ margin: 0, color: '#1f2937' }}>
            سجل العقود وحالة الانتهاء ({contracts.length})
          </h3>
        </div>

        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'right', color: '#1f2937' }}>
          <thead>
            <tr style={{ borderBottom: '2px solid #e5e7eb', backgroundColor: '#f9fafb', color: '#374151', fontSize: '13px' }}>
              <th style={{ padding: '12px', whiteSpace: 'nowrap' }}>الوحدة والعقار</th>
              <th style={{ padding: '12px', whiteSpace: 'nowrap' }}>المستأجر والتواصل</th>
              <th style={{ padding: '12px', whiteSpace: 'nowrap' }}>الإيجار</th>
              <th style={{ padding: '12px', whiteSpace: 'nowrap' }}>فترة العقد</th>
              <th style={{ padding: '12px', whiteSpace: 'nowrap' }}>الحالة</th>
              <th style={{ padding: '12px', whiteSpace: 'nowrap' }}>إجراء</th>
            </tr>
          </thead>
          <tbody>
            {contracts.map((c) => {
              const daysLeft = getDaysDifference(c.end_date);
              const isExpired = daysLeft < 0;
              const isSoon = daysLeft >= 0 && daysLeft <= 30;

              return (
                <tr key={c.id} style={{ borderBottom: '1px solid #f0f0f0', fontSize: '14px' }}>
                  <td style={{ padding: '12px', whiteSpace: 'nowrap' }}>
                    <div style={{ fontWeight: 'bold', color: '#111827' }}>
                      {c.units?.unit_type || 'شقة'} رقم {c.units?.unit_number || '-'}
                      {c.units?.shop_name ? ` (${c.units.shop_name})` : ''}
                    </div>
                    <div style={{ fontSize: '12px', color: '#6b7280', marginTop: '2px' }}>
                      {c.units?.properties?.name || '-'}
                    </div>
                  </td>

                  <td style={{ padding: '12px', whiteSpace: 'nowrap' }}>
                    <div style={{ fontWeight: 'bold', color: '#111827' }}>
                      {c.tenants?.full_name || '-'}
                    </div>
                    <div style={{ fontSize: '12px', color: '#6b7280', marginTop: '2px' }}>
                      {c.tenants?.phone || '-'}
                      {c.tenants?.id_number ? ` • هوية: ${c.tenants.id_number}` : ''}
                    </div>
                  </td>

                  <td style={{ padding: '12px', color: '#166534', fontWeight: 'bold', whiteSpace: 'nowrap' }}>
                    {Number(c.rent_amount || 0).toLocaleString()} ر.س
                  </td>

                  <td style={{ padding: '12px', fontSize: '13px', whiteSpace: 'nowrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', whiteSpace: 'nowrap' }}>
                      <span>من:</span>
                      <strong dir="ltr" style={{ whiteSpace: 'nowrap' }}>{c.start_date}</strong>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '3px', whiteSpace: 'nowrap' }}>
                      <span>إلى:</span>
                      <strong dir="ltr" style={{ whiteSpace: 'nowrap' }}>{c.end_date}</strong>
                    </div>
                  </td>

                  <td style={{ padding: '12px', whiteSpace: 'nowrap' }}>
                    {isExpired ? (
                      <span style={{ background: '#fee2e2', color: '#dc2626', padding: '4px 10px', borderRadius: '20px', fontSize: '12px', fontWeight: 'bold' }}>
                        منتهي (منذ {Math.abs(daysLeft)} يوم)
                      </span>
                    ) : isSoon ? (
                      <span style={{ background: '#fef3c7', color: '#d97706', padding: '4px 10px', borderRadius: '20px', fontSize: '12px', fontWeight: 'bold' }}>
                        {daysLeft === 0 ? 'ينتهي اليوم' : `ينتهي خلال ${daysLeft} يوم`}
                      </span>
                    ) : (
                      <span style={{ background: '#dcfce7', color: '#16a34a', padding: '4px 10px', borderRadius: '20px', fontSize: '12px', fontWeight: 'bold' }}>
                        ساري ({daysLeft} يوم)
                      </span>
                    )}
                  </td>

                  <td style={{ padding: '12px', whiteSpace: 'nowrap' }}>
                    {isAdmin ? (
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(c)}
                          style={{ background: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe', borderRadius: '6px', padding: '6px 10px', cursor: 'pointer', fontSize: '12px', fontWeight: 'bold' }}
                        >
                          تعديل
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenRenew(c)}
                          style={{ background: '#fef3c7', color: '#b45309', border: '1px solid #fde68a', borderRadius: '6px', padding: '6px 10px', cursor: 'pointer', fontSize: '12px', fontWeight: 'bold' }}
                        >
                          تجديد
                        </button>
                      </div>
                    ) : (
                      <span style={{ fontSize: '12px', color: '#6b7280', fontWeight: 'bold' }}>إضافة فقط</span>
                    )}
                  </td>
                </tr>
              );
            })}

            {contracts.length === 0 && (
              <tr>
                <td colSpan={6} style={{ padding: '24px', textAlign: 'center', color: '#6b7280' }}>
                  لا توجد عقود مسجلة حالياً؛ أضف أول عقد من النموذج بالأعلى.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function StatCard({ title, value, icon, color = '#1f2937' }) {
  return (
    <div style={{ background: 'white', padding: '18px', borderRadius: '12px', boxShadow: '0 2px 6px rgba(0,0,0,0.05)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
      <div>
        <div style={{ fontSize: '13px', color: '#6b7280', marginBottom: '6px' }}>{title}</div>
        <div style={{ fontSize: '24px', fontWeight: 'bold', color }}>{value}</div>
      </div>
      <div style={{ background: '#f3f4f6', padding: '12px', borderRadius: '10px' }}>{icon}</div>
    </div>
  );
}

const filterBtnStyle = (active, activeColor) => ({
  padding: '8px 14px',
  borderRadius: '8px',
  border: active ? `1.5px solid ${activeColor}` : '1px solid #d1d5db',
  backgroundColor: active ? activeColor : '#ffffff',
  color: active ? '#ffffff' : '#374151',
  fontWeight: 'bold',
  fontSize: '13px',
  cursor: 'pointer'
});

const cardStyle = { background: 'white', padding: '20px', borderRadius: '12px', boxShadow: '0 2px 6px rgba(0,0,0,0.05)', color: '#1f2937' };
const formGridStyle = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '14px', alignItems: 'end' };
const inputStyle = { padding: '10px', borderRadius: '8px', border: '1px solid #d1d5db', width: '100%', boxSizing: 'border-box', backgroundColor: '#ffffff', color: '#111827' };
const labelStyle = { display: 'block', fontSize: '12px', fontWeight: 'bold', color: '#374151', marginBottom: '5px' };
const btnStyle = { backgroundColor: '#1f4e3d', color: 'white', border: 'none', borderRadius: '8px', padding: '11px', cursor: 'pointer', fontWeight: 'bold' };