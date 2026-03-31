import { createPortal } from 'react-dom'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { BarChart3, ChevronDown } from 'lucide-react'
import type { DashboardStats, MessageVolumeBucket, OnlineCountSample } from '../types'
import { formatDateTimeTR } from '../utils/dateFormat'

interface Props {
  stats: DashboardStats
  messageBuckets: MessageVolumeBucket[]
  onlineHistory: OnlineCountSample[]
}

export function StatsDropdown({ stats, messageBuckets, onlineHistory }: Props) {
  const [open, setOpen] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({})

  const updatePosition = useCallback(() => {
    const btn = buttonRef.current
    if (!btn) return
    const r = btn.getBoundingClientRect()
    const w = Math.min(440, window.innerWidth - 16)
    setMenuStyle({
      position: 'fixed',
      zIndex: 9999,
      top: r.bottom + 6,
      right: Math.max(8, window.innerWidth - r.right),
      width: w,
      maxHeight: 'min(80vh, 640px)',
    })
  }, [])

  useLayoutEffect(() => {
    if (!open) return
    updatePosition()
    const onWin = () => updatePosition()
    window.addEventListener('resize', onWin)
    window.addEventListener('scroll', onWin, true)
    return () => {
      window.removeEventListener('resize', onWin)
      window.removeEventListener('scroll', onWin, true)
    }
  }, [open, updatePosition])

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node
      if (buttonRef.current?.contains(t) || menuRef.current?.contains(t)) return
      setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [open])

  const sigLabel =
    stats.avgSnr != null
      ? `${stats.avgSnr.toFixed(1)} dB SNR`
      : stats.avgRssi != null
        ? `${stats.avgRssi.toFixed(0)} dBm`
        : '—'

  const menu = open ? (
    <div
      ref={menuRef}
      style={menuStyle}
      className="overflow-y-auto rounded-lg border border-nilufer-text/15 bg-nilufer-surface p-3 text-nilufer-text shadow-xl"
      role="menu"
    >
      <h2 className="mb-2 text-sm font-semibold text-nilufer-primary">Özet</h2>
      <ul className="mb-4 grid grid-cols-2 gap-x-3 gap-y-1 text-xs sm:text-sm">
        <li>Toplam cihaz: {stats.totalDevices}</li>
        <li>Çevrimiçi: {stats.onlineDevices}</li>
        <li>Son 1 saat mesaj: {stats.messagesLastHour}</li>
        <li>Son 1 saat acil: {stats.emergenciesLastHour}</li>
        <li className="col-span-2">
          Ort. batarya: {stats.avgBattery != null ? `${Math.round(stats.avgBattery)}%` : '—'}
        </li>
        <li className="col-span-2">Ort. sinyal: {sigLabel}</li>
      </ul>

      <h3 className="mb-1 text-xs font-semibold text-nilufer-text/80">
        Son 1 saat mesaj yoğunluğu (5 dk dilimleri)
      </h3>
      <div className="mb-4 h-[200px] max-h-[200px] w-full min-h-0">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={messageBuckets} margin={{ top: 4, right: 4, left: -16, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e0e0e0" />
            <XAxis dataKey="label" tick={{ fontSize: 9 }} interval={0} angle={-35} textAnchor="end" height={48} />
            <YAxis allowDecimals={false} tick={{ fontSize: 10 }} width={28} />
            <Tooltip
              contentStyle={{ fontSize: 12 }}
              labelFormatter={(_, p) => (p?.[0]?.payload?.label != null ? String(p[0].payload.label) : '')}
            />
            <Bar dataKey="count" fill="#00979D" name="Mesaj" radius={[2, 2, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <h3 className="mb-1 text-xs font-semibold text-nilufer-text/80">Çevrimiçi cihaz sayısı (örneklem)</h3>
      <div className="h-[200px] max-h-[200px] w-full min-h-0">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={onlineHistory} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e0e0e0" />
            <XAxis dataKey="label" tick={{ fontSize: 9 }} interval="preserveStartEnd" />
            <YAxis allowDecimals={false} tick={{ fontSize: 10 }} width={28} />
            <Tooltip
              labelFormatter={(l) => `Saat: ${l}`}
              formatter={(v) => [`${v ?? '—'} cihaz`, 'Çevrimiçi']}
            />
            <Line type="monotone" dataKey="online" stroke="#007A7F" strokeWidth={2} dot={false} name="Çevrimiçi" />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-2 text-[10px] text-nilufer-text/50">
        Grafikler yerel oturum verisine dayanır. Son güncelleme: {formatDateTimeTR(new Date().toISOString())}
      </p>
    </div>
  ) : null

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex shrink-0 items-center gap-1 rounded bg-white/15 px-2 py-1 text-xs font-medium hover:bg-white/25"
        aria-expanded={open}
        aria-haspopup="true"
      >
        <BarChart3 className="h-4 w-4 shrink-0" />
        <span className="hidden sm:inline">İstatistik</span>
        <ChevronDown className={`h-3 w-3 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {menu != null ? createPortal(menu, document.body) : null}
    </>
  )
}
