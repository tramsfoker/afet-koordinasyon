import { useEffect, useRef, useState } from 'react'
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
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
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

  return (
    <div className="relative z-50" ref={rootRef}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-1 rounded bg-white/15 px-2 py-1 text-xs font-medium hover:bg-white/25"
        aria-expanded={open}
        aria-haspopup="true"
      >
        <BarChart3 className="h-4 w-4 shrink-0" />
        <span className="hidden sm:inline">İstatistik</span>
        <ChevronDown className={`h-3 w-3 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-1 max-h-[min(80vh,640px)] w-[min(92vw,440px)] overflow-y-auto rounded-lg border border-nilufer-text/15 bg-nilufer-surface p-3 text-nilufer-text shadow-xl">
          <h2 className="mb-2 text-sm font-semibold text-nilufer-primary">Özet</h2>
          <ul className="mb-4 grid grid-cols-2 gap-x-3 gap-y-1 text-xs sm:text-sm">
            <li>Toplam cihaz: {stats.totalDevices}</li>
            <li>Çevrimiçi: {stats.onlineDevices}</li>
            <li>Son 1 saat mesaj: {stats.messagesLastHour}</li>
            <li>Son 1 saat acil: {stats.emergenciesLastHour}</li>
            <li className="col-span-2">
              Ort. batarya:{' '}
              {stats.avgBattery != null ? `${Math.round(stats.avgBattery)}%` : '—'}
            </li>
            <li className="col-span-2">Ort. sinyal: {sigLabel}</li>
          </ul>

          <h3 className="mb-1 text-xs font-semibold text-nilufer-text/80">
            Son 1 saat mesaj yoğunluğu (5 dk dilimleri)
          </h3>
          <div className="mb-4 h-40 w-full">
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

          <h3 className="mb-1 text-xs font-semibold text-nilufer-text/80">
            Çevrimiçi cihaz sayısı (örneklem)
          </h3>
          <div className="h-36 w-full">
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
      )}
    </div>
  )
}
