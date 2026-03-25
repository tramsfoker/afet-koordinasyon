interface Props {
  open: boolean
  draft: string
  onDraftChange: (v: string) => void
  onClose: () => void
  onSend: () => void
  error?: string | null
}

const templates = [
  { label: 'Toplanma Emri', text: 'Toplanma Emri: Belirlenen noktaya derhal hareket.' },
  { label: 'Bölge Boşaltma', text: 'Bölge Boşaltma: Derhal tahliye edin, güvenli bölgeye çekilin.' },
  { label: 'Durum Raporu Gönderin', text: 'Tüm birimler durum raporu göndersin.' },
  { label: 'Görev Sonu', text: 'Görev sonu: Bölgeden kontrollü çekilme.' },
]

export function BroadcastModal({
  open,
  draft,
  onDraftChange,
  onClose,
  onSend,
  error,
}: Props) {
  if (!open) return null

  return (
    <div className="fixed inset-0 z-[6000] flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-md rounded-lg bg-nilufer-surface p-4 shadow-xl">
        <h2 className="text-lg font-bold text-nilufer-text">Tüm sahaya mesaj</h2>
        <p className="mb-2 text-sm text-nilufer-text/70">
          Yayın olarak gönderilir; tüm dinleyen cihazlara iletilir.
        </p>
        <div className="mb-2 flex flex-wrap gap-1">
          {templates.map((t) => (
            <button
              key={t.label}
              type="button"
              className="rounded border border-nilufer-primary/40 px-2 py-1 text-xs text-nilufer-primary"
              onClick={() => onDraftChange(t.text)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <textarea
          className="mb-2 w-full rounded border border-nilufer-text/20 p-2 text-sm"
          rows={4}
          value={draft}
          onChange={(e) => onDraftChange(e.target.value)}
          placeholder="Mesajınız…"
        />
        {error && <p className="mb-2 text-xs text-nilufer-error">{error}</p>}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            className="rounded px-3 py-1.5 text-sm text-nilufer-text/70 hover:bg-nilufer-bg"
            onClick={onClose}
          >
            İptal
          </button>
          <button
            type="button"
            className="rounded bg-nilufer-primary px-3 py-1.5 text-sm font-medium text-white"
            onClick={onSend}
          >
            Gönder
          </button>
        </div>
      </div>
    </div>
  )
}
