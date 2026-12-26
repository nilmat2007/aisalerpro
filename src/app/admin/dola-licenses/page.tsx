'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  showConfirm,
  showConfirmDelete,
  showError,
  showLoading,
  showSuccess,
  closeLoading,
} from '@/lib/swal';
import { LoadingSpinner, EmptyState } from '@/components/AdminUI';

interface DolaLicenseRow {
  id: string;
  license_key: string;
  customer_name: string;
  contact_line: string;
  user_email?: string;
  order_id?: string | null;
  plan: string;
  status: string;
  hwid: string;
  expires_at: string | null;
  last_seen_at: string | null;
  app_version: string;
  note: string;
  created_at: string;
  hwid_reset_count?: number;
  ai_used_today?: number;
  ai_tokens_today?: number;
  ai_daily_limit?: number;
}

interface DolaStats {
  total: number;
  active: number;
  bound: number;
  banned: number;
  requestsToday: number;
  tokensToday: number;
  lifetimeDailyQuota: number;
  usageDate: string;
}

interface DolaReleaseRow {
  id: string;
  version: string;
  download_url: string;
  changelog: string;
  sha256?: string;
  force_update: boolean;
  published_at: string;
}

export default function AdminDolaLicensesPage() {
  const [activeTab, setActiveTab] = useState<'licenses' | 'releases' | 'usage'>('licenses');
  const [loading, setLoading] = useState(true);
  const [licenses, setLicenses] = useState<DolaLicenseRow[]>([]);
  const [stats, setStats] = useState<DolaStats>({
    total: 0,
    active: 0,
    bound: 0,
    banned: 0,
    requestsToday: 0,
    tokensToday: 0,
    lifetimeDailyQuota: 15,
    usageDate: '',
  });
  const [releases, setReleases] = useState<DolaReleaseRow[]>([]);

  // Quota editor
  const [quotaInput, setQuotaInput] = useState('15');
  const [savingQuota, setSavingQuota] = useState(false);

  // Create key form
  const [createForm, setCreateForm] = useState({
    customerName: '',
    contactLine: '',
    plan: 'lifetime',
    quantity: 1,
    note: '',
  });
  const [generatedKeys, setGeneratedKeys] = useState<string[]>([]);

  // Filter/search
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'bound' | 'banned'>('all');

  // Release form
  const [releaseForm, setReleaseForm] = useState({
    version: '1.0.0',
    downloadUrl: '',
    sha256: '',
    changelog: '',
    forceUpdate: false,
  });

  const fetchAll = async () => {
    try {
      const [licRes, relRes] = await Promise.all([
        fetch('/api/admin/dola-licenses', { cache: 'no-store' }),
        fetch('/api/admin/dola-releases', { cache: 'no-store' }),
      ]);
      const licData = await licRes.json();
      const relData = await relRes.json();

      if (licRes.ok) {
        setLicenses(licData.licenses || []);
        if (licData.stats) {
          setStats(licData.stats);
          setQuotaInput(String(licData.stats.lifetimeDailyQuota ?? 15));
        }
      }
      if (relRes.ok) {
        const rels: DolaReleaseRow[] = relData.releases || [];
        setReleases(rels);
        if (rels[0]) {
          setReleaseForm((prev) =>
            prev.downloadUrl
              ? prev
              : {
                  version: rels[0].version || '1.0.0',
                  downloadUrl: rels[0].download_url || '',
                  sha256: rels[0].sha256 || '',
                  changelog: rels[0].changelog || '',
                  forceUpdate: Boolean(rels[0].force_update),
                }
          );
        }
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
  }, []);

  const filteredLicenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return licenses.filter((row) => {
      if (statusFilter === 'active' && row.status !== 'active') return false;
      if (statusFilter === 'banned' && row.status === 'active') return false;
      if (statusFilter === 'bound' && !row.hwid) return false;
      if (!q) return true;
      return (
        row.license_key.toLowerCase().includes(q) ||
        (row.customer_name || '').toLowerCase().includes(q) ||
        (row.contact_line || '').toLowerCase().includes(q) ||
        (row.user_email || '').toLowerCase().includes(q) ||
        (row.hwid || '').toLowerCase().includes(q) ||
        (row.note || '').toLowerCase().includes(q)
      );
    });
  }, [licenses, searchQuery, statusFilter]);

  const usageRows = useMemo(() => {
    return [...licenses].sort((a, b) => (b.ai_used_today || 0) - (a.ai_used_today || 0));
  }, [licenses]);

  const handleCopy = async (text: string, label = 'คัดลอกแล้ว') => {
    try {
      await navigator.clipboard.writeText(text);
      await showSuccess(label);
    } catch {
      await showError('คัดลอกไม่สำเร็จ', 'เบราว์เซอร์บล็อกคลิปบอร์ด');
    }
  };

  const handleSaveQuota = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingQuota(true);
    try {
      const res = await fetch('/api/admin/dola-licenses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_quota',
          lifetimeDailyQuota: Number.parseInt(quotaInput, 10),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        await showError('บันทึกโควต้าไม่สำเร็จ', data.error || 'เกิดข้อผิดพลาด');
      } else {
        await showSuccess(`บันทึกโควต้า AI กลางเป็น ${data.lifetimeDailyQuota} ครั้ง/วัน เรียบร้อย`);
        fetchAll();
      }
    } catch (err: any) {
      await showError('ผิดพลาด', err?.message || 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์');
    } finally {
      setSavingQuota(false);
    }
  };

  const handleCreateKeys = async (e: React.FormEvent) => {
    e.preventDefault();
    showLoading();
    try {
      const res = await fetch('/api/admin/dola-licenses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(createForm),
      });
      const data = await res.json();
      closeLoading();
      if (res.ok && data.keys) {
        setGeneratedKeys(data.keys.map((k: any) => k.license_key));
        setCreateForm({ ...createForm, customerName: '', contactLine: '', note: '' });
        await showSuccess(`สร้าง License Key สำเร็จ ${data.keys.length} คีย์`);
        fetchAll();
      } else {
        await showError('สร้างคีย์ไม่สำเร็จ', data.error || 'เกิดข้อผิดพลาด');
      }
    } catch {
      closeLoading();
      await showError('ผิดพลาด', 'ไม่สามารถสร้างคีย์ได้');
    }
  };

  const runLicenseAction = async (
    row: DolaLicenseRow,
    action: 'reset_hwid' | 'ban' | 'unban' | 'extend_days' | 'set_lifetime',
    confirmText: string,
    extraBody: Record<string, any> = {}
  ) => {
    const ok = await showConfirm(confirmText);
    if (!ok) return;
    showLoading();
    try {
      const res = await fetch(`/api/admin/dola-licenses/${row.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...extraBody }),
      });
      const data = await res.json();
      closeLoading();
      if (res.ok) {
        await showSuccess('อัปเดตสำเร็จ');
        fetchAll();
      } else {
        await showError('ผิดพลาด', data.error || 'อัปเดตไม่สำเร็จ');
      }
    } catch {
      closeLoading();
      await showError('ผิดพลาด', 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์');
    }
  };

  const handleDeleteKey = async (row: DolaLicenseRow) => {
    const ok = await showConfirmDelete(`คีย์ ${row.license_key}`);
    if (!ok) return;
    showLoading();
    try {
      const res = await fetch(`/api/admin/dola-licenses/${row.id}`, { method: 'DELETE' });
      closeLoading();
      if (res.ok) {
        await showSuccess('ลบคีย์เรียบร้อย');
        fetchAll();
      } else {
        const data = await res.json();
        await showError('ลบไม่สำเร็จ', data.error || 'เกิดข้อผิดพลาด');
      }
    } catch {
      closeLoading();
      await showError('ผิดพลาด', 'ไม่สามารถลบคีย์ได้');
    }
  };

  const handlePublishRelease = async (e: React.FormEvent) => {
    e.preventDefault();
    showLoading();
    try {
      const res = await fetch('/api/admin/dola-releases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(releaseForm),
      });
      const data = await res.json();
      closeLoading();
      if (res.ok) {
        await showSuccess(`เผยแพร่ PUP PAP DOLA v${releaseForm.version} เรียบร้อยแล้ว!`);
        fetchAll();
      } else {
        await showError('เผยแพร่ไม่สำเร็จ', data.error || 'เกิดข้อผิดพลาด');
      }
    } catch {
      closeLoading();
      await showError('ผิดพลาด', 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์');
    }
  };

  if (loading) return <LoadingSpinner text="กำลังโหลดศูนย์ควบคุม PUP PAP DOLA..." />;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-black text-white flex items-center gap-2.5">
            <span>💻</span>
            <span>PUP PAP DOLA — ศูนย์ควบคุม Desktop App</span>
          </h1>
          <p className="text-xs md:text-sm text-slate-400 mt-1">
            ควบคุม License Key (PPD-XXXX-XXXX-XXXX), Reset HWID, แบน/ต่ออายุ, โควต้า AI กลาง และปล่อยอัปเดต .exe ครบในหน้าเดียว
          </p>
        </div>

        {/* Lifetime AI Quota Inline Control */}
        <form
          onSubmit={handleSaveQuota}
          className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl px-3.5 py-2.5"
        >
          <span className="text-xs font-bold text-slate-300 whitespace-nowrap">
            โควต้า AI กลาง (Lifetime):
          </span>
          <input
            type="number"
            min={1}
            max={500}
            value={quotaInput}
            onChange={(e) => setQuotaInput(e.target.value)}
            className="w-20 bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1 text-sm font-bold text-amber-300 text-center"
          />
          <span className="text-xs text-slate-400">ครั้ง/วัน</span>
          <button
            type="submit"
            disabled={savingQuota}
            className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black cursor-pointer disabled:opacity-50"
          >
            {savingQuota ? 'กำลังบันทึก...' : 'บันทึก'}
          </button>
        </form>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-400 font-semibold">คีย์ทั้งหมด</div>
          <div className="text-2xl font-black text-white mt-1">{stats.total}</div>
        </div>
        <div className="bg-slate-900 border border-emerald-500/30 rounded-xl p-4">
          <div className="text-xs text-emerald-400 font-semibold">ใช้งานได้ (Active)</div>
          <div className="text-2xl font-black text-emerald-300 mt-1">{stats.active}</div>
        </div>
        <div className="bg-slate-900 border border-cyan-500/30 rounded-xl p-4">
          <div className="text-xs text-cyan-400 font-semibold">ผูกเครื่องแล้ว (HWID)</div>
          <div className="text-2xl font-black text-cyan-300 mt-1">{stats.bound}</div>
        </div>
        <div className="bg-slate-900 border border-rose-500/30 rounded-xl p-4">
          <div className="text-xs text-rose-400 font-semibold">ถูกระงับ (Banned)</div>
          <div className="text-2xl font-black text-rose-300 mt-1">{stats.banned}</div>
        </div>
        <div className="bg-slate-900 border border-amber-500/30 rounded-xl p-4 col-span-2 lg:col-span-1">
          <div className="text-xs text-amber-400 font-semibold">AI Proxy วันนี้ ({stats.usageDate})</div>
          <div className="text-2xl font-black text-amber-300 mt-1">
            {stats.requestsToday.toLocaleString()} <span className="text-xs font-bold text-slate-400">ครั้ง</span>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-800 pb-3">
        {[
          { id: 'licenses', label: `🔑 License Keys (${licenses.length})` },
          { id: 'releases', label: `🚀 ปล่อยอัปเดต .exe (${releases.length})` },
          { id: 'usage', label: `📊 สถิติ AI Proxy วันนี้ (${stats.requestsToday})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id as any)}
            className={`px-4 py-2 rounded-xl text-sm font-bold transition-colors cursor-pointer ${
              activeTab === tab.id
                ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                : 'bg-slate-900 text-slate-400 border border-slate-800 hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: LICENSE KEYS */}
      {activeTab === 'licenses' && (
        <div className="space-y-6">
          {/* Create Key Card */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form
              onSubmit={handleCreateKeys}
              className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4"
            >
              <h2 className="text-lg font-black text-white">สร้างคีย์ PUP PAP DOLA ใหม่</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">ชื่อลูกค้า</label>
                  <input
                    type="text"
                    required
                    placeholder="เช่น คุณสมชาย"
                    value={createForm.customerName}
                    onChange={(e) => setCreateForm({ ...createForm, customerName: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">อีเมล / LINE</label>
                  <input
                    type="text"
                    placeholder="email@gmail.com หรือ @line"
                    value={createForm.contactLine}
                    onChange={(e) => setCreateForm({ ...createForm, contactLine: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">แพ็กเกจ</label>
                  <select
                    value={createForm.plan}
                    onChange={(e) => setCreateForm({ ...createForm, plan: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                  >
                    <option value="lifetime">ตลอดชีพ (Lifetime · ฿599)</option>
                    <option value="trial_7d">ทดลองใช้ 7 วัน (Trial)</option>
                    <option value="monthly">รายเดือน (30 วัน)</option>
                    <option value="quarterly">ราย 3 เดือน (90 วัน)</option>
                    <option value="yearly">รายปี (365 วัน)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">จำนวน (1–20)</label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={createForm.quantity}
                    onChange={(e) =>
                      setCreateForm({
                        ...createForm,
                        quantity: Math.max(1, Math.min(20, Number.parseInt(e.target.value, 10) || 1)),
                      })
                    }
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">หมายเหตุ</label>
                <input
                  type="text"
                  placeholder="เช่น VIP / แถมทดสอบ"
                  value={createForm.note}
                  onChange={(e) => setCreateForm({ ...createForm, note: e.target.value })}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                />
              </div>

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black text-sm cursor-pointer shadow-md"
              >
                🔑 สร้าง License Key (PPD-XXXX-XXXX-XXXX)
              </button>
            </form>

            {/* Generated Keys Output */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col justify-between space-y-4">
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <h2 className="text-lg font-black text-white">คีย์ที่เพิ่งสร้าง</h2>
                  {generatedKeys.length > 0 && (
                    <button
                      type="button"
                      onClick={() => handleCopy(generatedKeys.join('\n'), 'คัดลอกคีย์ทั้งหมดแล้ว')}
                      className="px-3 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold cursor-pointer"
                    >
                      คัดลอกทั้งหมด
                    </button>
                  )}
                </div>
                {generatedKeys.length === 0 ? (
                  <p className="text-sm text-slate-500 py-8 text-center">
                    คีย์ที่สร้างใหม่จะแสดงตรงนี้พร้อมปุ่มคัดลอกส่งให้ลูกค้าทันที
                  </p>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {generatedKeys.map((k) => (
                      <div
                        key={k}
                        className="flex items-center justify-between bg-slate-950 border border-slate-800 rounded-lg px-3 py-2"
                      >
                        <code className="font-mono font-bold text-amber-300 text-sm">{k}</code>
                        <button
                          type="button"
                          onClick={() => handleCopy(k, `คัดลอก ${k} แล้ว`)}
                          className="text-xs font-bold text-cyan-400 hover:text-cyan-300 cursor-pointer"
                        >
                          คัดลอก
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="text-xs text-slate-400 bg-slate-950/70 border border-slate-800 rounded-xl p-3 leading-relaxed">
                💡 ลูกค้าที่สั่งซื้อ <b>PUP PAP DOLA (฿599)</b> ผ่านหน้าเว็บจะได้รับคีย์ <code className="text-amber-300">PPD-...</code> และอีเมลอัตโนมัติทันที และจะโผล่ในตารางด้านล่างนี้ด้วย
              </div>
            </div>
          </div>

          {/* Search & Filter */}
          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
            <input
              type="text"
              placeholder="ค้นหาคีย์ PPD-..., ชื่อลูกค้า, อีเมล, HWID หรือหมายเหตุ..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="flex-1 bg-slate-900 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-white"
            />
            <div className="flex gap-1.5 flex-wrap">
              {[
                { id: 'all', label: 'ทั้งหมด' },
                { id: 'active', label: 'Active' },
                { id: 'bound', label: 'ผูก HWID แล้ว' },
                { id: 'banned', label: 'ถูกแบน' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id as any)}
                  className={`px-3 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                    statusFilter === f.id
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-slate-900 border border-slate-800 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* Licenses Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
            {filteredLicenses.length === 0 ? (
              <div className="p-8">
                <EmptyState
                  icon="🔑"
                  title="ยังไม่มี License Key"
                  description="สร้างคีย์ใหม่ด้านบน หรือรอลูกค้าสั่งซื้อผ่านหน้าเว็บ"
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-slate-950 text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="p-3">License Key / แพ็กเกจ</th>
                      <th className="p-3">ลูกค้า / ติดต่อ</th>
                      <th className="p-3">สถานะ / หมดอายุ</th>
                      <th className="p-3">HWID / เวอร์ชัน</th>
                      <th className="p-3">AI วันนี้</th>
                      <th className="p-3 text-right">จัดการ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {filteredLicenses.map((row) => {
                      const isActive = row.status === 'active';
                      return (
                        <tr key={row.id} className="hover:bg-slate-800/40 align-top">
                          <td className="p-3 space-y-1">
                            <div className="flex items-center gap-2">
                              <code className="font-mono font-bold text-amber-300">
                                {row.license_key}
                              </code>
                              <button
                                type="button"
                                onClick={() => handleCopy(row.license_key, 'คัดลอกคีย์แล้ว')}
                                className="text-[11px] text-cyan-400 hover:underline cursor-pointer"
                              >
                                คัดลอก
                              </button>
                            </div>
                            <div className="text-[11px] text-slate-400">
                              plan: <span className="text-slate-200 font-semibold">{row.plan}</span>
                            </div>
                          </td>
                          <td className="p-3 space-y-0.5">
                            <div className="font-bold text-white">{row.customer_name || '-'}</div>
                            <div className="text-[11px] text-slate-400">
                              {row.user_email || row.contact_line || '-'}
                            </div>
                            {row.note && (
                              <div className="text-[11px] text-slate-500 max-w-xs truncate" title={row.note}>
                                {row.note}
                              </div>
                            )}
                          </td>
                          <td className="p-3 space-y-1">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                isActive
                                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                  : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                              }`}
                            >
                              {isActive ? 'active' : 'banned'}
                            </span>
                            <div className="text-[11px] text-slate-400">
                              {row.expires_at
                                ? `หมดอายุ: ${new Date(row.expires_at).toLocaleDateString('th-TH')}`
                                : 'ตลอดชีพ (Lifetime)'}
                            </div>
                          </td>
                          <td className="p-3 space-y-1">
                            {row.hwid ? (
                              <div className="font-mono text-[11px] text-cyan-300">{row.hwid}</div>
                            ) : (
                              <span className="text-[11px] text-slate-500">(ยังไม่ผูกเครื่อง)</span>
                            )}
                            <div className="text-[11px] text-slate-500">
                              {row.app_version ? `v${row.app_version}` : '-'}
                              {row.last_seen_at
                                ? ` · ${new Date(row.last_seen_at).toLocaleString('th-TH')}`
                                : ''}
                            </div>
                          </td>
                          <td className="p-3 whitespace-nowrap">
                            <span className="font-bold text-slate-200">
                              {row.ai_used_today ?? 0} / {row.ai_daily_limit ?? 15}
                            </span>
                            <div className="text-[11px] text-slate-500">
                              {(row.ai_tokens_today ?? 0).toLocaleString()} tok
                            </div>
                          </td>
                          <td className="p-3">
                            <div className="flex flex-wrap justify-end gap-1.5">
                              {row.hwid && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    runLicenseAction(
                                      row,
                                      'reset_hwid',
                                      `ยืนยัน Reset HWID ของคีย์ ${row.license_key}? ลูกค้าจะนำไปผูกบนเครื่องใหม่ได้ทันที`
                                    )
                                  }
                                  className="px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-500/30 text-[11px] font-bold cursor-pointer"
                                >
                                  ♻️ Reset HWID
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  runLicenseAction(
                                    row,
                                    'extend_days',
                                    `ต่ออายุคีย์ ${row.license_key} เพิ่มอีก 30 วัน?`,
                                    { days: 30 }
                                  )
                                }
                                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-bold cursor-pointer"
                              >
                                +30 วัน
                              </button>
                              {row.plan !== 'lifetime' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    runLicenseAction(
                                      row,
                                      'set_lifetime',
                                      `อัปเกรดคีย์ ${row.license_key} เป็นตลอดชีพ (Lifetime)?`
                                    )
                                  }
                                  className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/30 text-[11px] font-bold cursor-pointer"
                                >
                                  ♾️ Lifetime
                                </button>
                              )}
                              {isActive ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    runLicenseAction(
                                      row,
                                      'ban',
                                      `ระงับการใช้งาน (แบน) คีย์ ${row.license_key}? โปรแกรมลูกค้าจะล็อกทันที`
                                    )
                                  }
                                  className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-500/30 text-[11px] font-bold cursor-pointer"
                                >
                                  ⛔ แบน
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    runLicenseAction(
                                      row,
                                      'unban',
                                      `ปลดแบนคีย์ ${row.license_key} ให้กลับมาใช้งานได้?`
                                    )
                                  }
                                  className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border border-emerald-500/30 text-[11px] font-bold cursor-pointer"
                                >
                                  ✅ ปลดแบน
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleDeleteKey(row)}
                                className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-rose-900/50 text-slate-400 hover:text-rose-200 text-[11px] cursor-pointer"
                                title="ลบคีย์"
                              >
                                🗑️
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: AUTO-UPDATE RELEASES */}
      {activeTab === 'releases' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={handlePublishRelease}
            className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4"
          >
            <h2 className="text-lg font-black text-white">ปล่อยอัปเดตเวอร์ชันใหม่ (GitHub Releases)</h2>
            <p className="text-xs text-slate-400 leading-relaxed">
              เมื่อกดเผยแพร่ ระบบจะอัปเดตตาราง <code className="text-cyan-300">pup_pap_releases</code> และปุ่มดาวน์โหลดบนหน้าลูกค้า <code className="text-cyan-300">/tool/puppap-dola</code> พร้อมแจ้งเตือน Auto-Update ไปที่โปรแกรมลูกค้าทุกเครื่องทันที
            </p>
            <div>
              <label className="block text-xs text-slate-400 mb-1">เลขเวอร์ชัน (SemVer X.Y.Z)</label>
              <input
                type="text"
                required
                placeholder="1.0.0"
                value={releaseForm.version}
                onChange={(e) => setReleaseForm({ ...releaseForm, version: e.target.value })}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                ลิงก์ดาวน์โหลดตรง Direct HTTPS (.exe จาก GitHub Releases)
              </label>
              <input
                type="url"
                required
                placeholder="https://github.com/OWNER/REPO/releases/download/v1.0.0/PUP_PAP_DOLA_Setup_v1.0.0.exe"
                value={releaseForm.downloadUrl}
                onChange={(e) => setReleaseForm({ ...releaseForm, downloadUrl: e.target.value })}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                SHA256 Checksum (64 ตัวอักษร — ยืนยันความปลอดภัยตอนโหลดอัปเดต)
              </label>
              <input
                type="text"
                placeholder="b106ec2562dc33337edbf4fd3e718503f179d9ea8d49e07b06638c0af5f89604"
                value={releaseForm.sha256}
                onChange={(e) => setReleaseForm({ ...releaseForm, sha256: e.target.value })}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">รายละเอียดการอัปเดต (Changelog)</label>
              <textarea
                rows={4}
                placeholder="สรุปฟีเจอร์ใหม่หรือจุดที่แก้ไข..."
                value={releaseForm.changelog}
                onChange={(e) => setReleaseForm({ ...releaseForm, changelog: e.target.value })}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={releaseForm.forceUpdate}
                onChange={(e) => setReleaseForm({ ...releaseForm, forceUpdate: e.target.checked })}
                className="rounded"
              />
              <span>บังคับอัปเดต (Force Update)</span>
            </label>
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-black text-sm cursor-pointer"
            >
              🚀 เผยแพร่เวอร์ชันนี้ทันที
            </button>
          </form>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
            <h2 className="text-lg font-black text-white">ประวัติเวอร์ชันที่ปล่อยแล้ว</h2>
            {releases.length === 0 ? (
              <p className="text-sm text-slate-500 py-6 text-center">ยังไม่มีข้อมูลเวอร์ชัน</p>
            ) : (
              <div className="space-y-3">
                {releases.map((rel, idx) => (
                  <div
                    key={rel.id}
                    className={`p-4 rounded-xl border space-y-1.5 ${
                      idx === 0
                        ? 'bg-emerald-950/30 border-emerald-500/40'
                        : 'bg-slate-950/60 border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-black text-white text-base">
                          v{rel.version}
                        </span>
                        {idx === 0 && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-500 text-slate-950">
                            LATEST
                          </span>
                        )}
                        {rel.force_update && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-500 text-white">
                            FORCE
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-400">
                        {new Date(rel.published_at).toLocaleString('th-TH')}
                      </span>
                    </div>
                    <div className="text-xs text-slate-300 whitespace-pre-wrap">{rel.changelog || '-'}</div>
                    <div className="text-[11px] font-mono text-cyan-400 break-all">
                      {rel.download_url || '(ยังไม่ได้ใส่ลิงก์ดาวน์โหลด .exe)'}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: AI PROXY USAGE */}
      {activeTab === 'usage' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-black text-white">
                การใช้งาน Managed DeepSeek AI Proxy ประจำวันที่ {stats.usageDate}
              </h2>
              <p className="text-xs text-slate-400">
                รวมวันนี้ {stats.requestsToday.toLocaleString()} ครั้ง · {stats.tokensToday.toLocaleString()} tokens (รีเซ็ตทุกเที่ยงคืนเวลาไทย)
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-slate-950 text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="p-3">License Key</th>
                  <th className="p-3">ลูกค้า</th>
                  <th className="p-3">แพ็กเกจ</th>
                  <th className="p-3">ใช้ไปวันนี้ / โควต้า</th>
                  <th className="p-3 text-right">Tokens วันนี้</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {usageRows.map((row) => {
                  const used = row.ai_used_today ?? 0;
                  const limit = row.ai_daily_limit ?? 15;
                  const pct = Math.min(100, Math.round((used / Math.max(1, limit)) * 100));
                  return (
                    <tr key={row.id} className="hover:bg-slate-800/40">
                      <td className="p-3 font-mono font-bold text-amber-300">{row.license_key}</td>
                      <td className="p-3 text-white">{row.customer_name || '-'}</td>
                      <td className="p-3 text-slate-300">{row.plan}</td>
                      <td className="p-3 w-56">
                        <div className="flex justify-between text-xs mb-1">
                          <span className="font-bold text-white">
                            {used} / {limit} ครั้ง
                          </span>
                          <span className="text-slate-400">{pct}%</span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${pct >= 90 ? 'bg-rose-500' : 'bg-emerald-500'}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </td>
                      <td className="p-3 text-right font-mono text-slate-300">
                        {(row.ai_tokens_today ?? 0).toLocaleString()}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
