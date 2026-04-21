import { useEffect, useMemo, useState } from 'react'
import {
  BrowserRouter,
  Link,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Activity,
  AlertTriangle,
  BarChart3,
  ClipboardPlus,
  Download,
  HeartPulse,
  Hospital,
  Pill,
  Stethoscope,
  Users,
} from 'lucide-react'
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'

const STORAGE_KEY = 'sehc_records_v1'

const MEDICINES = [
  { name: 'Metformin', defaultDosage: '500 mg', defaultFrequency: '2-0-2', info: 'Helps control blood sugar.' },
  { name: 'Glipizide', defaultDosage: '5 mg', defaultFrequency: '1-0-1', info: 'Helps reduce blood sugar.' },
  { name: 'Atenolol', defaultDosage: '50 mg', defaultFrequency: '1/2-0-0', info: 'Helps control blood pressure.' },
  { name: 'Aspirin', defaultDosage: '150 mg', defaultFrequency: '0-1-0', info: 'Reduces clot risk.' },
  { name: 'Atorvastatin', defaultDosage: '10 mg', defaultFrequency: '0-0-1', info: 'Controls cholesterol.' },
  { name: 'Envas', defaultDosage: '2.5 mg', defaultFrequency: '1-0-1', info: 'Lowers blood pressure.' },
  { name: 'ISDN', defaultDosage: '5 mg', defaultFrequency: '2-2-2', info: 'Improves blood flow.' },
  { name: 'Clopilet', defaultDosage: '75 mg', defaultFrequency: '1-0-0', info: 'Reduces clotting risk.' },
  { name: 'Amlong', defaultDosage: '5 mg', defaultFrequency: '1-0-0', info: 'Helps control blood pressure.' },
  { name: 'Nifedipine', defaultDosage: '10 mg', defaultFrequency: '0-0-1', info: 'Helps reduce blood pressure.' },
  { name: 'Lasix', defaultDosage: '40 mg', defaultFrequency: '1-0-0', info: 'Reduces fluid retention.' },
  { name: 'Aldactone', defaultDosage: '25 mg', defaultFrequency: '0-0-1', info: 'Helps remove excess fluid.' },
]

function uid() {
  return `${Date.now()}_${Math.random().toString(16).slice(2)}`
}

function clampNumber(value) {
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

function parseBP(text) {
  const raw = String(text ?? '').trim()
  if (!raw) return { s: null, d: null }
  const m = raw.match(/(\d{2,3})\s*\/\s*(\d{2,3})/)
  if (m) return { s: clampNumber(m[1]), d: clampNumber(m[2]) }
  // allow "120 80"
  const parts = raw.split(/[,\s]+/).filter(Boolean)
  if (parts.length >= 2) return { s: clampNumber(parts[0]), d: clampNumber(parts[1]) }
  return { s: null, d: null }
}

function formatDateShort(iso) {
  if (!iso) return '—'
  try {
    const d = new Date(iso)
    return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: '2-digit' })
  } catch {
    return iso
  }
}

function statusForBP(s, d) {
  if (!Number.isFinite(s) || !Number.isFinite(d)) return { label: 'Unknown', tone: 'slate', message: 'Enter BP to see status.' }
  if (s < 90 || d < 60) return { label: 'Low', tone: 'blue', message: 'Blood pressure is low.' }
  if (s < 120 && d < 80) return { label: 'Normal', tone: 'green', message: 'Blood pressure is normal.' }
  if (s >= 140 || d >= 90) return { label: 'High', tone: 'red', message: 'Blood pressure is high.' }
  if (s >= 120 && s <= 139) return { label: 'Slightly High', tone: 'amber', message: 'Blood pressure is slightly high.' }
  return { label: 'Moderate', tone: 'amber', message: 'Blood pressure needs monitoring.' }
}

function statusForNumber(metric, n) {
  if (!Number.isFinite(n)) return { label: 'Unknown', tone: 'slate', message: `Enter ${metric} to see status.` }
  if (metric === 'FBS') {
    if (n < 70) return { label: 'Low', tone: 'blue', message: 'FBS is low.' }
    if (n < 100) return { label: 'Normal', tone: 'green', message: 'FBS is in the normal range.' }
    if (n <= 125) return { label: 'Slightly High', tone: 'amber', message: 'FBS is slightly high.' }
    return { label: 'High', tone: 'red', message: 'FBS is high.' }
  }
  if (metric === 'PPBS') {
    if (n < 90) return { label: 'Low', tone: 'blue', message: 'PPBS is low.' }
    if (n < 140) return { label: 'Normal', tone: 'green', message: 'PPBS is in the normal range.' }
    if (n <= 199) return { label: 'Slightly High', tone: 'amber', message: 'PPBS is slightly high.' }
    return { label: 'High', tone: 'red', message: 'PPBS is high.' }
  }
  // Cholesterol
  if (n < 120) return { label: 'Low', tone: 'blue', message: 'Cholesterol is low.' }
  if (n < 200) return { label: 'Normal', tone: 'green', message: 'Cholesterol is under control.' }
  if (n <= 239) return { label: 'Slightly High', tone: 'amber', message: 'Cholesterol is slightly high.' }
  return { label: 'High', tone: 'red', message: 'Cholesterol is high.' }
}

function computeRiskScore(record) {
  if (!record) return null
  const bp = statusForBP(record.bpSystolic, record.bpDiastolic).label
  const fbs = statusForNumber('FBS', record.fbs).label
  const ppbs = statusForNumber('PPBS', record.ppbs).label
  const chol = statusForNumber('Cholesterol', record.cholesterol).label

  const w = (label) => {
    if (label === 'Normal') return 0
    if (label === 'Low') return 1
    if (label === 'Slightly High') return 1
    if (label === 'Moderate') return 1
    if (label === 'High') return 2
    return 0
  }

  const raw = w(bp) + w(fbs) + w(ppbs) + w(chol) // 0..8
  return Math.min(100, Math.round((raw / 8) * 100))
}

function toMonthlySeries(records) {
  const byMonth = new Map()
  for (const r of records) {
    if (!r?.visitDate) continue
    const key = String(r.visitDate).slice(0, 7) // YYYY-MM
    const prev = byMonth.get(key)
    if (!prev || String(prev.visitDate) < String(r.visitDate)) byMonth.set(key, r)
  }
  return Array.from(byMonth.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([key, r]) => ({ key, label: key, record: r }))
}

function toYearlySeries(records) {
  const byYear = new Map()
  for (const r of records) {
    if (!r?.visitDate) continue
    const y = String(r.visitDate).slice(0, 4)
    const arr = byYear.get(y) || []
    arr.push(r)
    byYear.set(y, arr)
  }
  return Array.from(byYear.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([year, arr]) => {
      const avg = (key) => {
        const vals = arr.map((x) => x?.[key]).filter((n) => Number.isFinite(n))
        if (!vals.length) return null
        return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length)
      }
      const avgBPsys = avg('bpSystolic')
      const avgBPdia = avg('bpDiastolic')
      const avgFbs = avg('fbs')
      const avgPpbs = avg('ppbs')
      const avgChol = avg('cholesterol')
      const synthetic = {
        bpSystolic: avgBPsys,
        bpDiastolic: avgBPdia,
        fbs: avgFbs,
        ppbs: avgPpbs,
        cholesterol: avgChol,
      }
      return { key: year, label: year, record: synthetic }
    })
}

function toneStyles(tone) {
  if (tone === 'green') return 'bg-emerald-50 text-emerald-800 ring-emerald-200'
  if (tone === 'amber') return 'bg-amber-50 text-amber-900 ring-amber-200'
  if (tone === 'red') return 'bg-rose-50 text-rose-800 ring-rose-200'
  if (tone === 'blue') return 'bg-sky-50 text-sky-800 ring-sky-200'
  if (tone === 'orange') return 'bg-orange-50 text-orange-900 ring-orange-200'
  return 'bg-slate-50 text-slate-800 ring-slate-200'
}

function isHighRisk(record) {
  if (!record) return false
  const bp = statusForBP(record.bpSystolic, record.bpDiastolic)
  const fbs = statusForNumber('FBS', record.fbs)
  const ppbs = statusForNumber('PPBS', record.ppbs)
  const chol = statusForNumber('Cholesterol', record.cholesterol)
  return [bp, fbs, ppbs, chol].some((s) => s.label === 'High')
}

function useLocalStorageRecords() {
  const [records, setRecords] = useState(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (!raw) return []
      const parsed = JSON.parse(raw)
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  })

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records))
  }, [records])

  useEffect(() => {
    const onStorage = (e) => {
      if (e.key !== STORAGE_KEY) return
      try {
        const parsed = JSON.parse(e.newValue || '[]')
        setRecords(Array.isArray(parsed) ? parsed : [])
      } catch {
        // ignore
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  return { records, setRecords }
}

function PageShell({ title, subtitle, accent = 'blue', actions, children }) {
  const navigate = useNavigate()
  return (
    <div className="min-h-screen bg-gradient-to-b from-white to-slate-50">
      <div className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
          <button
            onClick={() => navigate('/')}
            className="btn btn-soft"
            type="button"
            aria-label="Back to home"
          >
            <Hospital className="h-4 w-4" />
            Home
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className={`inline-flex h-2.5 w-2.5 rounded-full ${accent === 'green' ? 'bg-emerald-500' : accent === 'orange' ? 'bg-orange-500' : 'bg-sky-500'}`} />
              <h1 className="truncate text-base font-bold text-slate-900">{title}</h1>
            </div>
            {subtitle ? <p className="truncate text-xs text-slate-600">{subtitle}</p> : null}
          </div>
          <div className="flex items-center gap-2">{actions}</div>
        </div>
      </div>

      <main className="mx-auto w-full max-w-6xl px-4 py-6">{children}</main>
    </div>
  )
}

function PortalCard({ to, color, title, desc, Icon }) {
  const accent =
    color === 'blue'
      ? 'from-sky-500 to-indigo-500'
      : color === 'green'
        ? 'from-emerald-500 to-lime-500'
        : 'from-orange-500 to-amber-500'
  const ring =
    color === 'blue'
      ? 'ring-sky-200'
      : color === 'green'
        ? 'ring-emerald-200'
        : 'ring-orange-200'
  const button =
    color === 'blue'
      ? 'bg-sky-600 hover:bg-sky-700'
      : color === 'green'
        ? 'bg-emerald-600 hover:bg-emerald-700'
        : 'bg-orange-600 hover:bg-orange-700'

  return (
    <motion.div
      whileHover={{ y: -4 }}
      whileTap={{ scale: 0.99 }}
      className={`card card-hover overflow-hidden ring-1 ${ring}`}
    >
      <div className={`h-2 bg-gradient-to-r ${accent}`} />
      <div className="flex h-full flex-col gap-4 p-6 text-left">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-lg font-bold text-slate-900">{title}</h3>
            <p className="mt-1 text-sm text-slate-600">{desc}</p>
          </div>
          <div className={`rounded-2xl bg-gradient-to-br ${accent} p-3 text-white shadow-sm`}>
            <Icon className="h-6 w-6" />
          </div>
        </div>
        <div className="mt-auto">
          <Link
            className={`inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition ${button}`}
            to={to}
          >
            Open Portal
            <BarChart3 className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </motion.div>
  )
}

function HomePage() {
  const { records } = useLocalStorageRecords()
  const latest = useMemo(
    () => [...records].sort((a, b) => String(a.visitDate).localeCompare(String(b.visitDate))).at(-1),
    [records],
  )

  const homeCards = useMemo(() => {
    const bpStatus = statusForBP(latest?.bpSystolic, latest?.bpDiastolic)
    const fbsStatus = statusForNumber('FBS', latest?.fbs)
    const ppbsStatus = statusForNumber('PPBS', latest?.ppbs)
    const cholStatus = statusForNumber('Cholesterol', latest?.cholesterol)
    return [
      {
        key: 'bp',
        title: 'BP',
        value:
          Number.isFinite(latest?.bpSystolic) && Number.isFinite(latest?.bpDiastolic)
            ? `${latest.bpSystolic}/${latest.bpDiastolic}`
            : '—',
        status: bpStatus,
      },
      { key: 'fbs', title: 'FBS', value: Number.isFinite(latest?.fbs) ? `${latest.fbs}` : '—', status: fbsStatus },
      { key: 'ppbs', title: 'PPBS', value: Number.isFinite(latest?.ppbs) ? `${latest.ppbs}` : '—', status: ppbsStatus },
      {
        key: 'chol',
        title: 'Cholesterol',
        value: Number.isFinite(latest?.cholesterol) ? `${latest.cholesterol}` : '—',
        status: cholStatus,
      },
    ]
  }, [latest])

  return (
    <div className="min-h-screen bg-gradient-to-b from-white to-slate-50">
      <div className="mx-auto max-w-6xl px-4 py-10">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="card overflow-hidden"
        >
          <div className="grid gap-6 p-6 md:grid-cols-2 md:items-center">
            <div className="text-left">
              <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 md:text-4xl">
                Smart Elder Care Health Monitoring System
              </h1>
              <p className="mt-2 text-slate-600">
                A simple healthcare dashboard for doctors, elders, and caregivers
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                <span className="pill bg-white text-slate-700 ring-slate-200">
                  <ClipboardPlus className="h-4 w-4" /> Local record entry
                </span>
                <span className="pill bg-white text-slate-700 ring-slate-200">
                  <Download className="h-4 w-4" /> PDF export
                </span>
                <span className="pill bg-white text-slate-700 ring-slate-200">
                  <Activity className="h-4 w-4" /> Smart analysis
                </span>
              </div>
            </div>
            <div className="relative">
              <div className="card relative overflow-hidden bg-gradient-to-br from-sky-50 to-emerald-50 p-6">
                <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-sky-200/40 blur-2xl" />
                <div className="absolute -bottom-10 -left-10 h-40 w-40 rounded-full bg-emerald-200/40 blur-2xl" />
                <div className="relative">
                  <div className="flex items-center gap-3">
                    <div className="rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-200/60">
                      <Hospital className="h-7 w-7 text-sky-700" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-slate-900">Healthcare Illustration Area</p>
                      <p className="text-xs text-slate-600">Modern hospital-style UI preview</p>
                    </div>
                  </div>
                  <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
                    {homeCards.map((c) => (
                      <div
                        key={c.key}
                        className="rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-200/60"
                      >
                        <p className="text-xs font-semibold text-slate-600">{c.title}</p>
                        <p className="text-lg font-extrabold text-slate-900">{c.value}</p>
                        <span className={`mt-2 inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold ring-1 ring-inset ${toneStyles(c.status.tone)}`}>
                          {c.status.label}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </motion.div>

        <div className="mt-8 grid gap-5 md:grid-cols-3">
          <PortalCard
            to="/doctor"
            color="blue"
            title="Doctor / Hospital Portal"
            desc="Manage patient records, trends, and smart analysis."
            Icon={Stethoscope}
          />
          <PortalCard
            to="/elder"
            color="green"
            title="Elder / Patient Portal"
            desc="Large, simple health status cards and reminders."
            Icon={HeartPulse}
          />
          <PortalCard
            to="/caretaker"
            color="orange"
            title="Caretaker / Family Portal"
            desc="Compare changes, alerts, adherence, and risk."
            Icon={Users}
          />
        </div>
      </div>
    </div>
  )
}

function SummaryCard({ title, value, sub, Icon, tone = 'slate' }) {
  return (
    <div className="card p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-slate-600">{title}</p>
          <p className="mt-1 text-2xl font-extrabold text-slate-900">{value}</p>
          {sub ? <p className="mt-1 text-xs text-slate-600">{sub}</p> : null}
        </div>
        <div className={`rounded-2xl p-3 ring-1 ring-inset ${toneStyles(tone)}`}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </div>
  )
}

function ExportPdfButton({ records, variant = 'primary', label = 'Download Report' }) {
  const onExport = () => {
    const doc = new jsPDF()
    const now = new Date()

    doc.setFontSize(14)
    doc.text('Smart Elder Care Health Monitoring System', 14, 16)
    doc.setFontSize(10)
    doc.text(`Report generated: ${now.toLocaleString()}`, 14, 22)

    if (!records.length) {
      doc.setFontSize(11)
      doc.text('No records available. Add patient records in the Doctor Portal.', 14, 32)
      doc.save('elder-health-report.pdf')
      return
    }

    const sorted = [...records].sort((a, b) => String(a.visitDate).localeCompare(String(b.visitDate)))
    const latest = sorted[sorted.length - 1]

    const bpText =
      Number.isFinite(latest.bpSystolic) && Number.isFinite(latest.bpDiastolic)
        ? `${latest.bpSystolic}/${latest.bpDiastolic}`
        : '—'
    const rows = sorted.map((r) => [
      formatDateShort(r.visitDate),
      r.patientName || '—',
      String(r.age ?? '—'),
      r.gender || '—',
      Number.isFinite(r.bpSystolic) && Number.isFinite(r.bpDiastolic) ? `${r.bpSystolic}/${r.bpDiastolic}` : '—',
      Number.isFinite(r.fbs) ? r.fbs : '—',
      Number.isFinite(r.ppbs) ? r.ppbs : '—',
      Number.isFinite(r.cholesterol) ? r.cholesterol : '—',
      Array.isArray(r.medicines) && r.medicines.length
        ? r.medicines
            .map((m) => {
              const parts = [m.name]
              if (m.dosage) parts.push(m.dosage)
              if (m.frequency) parts.push(m.frequency)
              return parts.filter(Boolean).join(' ')
            })
            .join(', ')
        : '—',
    ])

    doc.setFontSize(11)
    doc.text(`Latest summary for: ${latest.patientName || 'Patient'}`, 14, 32)
    doc.setFontSize(10)
    doc.text(`Latest BP: ${bpText} | FBS: ${latest.fbs ?? '—'} | PPBS: ${latest.ppbs ?? '—'} | Chol: ${latest.cholesterol ?? '—'}`, 14, 38)

    autoTable(doc, {
      startY: 45,
      head: [['Date', 'Patient', 'Age', 'Gender', 'BP', 'FBS', 'PPBS', 'Chol', 'Medicines']],
      body: rows,
      styles: { fontSize: 8, cellPadding: 2 },
      headStyles: { fillColor: [14, 116, 144] },
      alternateRowStyles: { fillColor: [248, 250, 252] },
    })

    doc.save('elder-health-report.pdf')
  }

  return (
    <button
      type="button"
      onClick={onExport}
      className={variant === 'soft' ? 'btn btn-soft' : 'btn btn-primary'}
    >
      <Download className="h-4 w-4" />
      {label}
    </button>
  )
}

function DoctorPortal({ records, setRecords }) {
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(() => ({
    patientName: '',
    age: '',
    gender: 'Male',
    visitDate: new Date().toISOString().slice(0, 10),
    bloodPressure: '',
    fbs: '',
    ppbs: '',
    cholesterol: '',
    notes: '',
  }))
  const [medRows, setMedRows] = useState(() => [
    {
      id: uid(),
      name: MEDICINES[0].name,
      dosage: MEDICINES[0].defaultDosage,
      frequency: MEDICINES[0].defaultFrequency,
      isEditing: true,
    },
  ])
  const [trendMode, setTrendMode] = useState('monthly') // 'monthly' | 'yearly'

  const computed = useMemo(() => {
    const uniquePatients = new Set(records.map((r) => (r.patientName || '').trim()).filter(Boolean)).size
    const highRisk = records.filter((r) => isHighRisk(r)).length
    const now = new Date()
    const upcoming = records.filter((r) => {
      if (!r.visitDate) return false
      const d = new Date(r.visitDate)
      if (Number.isNaN(d.getTime())) return false
      const diff = (d.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)
      return diff >= 0 && diff <= 7
    }).length
    const avgSys = (() => {
      const vals = records.map((r) => r.bpSystolic).filter((n) => Number.isFinite(n))
      if (!vals.length) return '—'
      return `${Math.round(vals.reduce((a, b) => a + b, 0) / vals.length)}`
    })()
    return { uniquePatients, highRisk, upcoming, avgSys }
  }, [records])

  const sorted = useMemo(
    () => [...records].sort((a, b) => String(b.visitDate).localeCompare(String(a.visitDate))),
    [records],
  )

  const chartData = useMemo(() => {
    const base = trendMode === 'yearly' ? toYearlySeries(records) : toMonthlySeries(records)
    return base.map((x) => {
      const r = x.record || {}
      const risk = computeRiskScore(r)
      const combined = risk == null ? null : 100 - risk
      return {
        label: x.label,
        systolic: r.bpSystolic ?? null,
        diastolic: r.bpDiastolic ?? null,
        fbs: r.fbs ?? null,
        ppbs: r.ppbs ?? null,
        cholesterol: r.cholesterol ?? null,
        combined,
        risk,
        adherence: Array.isArray(r.medicines) && r.medicines.length ? Math.min(100, 60 + (r.medicines.length * 3)) : null,
      }
    })
  }, [records, trendMode])

  const analysisMessages = useMemo(() => {
    const latest = [...records].sort((a, b) => String(a.visitDate).localeCompare(String(b.visitDate))).at(-1)
    if (!latest) return ['Add a patient record to generate smart analysis.']
    const bp = statusForBP(latest.bpSystolic, latest.bpDiastolic)
    const fbs = statusForNumber('FBS', latest.fbs)
    const ppbs = statusForNumber('PPBS', latest.ppbs)
    const chol = statusForNumber('Cholesterol', latest.cholesterol)
    const m = []
    m.push(bp.label === 'Normal' ? 'Blood pressure is stable.' : bp.label === 'High' ? 'Blood pressure is higher than normal.' : 'Blood pressure is slightly high — continue monitoring.')
    m.push(ppbs.label === 'High' ? 'PPBS is higher than normal.' : ppbs.label === 'Slightly High' ? 'PPBS is slightly high.' : 'PPBS is under control.')
    m.push(chol.label === 'Normal' ? 'Cholesterol is under control.' : chol.label === 'High' ? 'Cholesterol needs attention.' : 'Cholesterol is slightly high.')
    m.push(fbs.label === 'High' ? 'FBS is high — review diet and medication.' : fbs.label === 'Slightly High' ? 'FBS is slightly high.' : 'FBS is normal.')
    return m
  }, [records])

  const onAddRecord = (e) => {
    e.preventDefault()
    const { s, d } = parseBP(form.bloodPressure)
    const newRecord = {
      id: editingId || uid(),
      patientName: form.patientName.trim(),
      age: clampNumber(form.age),
      gender: form.gender,
      visitDate: form.visitDate,
      bpSystolic: s,
      bpDiastolic: d,
      fbs: clampNumber(form.fbs),
      ppbs: clampNumber(form.ppbs),
      cholesterol: clampNumber(form.cholesterol),
      notes: String(form.notes || '').trim(),
      medicines: medRows
        .map((m) => ({
          name: String(m.name || '').trim(),
          dosage: String(m.dosage || '').trim(),
          frequency: String(m.frequency || '').trim(),
        }))
        .filter((m) => m.name),
      createdAt: new Date().toISOString(),
    }

    if (!newRecord.patientName) return
    setRecords((prev) => {
      if (!editingId) return [newRecord, ...prev]
      return prev.map((r) => (r.id === editingId ? { ...r, ...newRecord } : r))
    })
    setForm((f) => ({ ...f, bloodPressure: '', fbs: '', ppbs: '', cholesterol: '', notes: '' }))
    setEditingId(null)
    setMedRows([
      {
        id: uid(),
        name: MEDICINES[0].name,
        dosage: MEDICINES[0].defaultDosage,
        frequency: MEDICINES[0].defaultFrequency,
        isEditing: true,
      },
    ])
  }

  const onEdit = (record) => {
    setEditingId(record.id)
    setForm({
      patientName: record.patientName || '',
      age: record.age ?? '',
      gender: record.gender || 'Male',
      visitDate: record.visitDate || new Date().toISOString().slice(0, 10),
      bloodPressure:
        Number.isFinite(record.bpSystolic) && Number.isFinite(record.bpDiastolic)
          ? `${record.bpSystolic}/${record.bpDiastolic}`
          : '',
      fbs: record.fbs ?? '',
      ppbs: record.ppbs ?? '',
      cholesterol: record.cholesterol ?? '',
      notes: record.notes || '',
    })

    const list = Array.isArray(record.medicines) ? record.medicines : []
    setMedRows(
      list.length
        ? list.map((m) => ({
            id: uid(),
            name: m.name,
            dosage: m.dosage || MEDICINES.find((x) => x.name === m.name)?.defaultDosage || '',
            frequency: m.frequency || MEDICINES.find((x) => x.name === m.name)?.defaultFrequency || '',
            isEditing: false,
          }))
        : [
            {
              id: uid(),
              name: MEDICINES[0].name,
              dosage: MEDICINES[0].defaultDosage,
              frequency: MEDICINES[0].defaultFrequency,
              isEditing: true,
            },
          ],
    )
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const onDelete = (id) => {
    setRecords((prev) => prev.filter((r) => r.id !== id))
    if (editingId === id) {
      setEditingId(null)
      setForm((f) => ({ ...f, bloodPressure: '', fbs: '', ppbs: '', cholesterol: '', notes: '' }))
      setMedRows([
        {
          id: uid(),
          name: MEDICINES[0].name,
          dosage: MEDICINES[0].defaultDosage,
          frequency: MEDICINES[0].defaultFrequency,
          isEditing: true,
        },
      ])
    }
  }

  return (
    <PageShell
      accent="blue"
      title="Doctor / Hospital Portal"
      subtitle="Hospital-style dashboard with records, trends, and smart insights"
      actions={<ExportPdfButton records={records} label="Export PDF" />}
    >
      <div className="grid gap-4 md:grid-cols-4">
        <SummaryCard title="Total Patients" value={computed.uniquePatients} sub="Unique names" Icon={Users} tone="blue" />
        <SummaryCard title="High Risk Patients" value={computed.highRisk} sub="Based on latest ranges" Icon={AlertTriangle} tone="red" />
        <SummaryCard title="Upcoming Visits" value={computed.upcoming} sub="Next 7 days" Icon={ClipboardPlus} tone="amber" />
        <SummaryCard title="Average BP (Sys)" value={computed.avgSys} sub="Across all records" Icon={HeartPulse} tone="green" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="card p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">Patient Record Entry</h2>
              <p className="text-sm text-slate-600">Manually enter visit details (saved locally).</p>
            </div>
            <div className="rounded-2xl bg-sky-50 p-3 ring-1 ring-inset ring-sky-200">
              <Stethoscope className="h-5 w-5 text-sky-700" />
            </div>
          </div>

          <form onSubmit={onAddRecord} className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="md:col-span-2">
              <label className="label">Patient Name</label>
              <input
                className="input"
                value={form.patientName}
                onChange={(e) => setForm((f) => ({ ...f, patientName: e.target.value }))}
                placeholder="e.g., Mr. Kumar"
                required
              />
            </div>

            <div>
              <label className="label">Age</label>
              <input
                className="input"
                value={form.age}
                onChange={(e) => setForm((f) => ({ ...f, age: e.target.value }))}
                placeholder="e.g., 68"
                inputMode="numeric"
              />
            </div>

            <div>
              <label className="label">Gender</label>
              <select
                className="input"
                value={form.gender}
                onChange={(e) => setForm((f) => ({ ...f, gender: e.target.value }))}
              >
                <option>Male</option>
                <option>Female</option>
                <option>Other</option>
              </select>
            </div>

            <div>
              <label className="label">Visit Date</label>
              <input
                className="input"
                type="date"
                value={form.visitDate}
                onChange={(e) => setForm((f) => ({ ...f, visitDate: e.target.value }))}
              />
            </div>

            <div>
              <label className="label">Blood Pressure</label>
              <input
                className="input"
                value={form.bloodPressure}
                onChange={(e) => setForm((f) => ({ ...f, bloodPressure: e.target.value }))}
                placeholder="e.g., 119/66"
              />
            </div>

            <div>
              <label className="label">FBS</label>
              <input
                className="input"
                value={form.fbs}
                onChange={(e) => setForm((f) => ({ ...f, fbs: e.target.value }))}
                placeholder="e.g., 131"
                inputMode="numeric"
              />
            </div>

            <div>
              <label className="label">PPBS</label>
              <input
                className="input"
                value={form.ppbs}
                onChange={(e) => setForm((f) => ({ ...f, ppbs: e.target.value }))}
                placeholder="e.g., 215"
                inputMode="numeric"
              />
            </div>

            <div>
              <label className="label">Cholesterol</label>
              <input
                className="input"
                value={form.cholesterol}
                onChange={(e) => setForm((f) => ({ ...f, cholesterol: e.target.value }))}
                placeholder="e.g., 190"
                inputMode="numeric"
              />
            </div>

            <div className="md:col-span-2">
              <label className="label">Notes</label>
              <textarea
                className="input min-h-[90px]"
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                placeholder="Optional clinical notes"
              />
            </div>

            <div className="md:col-span-2 mt-2">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-extrabold text-slate-900">Medicine Entry</h3>
                <button
                  type="button"
                  className="btn btn-soft"
                  onClick={() =>
                    setMedRows((prev) => [
                      ...prev,
                      {
                        id: uid(),
                        name: MEDICINES[0].name,
                        dosage: MEDICINES[0].defaultDosage,
                        frequency: MEDICINES[0].defaultFrequency,
                        isEditing: true,
                      },
                    ])
                  }
                >
                  <Pill className="h-4 w-4" />
                  Add medicine
                </button>
              </div>
              <div className="mt-3 grid gap-3">
                {medRows.map((m) => (
                  <div key={m.id} className="card p-4">
                    <div className="grid grid-cols-1 gap-2 md:grid-cols-[1fr_1fr_1fr_auto]">
                      <div>
                        <label className="label">Medicine</label>
                        <select
                          className="input"
                          value={m.name}
                          onChange={(e) =>
                            setMedRows((prev) =>
                              prev.map((x) => {
                                if (x.id !== m.id) return x
                                const selected = e.target.value
                                const defaults = MEDICINES.find((z) => z.name === selected)
                                return {
                                  ...x,
                                  name: selected,
                                  dosage: defaults?.defaultDosage || x.dosage,
                                  frequency: defaults?.defaultFrequency || x.frequency,
                                }
                              }),
                            )
                          }
                          disabled={!m.isEditing}
                        >
                          {MEDICINES.map((mm) => (
                            <option key={mm.name} value={mm.name}>
                              {mm.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="label">Dosage</label>
                        <input
                          className="input"
                          value={m.dosage}
                          onChange={(e) =>
                            setMedRows((prev) => prev.map((x) => (x.id === m.id ? { ...x, dosage: e.target.value } : x)))
                          }
                          placeholder="e.g., 10 mg"
                          disabled={!m.isEditing}
                        />
                      </div>
                      <div>
                        <label className="label">Frequency</label>
                        <input
                          className="input"
                          value={m.frequency}
                          onChange={(e) =>
                            setMedRows((prev) =>
                              prev.map((x) => (x.id === m.id ? { ...x, frequency: e.target.value } : x)),
                            )
                          }
                          placeholder="e.g., 1-0-1"
                          disabled={!m.isEditing}
                        />
                      </div>
                      <div className="flex items-end gap-2">
                        <button
                          type="button"
                          className="btn btn-soft"
                          onClick={() =>
                            setMedRows((prev) =>
                              prev.map((x) => (x.id === m.id ? { ...x, isEditing: !x.isEditing } : x)),
                            )
                          }
                        >
                          {m.isEditing ? 'Done' : 'Edit'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-soft"
                          onClick={() => setMedRows((prev) => prev.filter((x) => x.id !== m.id))}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="md:col-span-2 mt-4 flex flex-wrap items-center gap-2">
              <button type="submit" className="btn btn-primary">
                <ClipboardPlus className="h-4 w-4" />
                {editingId ? 'Update Record' : 'Save Record'}
              </button>
              {editingId ? (
                <button
                  type="button"
                  className="btn btn-soft"
                  onClick={() => {
                    setEditingId(null)
                    setForm((f) => ({
                      ...f,
                      patientName: '',
                      age: '',
                      gender: 'Male',
                      visitDate: new Date().toISOString().slice(0, 10),
                      bloodPressure: '',
                      fbs: '',
                      ppbs: '',
                      cholesterol: '',
                      notes: '',
                    }))
                    setMedRows([
                      {
                        id: uid(),
                        name: MEDICINES[0].name,
                        dosage: MEDICINES[0].defaultDosage,
                        frequency: MEDICINES[0].defaultFrequency,
                        isEditing: true,
                      },
                    ])
                  }}
                >
                  Cancel Edit
                </button>
              ) : null}
              <button
                type="button"
                className="btn btn-soft"
                onClick={() => {
                  setRecords([])
                }}
              >
                Clear All Local Records
              </button>
              <p className="text-xs text-slate-500">
                Stored in your browser: <span className="font-semibold">{records.length}</span> record(s)
              </p>
            </div>
          </form>
        </div>

        <div className="grid gap-6">
          <div className="card p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">Smart Analysis</h2>
                <p className="text-sm text-slate-600">Automatic interpretation from your latest record.</p>
              </div>
              <div className="rounded-2xl bg-sky-50 p-3 ring-1 ring-inset ring-sky-200">
                <Activity className="h-5 w-5 text-sky-700" />
              </div>
            </div>
            <div className="mt-4 grid gap-2">
              {analysisMessages.map((m) => (
                <div key={m} className="rounded-2xl bg-slate-50 p-3 ring-1 ring-inset ring-slate-200">
                  <p className="text-sm text-slate-800">{m}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="card p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">Trends</h2>
                <p className="text-sm text-slate-600">Clinical trends with monthly/yearly switching.</p>
              </div>
              <div className="rounded-2xl bg-sky-50 p-3 ring-1 ring-inset ring-sky-200">
                <BarChart3 className="h-5 w-5 text-sky-700" />
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                className={trendMode === 'monthly' ? 'btn btn-primary' : 'btn btn-soft'}
                onClick={() => setTrendMode('monthly')}
              >
                Monthly Trends
              </button>
              <button
                type="button"
                className={trendMode === 'yearly' ? 'btn btn-primary' : 'btn btn-soft'}
                onClick={() => setTrendMode('yearly')}
              >
                Yearly Trends
              </button>
            </div>

            <div className="mt-5 grid gap-6">
              <div className="rounded-2xl bg-slate-50 p-4 ring-1 ring-inset ring-slate-200">
                <p className="text-xs font-bold text-slate-700">Systolic & Diastolic BP trend</p>
                <div className="mt-3 h-[220px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="label" />
                      <YAxis />
                      <Tooltip />
                      <Legend />
                      <Line type="monotone" dataKey="systolic" stroke="#0284c7" strokeWidth={2} dot={false} />
                      <Line type="monotone" dataKey="diastolic" stroke="#7c3aed" strokeWidth={2} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-3 rounded-2xl bg-white p-3 text-[11px] leading-relaxed text-slate-600 ring-1 ring-inset ring-slate-200">
                  Systolic BP remains within controlled range with mild fluctuation over time; diastolic trend supports overall BP control assessment.
                </div>
              </div>

              <div className="rounded-2xl bg-slate-50 p-4 ring-1 ring-inset ring-slate-200">
                <p className="text-xs font-bold text-slate-700">FBS trend</p>
                <div className="mt-3 h-[220px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="label" />
                      <YAxis />
                      <Tooltip />
                      <Line type="monotone" dataKey="fbs" stroke="#16a34a" strokeWidth={2} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-3 rounded-2xl bg-white p-3 text-[11px] leading-relaxed text-slate-600 ring-1 ring-inset ring-slate-200">
                  FBS shows intermittent elevation above recommended limits; review fasting control alongside medication adherence and diet.
                </div>
              </div>

              <div className="rounded-2xl bg-slate-50 p-4 ring-1 ring-inset ring-slate-200">
                <p className="text-xs font-bold text-slate-700">PPBS trend</p>
                <div className="mt-3 h-[220px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="label" />
                      <YAxis />
                      <Tooltip />
                      <Line type="monotone" dataKey="ppbs" stroke="#f97316" strokeWidth={2} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-3 rounded-2xl bg-white p-3 text-[11px] leading-relaxed text-slate-600 ring-1 ring-inset ring-slate-200">
                  PPBS trend indicates postprandial control quality; higher peaks suggest poor post-meal glycemic control during certain visits.
                </div>
              </div>

              <div className="rounded-2xl bg-slate-50 p-4 ring-1 ring-inset ring-slate-200">
                <p className="text-xs font-bold text-slate-700">Cholesterol trend</p>
                <div className="mt-3 h-[220px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="label" />
                      <YAxis />
                      <Tooltip />
                      <Line type="monotone" dataKey="cholesterol" stroke="#ef4444" strokeWidth={2} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-3 rounded-2xl bg-white p-3 text-[11px] leading-relaxed text-slate-600 ring-1 ring-inset ring-slate-200">
                  Cholesterol trend supports cardiovascular risk review; gradual increases may warrant dietary reinforcement and statin optimization.
                </div>
              </div>

              <div className="rounded-2xl bg-slate-50 p-4 ring-1 ring-inset ring-slate-200">
                <p className="text-xs font-bold text-slate-700">Combined overall health trend</p>
                <div className="mt-3 h-[220px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="label" />
                      <YAxis />
                      <Tooltip />
                      <Line type="monotone" dataKey="combined" stroke="#0f766e" strokeWidth={2} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-3 rounded-2xl bg-white p-3 text-[11px] leading-relaxed text-slate-600 ring-1 ring-inset ring-slate-200">
                  Combined score is a simple composite derived from BP, sugar, and cholesterol categories; useful for quick longitudinal overview.
                </div>
              </div>

              <div className="rounded-2xl bg-slate-50 p-4 ring-1 ring-inset ring-slate-200">
                <p className="text-xs font-bold text-slate-700">Risk score trend</p>
                <div className="mt-3 h-[220px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="label" />
                      <YAxis />
                      <Tooltip />
                      <Line type="monotone" dataKey="risk" stroke="#be123c" strokeWidth={2} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-3 rounded-2xl bg-white p-3 text-[11px] leading-relaxed text-slate-600 ring-1 ring-inset ring-slate-200">
                  Risk score reflects category-based deviations from recommended ranges; rising trend suggests higher clinical attention and closer follow-up.
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-6 card overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200/70 bg-white p-4">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">Previous Records</h2>
            <p className="text-sm text-slate-600">Latest on top. Medicines shown for each visit.</p>
          </div>
        </div>
        <div className="overflow-auto">
          <table className="min-w-[1100px] w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs font-bold text-slate-600">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Patient</th>
                <th className="px-4 py-3">BP</th>
                <th className="px-4 py-3">FBS</th>
                <th className="px-4 py-3">PPBS</th>
                <th className="px-4 py-3">Cholesterol</th>
                <th className="px-4 py-3">Medicines</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {sorted.length ? (
                sorted.map((r) => (
                  <tr key={r.id} className="border-t border-slate-200/60">
                    <td className="px-4 py-3">{formatDateShort(r.visitDate)}</td>
                    <td className="px-4 py-3 font-semibold text-slate-900">{r.patientName || '—'}</td>
                    <td className="px-4 py-3">
                      {Number.isFinite(r.bpSystolic) && Number.isFinite(r.bpDiastolic)
                        ? `${r.bpSystolic}/${r.bpDiastolic}`
                        : '—'}
                    </td>
                    <td className="px-4 py-3">{Number.isFinite(r.fbs) ? r.fbs : '—'}</td>
                    <td className="px-4 py-3">{Number.isFinite(r.ppbs) ? r.ppbs : '—'}</td>
                    <td className="px-4 py-3">{Number.isFinite(r.cholesterol) ? r.cholesterol : '—'}</td>
                    <td className="px-4 py-3">
                      {Array.isArray(r.medicines) && r.medicines.length ? (
                        <div className="flex flex-wrap gap-1">
                          {r.medicines.map((m, i) => (
                            <span key={`${m.name}_${i}`} className="pill bg-white text-slate-700 ring-slate-200">
                              <Pill className="h-3.5 w-3.5" />
                              {m.name}
                              {m.dosage ? <span className="text-slate-500">{m.dosage}</span> : null}
                              {m.frequency ? <span className="text-slate-500">({m.frequency})</span> : null}
                            </span>
                          ))}
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <button type="button" className="btn btn-soft" onClick={() => onEdit(r)}>
                          Edit
                        </button>
                        <button type="button" className="btn btn-soft" onClick={() => onDelete(r.id)}>
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td className="px-4 py-6 text-slate-600" colSpan={8}>
                    No records yet. Add a record using the form above.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </PageShell>
  )
}

function ElderPortal({ records }) {
  const latest = useMemo(
    () => [...records].sort((a, b) => String(a.visitDate).localeCompare(String(b.visitDate))).at(-1),
    [records],
  )
  const prev = useMemo(() => {
    const sorted = [...records].sort((a, b) => String(a.visitDate).localeCompare(String(b.visitDate)))
    return sorted.length >= 2 ? sorted[sorted.length - 2] : null
  }, [records])

  const bp = statusForBP(latest?.bpSystolic, latest?.bpDiastolic)
  const fbs = statusForNumber('FBS', latest?.fbs)
  const ppbs = statusForNumber('PPBS', latest?.ppbs)
  const chol = statusForNumber('Cholesterol', latest?.cholesterol)

  const bigSummary = useMemo(() => {
    if (!latest) return 'No health records yet. Ask your doctor/caretaker to add a visit record.'

    const sugarHigh = fbs.label === 'High' || ppbs.label === 'High'
    const bothSugarHigh = fbs.label === 'High' && ppbs.label === 'High'
    const allNormal =
      bp.label === 'Normal' && fbs.label === 'Normal' && ppbs.label === 'Normal' && chol.label === 'Normal'

    if (allNormal) {
      return 'All major health values are stable. Continue current medicines and regular checkups.'
    }

    if (bp.label === 'Normal' && sugarHigh) {
      return 'Blood pressure is under control, but sugar levels are still high. Continue medicines and reduce sugar intake.'
    }

    if ((bp.label === 'High' || bp.label === 'Slightly High' || bp.label === 'Moderate') && chol.label === 'High') {
      return 'Blood pressure and cholesterol are above normal. Diet control and regular monitoring are needed.'
    }

    if (bothSugarHigh) {
      return 'Both fasting and post-meal sugar levels are high. Medicines and food habits should be reviewed.'
    }

    if (chol.label === 'High' && bp.label !== 'High' && !sugarHigh) {
      return 'Cholesterol is above normal and may require diet changes and medicine review.'
    }

    const notes = []
    if (bp.label === 'High') notes.push('Blood pressure is high.')
    else if (bp.label === 'Slightly High' || bp.label === 'Moderate') notes.push('Blood pressure is slightly high.')
    else if (bp.label === 'Low') notes.push('Blood pressure is low.')

    if (fbs.label === 'High') notes.push('Fasting sugar is high.')
    else if (fbs.label === 'Slightly High' || fbs.label === 'Moderate') notes.push('Fasting sugar is slightly high.')
    else if (fbs.label === 'Low') notes.push('Fasting sugar is low.')

    if (ppbs.label === 'High') notes.push('Sugar after food is high.')
    else if (ppbs.label === 'Slightly High' || ppbs.label === 'Moderate') notes.push('Sugar after food is slightly high.')
    else if (ppbs.label === 'Low') notes.push('Sugar after food is low.')

    if (chol.label === 'High') notes.push('Cholesterol is high.')
    else if (chol.label === 'Slightly High' || chol.label === 'Moderate') notes.push('Cholesterol is slightly high.')
    else if (chol.label === 'Low') notes.push('Cholesterol is low.')

    notes.push('Continue medicines regularly and attend your next visit.')
    if (bp.label === 'Low' || fbs.label === 'Low' || ppbs.label === 'Low') {
      notes.push('If you feel dizzy or weak, contact your doctor.')
    }
    return notes.join(' ')
  }, [latest, bp.label, fbs.label, ppbs.label, chol.label])

  const nextVisit = useMemo(() => {
    if (!latest?.visitDate) return '—'
    const d = new Date(latest.visitDate)
    if (Number.isNaN(d.getTime())) return '—'
    d.setDate(d.getDate() + 30)
    return d.toISOString().slice(0, 10)
  }, [latest?.visitDate])

  const trendData = useMemo(() => {
    const list = [...records].sort((a, b) => String(a.visitDate).localeCompare(String(b.visitDate))).slice(-6)
    return list.map((r) => ({
      month: r.visitDate ? r.visitDate.slice(5, 7) : '—',
      bp: Number.isFinite(r.bpSystolic) ? r.bpSystolic : null,
      sugar: Number.isFinite(r.ppbs) ? r.ppbs : Number.isFinite(r.fbs) ? r.fbs : null,
    }))
  }, [records])

  const StatusCard = ({ title, value, status }) => (
    <div className="card p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-lg font-extrabold text-slate-900">{title}</p>
          <p className="mt-2 text-4xl font-extrabold tracking-tight text-slate-900">{value}</p>
          <p className="mt-2 text-lg font-bold">{status.label}</p>
          <p className="mt-1 text-base text-slate-600">{status.message}</p>
        </div>
        <div className={`rounded-2xl px-4 py-2 text-base font-extrabold ring-1 ring-inset ${toneStyles(status.tone)}`}>
          {status.label}
        </div>
      </div>
    </div>
  )

  return (
    <PageShell
      accent="green"
      title="Elder / Patient Portal"
      subtitle="Large text, simple cards, and minimal clutter"
      actions={<ExportPdfButton records={records} label="Download PDF" />}
    >
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card p-6">
          <h2 className="text-2xl font-extrabold text-slate-900">Hello{latest?.patientName ? `, ${latest.patientName}` : ''}</h2>
          <p className="mt-2 text-lg text-slate-600">
            This page shows your latest health status in an easy-to-read format.
          </p>
          <div className="mt-4 grid gap-2 md:grid-cols-2">
            <div className="rounded-2xl bg-white p-4 ring-1 ring-inset ring-slate-200">
              <p className="text-base font-bold text-slate-900">Next Visit</p>
              <p className="mt-2 text-2xl font-extrabold text-emerald-700">{formatDateShort(nextVisit)}</p>
              <p className="mt-1 text-base text-slate-600">Please don’t miss it.</p>
            </div>
            <div className="rounded-2xl bg-white p-4 ring-1 ring-inset ring-slate-200">
              <p className="text-base font-bold text-slate-900">Medicine Reminder</p>
              <div className="mt-2 grid gap-2">
                {latest?.medicines?.length ? (
                  latest.medicines.slice(0, 4).map((m, i) => (
                    <div key={`${m.name}_${i}`} className="flex items-center justify-between rounded-2xl bg-emerald-50 px-4 py-3 ring-1 ring-inset ring-emerald-200">
                      <p className="text-lg font-extrabold text-emerald-900">{m.name}</p>
                      <p className="text-lg font-extrabold text-emerald-800">{m.frequency || '—'}</p>
                    </div>
                  ))
                ) : (
                  <p className="text-lg text-slate-600">No medicines listed yet.</p>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="card p-6">
          <h2 className="text-2xl font-extrabold text-slate-900">Health Summary</h2>
          <p className="mt-3 rounded-2xl bg-slate-50 p-5 text-xl font-bold text-slate-900 ring-1 ring-inset ring-slate-200">
            {bigSummary}
          </p>
          {prev ? (
            <p className="mt-3 text-base text-slate-600">
              Compared to previous visit on <span className="font-bold">{formatDateShort(prev.visitDate)}</span>.
            </p>
          ) : (
            <p className="mt-3 text-base text-slate-600">Add more visits to see comparisons over time.</p>
          )}
        </div>
      </div>

      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        <StatusCard
          title="BP Status"
          value={
            Number.isFinite(latest?.bpSystolic) && Number.isFinite(latest?.bpDiastolic)
              ? `${latest.bpSystolic}/${latest.bpDiastolic}`
              : '—'
          }
          status={bp}
        />
        <StatusCard title="FBS Status" value={Number.isFinite(latest?.fbs) ? `${latest.fbs}` : '—'} status={fbs} />
        <StatusCard title="PPBS Status" value={Number.isFinite(latest?.ppbs) ? `${latest.ppbs}` : '—'} status={ppbs} />
        <StatusCard
          title="Cholesterol Status"
          value={Number.isFinite(latest?.cholesterol) ? `${latest.cholesterol}` : '—'}
          status={chol}
        />
      </div>

      <div className="mt-6 card p-6">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl font-extrabold text-slate-900">Health Trend Graph</h2>
            <p className="mt-1 text-lg text-slate-600">Simple trend for BP and sugar (last visits).</p>
          </div>
          <div className="rounded-2xl bg-emerald-50 p-3 ring-1 ring-inset ring-emerald-200">
            <Activity className="h-6 w-6 text-emerald-700" />
          </div>
        </div>
        <div className="mt-4 h-64">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={trendData}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="month" />
              <YAxis />
              <Tooltip />
              <Legend />
              <Line type="monotone" dataKey="bp" name="BP (Systolic)" stroke="#16a34a" strokeWidth={3} dot={false} />
              <Line type="monotone" dataKey="sugar" name="Sugar" stroke="#f59e0b" strokeWidth={3} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </PageShell>
  )
}

function CaretakerPortal({ records }) {
  const [trendMode, setTrendMode] = useState('monthly') // 'monthly' | 'yearly'
  const sorted = useMemo(
    () => [...records].sort((a, b) => String(a.visitDate).localeCompare(String(b.visitDate))),
    [records],
  )
  const latest = sorted.at(-1) || null
  const prev = sorted.length >= 2 ? sorted.at(-2) : null

  const deltas = useMemo(() => {
    const d = (a, b) => (Number.isFinite(a) && Number.isFinite(b) ? a - b : null)
    return {
      bp: d(latest?.bpSystolic, prev?.bpSystolic),
      sugar: d(latest?.ppbs ?? latest?.fbs, prev?.ppbs ?? prev?.fbs),
      chol: d(latest?.cholesterol, prev?.cholesterol),
    }
  }, [latest, prev])

  const risk = useMemo(() => {
    if (!latest) return { label: 'Unknown', tone: 'slate', message: 'Add records to calculate risk.' }
    const highCount = [statusForBP(latest.bpSystolic, latest.bpDiastolic), statusForNumber('FBS', latest.fbs), statusForNumber('PPBS', latest.ppbs), statusForNumber('Cholesterol', latest.cholesterol)].filter(
      (s) => s.label === 'High',
    ).length
    const slightCount = [statusForBP(latest.bpSystolic, latest.bpDiastolic), statusForNumber('FBS', latest.fbs), statusForNumber('PPBS', latest.ppbs), statusForNumber('Cholesterol', latest.cholesterol)].filter(
      (s) => s.label === 'Slightly High',
    ).length
    if (highCount >= 2) return { label: 'High Risk', tone: 'red', message: 'Multiple readings are high. Consider earlier review.' }
    if (highCount === 1 || slightCount >= 2) return { label: 'Moderate Risk', tone: 'amber', message: 'Some readings need attention and monitoring.' }
    return { label: 'Low Risk', tone: 'green', message: 'Most readings are under control. Continue routine monitoring.' }
  }, [latest])

  const alerts = useMemo(() => {
    if (!latest) return ['No records yet. Add a record in Doctor Portal.']
    const msgs = []
    if (prev && Number.isFinite(deltas.sugar)) {
      const diff = Math.round(deltas.sugar)
      if (diff >= 20) msgs.push(`PPBS increased by ${diff} points.`)
      else if (diff <= -20) msgs.push(`Sugar improved by ${Math.abs(diff)} points.`)
    }
    if (prev && Number.isFinite(deltas.bp)) {
      const diff = Math.round(deltas.bp)
      if (diff >= 10) msgs.push(`Blood pressure increased by ${diff} points.`)
      else if (diff <= -10) msgs.push(`Blood pressure improved this month.`)
    }
    msgs.push('Do not miss next hospital visit.')
    return msgs
  }, [latest, prev, deltas.bp, deltas.sugar])

  const adherence = useMemo(() => {
    const meds = latest?.medicines || []
    if (!meds.length) return []
    // demo adherence based on deterministic hash of name
    return meds.map((m) => {
      const base = Array.from(m.name).reduce((a, ch) => a + ch.charCodeAt(0), 0)
      const pct = 60 + (base % 41) // 60..100
      return { name: m.name, pct }
    })
  }, [latest?.medicines])

  const trend = useMemo(() => {
    const base = trendMode === 'yearly' ? toYearlySeries(sorted) : toMonthlySeries(sorted)
    return base.map((x) => {
      const r = x.record || {}
      const risk = computeRiskScore(r)
      const combined = risk == null ? null : 100 - risk
      const adherenceAvg = Array.isArray(r.medicines) && r.medicines.length ? Math.min(100, 60 + (r.medicines.length * 3)) : null
      return {
        label: x.label,
        systolic: r.bpSystolic ?? null,
        diastolic: r.bpDiastolic ?? null,
        sugar: r.ppbs ?? r.fbs ?? null,
        fbs: r.fbs ?? null,
        ppbs: r.ppbs ?? null,
        cholesterol: r.cholesterol ?? null,
        combined,
        risk,
        adherenceAvg,
      }
    })
  }, [sorted, trendMode])

  return (
    <PageShell
      accent="orange"
      title="Caretaker / Family Portal"
      subtitle="Understand changes, alerts, adherence, and risk"
      actions={<ExportPdfButton records={records} label="Download Report" />}
    >
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="card p-5 lg:col-span-2">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">Latest Health Summary</h2>
              <p className="text-sm text-slate-600">Quick overview for family members.</p>
            </div>
            <div className="rounded-2xl bg-orange-50 p-3 ring-1 ring-inset ring-orange-200">
              <Users className="h-5 w-5 text-orange-700" />
            </div>
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-3">
            <div className="rounded-2xl bg-white p-4 ring-1 ring-inset ring-slate-200">
              <p className="text-xs font-semibold text-slate-600">Current BP</p>
              <p className="mt-2 text-xl font-extrabold text-slate-900">
                {Number.isFinite(latest?.bpSystolic) && Number.isFinite(latest?.bpDiastolic)
                  ? `${latest.bpSystolic}/${latest.bpDiastolic}`
                  : '—'}
              </p>
              <p className="mt-1 text-xs text-slate-600">
                Prev: {Number.isFinite(prev?.bpSystolic) ? `${prev.bpSystolic}/${prev.bpDiastolic ?? '—'}` : '—'}
              </p>
            </div>
            <div className="rounded-2xl bg-white p-4 ring-1 ring-inset ring-slate-200">
              <p className="text-xs font-semibold text-slate-600">Current Sugar</p>
              <p className="mt-2 text-xl font-extrabold text-slate-900">
                {Number.isFinite(latest?.ppbs) ? latest.ppbs : Number.isFinite(latest?.fbs) ? latest.fbs : '—'}
              </p>
              <p className="mt-1 text-xs text-slate-600">
                Prev: {Number.isFinite(prev?.ppbs) ? prev.ppbs : Number.isFinite(prev?.fbs) ? prev.fbs : '—'}
              </p>
            </div>
            <div className="rounded-2xl bg-white p-4 ring-1 ring-inset ring-slate-200">
              <p className="text-xs font-semibold text-slate-600">Cholesterol</p>
              <p className="mt-2 text-xl font-extrabold text-slate-900">{Number.isFinite(latest?.cholesterol) ? latest.cholesterol : '—'}</p>
              <p className="mt-1 text-xs text-slate-600">Prev: {Number.isFinite(prev?.cholesterol) ? prev.cholesterol : '—'}</p>
            </div>
          </div>
        </div>

        <div className="card p-5">
          <h2 className="text-lg font-extrabold text-slate-900">Risk Indicator</h2>
          <div className={`mt-3 rounded-2xl p-4 ring-1 ring-inset ${toneStyles(risk.tone)}`}>
            <p className="text-base font-extrabold">{risk.label}</p>
            <p className="mt-1 text-sm">{risk.message}</p>
          </div>
          <div className="mt-4">
            <h3 className="text-sm font-extrabold text-slate-900">Alerts</h3>
            <div className="mt-2 grid gap-2">
              {alerts.map((a, i) => (
                <div key={`${a}_${i}`} className="rounded-2xl bg-slate-50 p-3 ring-1 ring-inset ring-slate-200">
                  <p className="text-sm text-slate-800">{a}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="card p-5">
          <h2 className="text-lg font-extrabold text-slate-900">Medicine Adherence</h2>
          <p className="text-sm text-slate-600">Demo progress bars (for presentation).</p>
          <div className="mt-4 grid gap-3">
            {adherence.length ? (
              adherence.map((a) => (
                <div key={a.name} className="rounded-2xl bg-white p-4 ring-1 ring-inset ring-slate-200">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm font-extrabold text-slate-900">{a.name}</p>
                    <p className="text-sm font-extrabold text-slate-700">{a.pct}%</p>
                  </div>
                  <div className="mt-3 h-3 w-full rounded-full bg-slate-100 ring-1 ring-inset ring-slate-200">
                    <div
                      className="h-3 rounded-full bg-gradient-to-r from-emerald-500 to-lime-500"
                      style={{ width: `${a.pct}%` }}
                    />
                  </div>
                  <p className="mt-2 text-xs text-slate-600">
                    {a.pct >= 90
                      ? `${a.name} adherence is very good.`
                      : a.pct >= 75
                        ? `${a.name} adherence is average and may need reminders.`
                        : `${a.name} adherence is moderate and should improve.`}
                  </p>
                </div>
              ))
            ) : (
              <p className="text-sm text-slate-600">No medicines listed in the latest record.</p>
            )}
          </div>
        </div>

        <div className="card p-5">
          <h2 className="text-lg font-extrabold text-slate-900">Monthly Trend Charts</h2>
          <p className="text-sm text-slate-600">Switch between monthly and yearly view.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              className={trendMode === 'monthly' ? 'btn btn-primary' : 'btn btn-soft'}
              onClick={() => setTrendMode('monthly')}
            >
              Monthly Trends
            </button>
            <button
              type="button"
              className={trendMode === 'yearly' ? 'btn btn-primary' : 'btn btn-soft'}
              onClick={() => setTrendMode('yearly')}
            >
              Yearly Trends
            </button>
          </div>
          <div className="mt-4 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trend}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="label" />
                <YAxis />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="systolic" name="Systolic BP" stroke="#0284c7" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="diastolic" name="Diastolic BP" stroke="#7c3aed" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="sugar" name="Sugar" stroke="#f97316" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="cholesterol" name="Cholesterol" stroke="#ef4444" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 grid gap-2 text-xs text-slate-600">
            <p>Blood pressure has stayed mostly stable over the last few months.</p>
            <p>Sugar levels may rise during some periods and improve later.</p>
            <p>Cholesterol changes slowly and may need attention if it keeps increasing.</p>
          </div>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="card p-5">
          <h2 className="text-lg font-extrabold text-slate-900">Combined Health Trend</h2>
          <p className="text-sm text-slate-600">One line to summarize overall improvement.</p>
          <div className="mt-4 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trend}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="label" />
                <YAxis />
                <Tooltip />
                <Line type="monotone" dataKey="combined" name="Overall Health" stroke="#0f766e" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-2 text-xs text-slate-600">Overall health score improves when more values fall into the normal range.</p>
        </div>

        <div className="card p-5">
          <h2 className="text-lg font-extrabold text-slate-900">Risk Score Trend</h2>
          <p className="text-sm text-slate-600">Higher means more values are out of range.</p>
          <div className="mt-4 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trend}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="label" />
                <YAxis />
                <Tooltip />
                <Line type="monotone" dataKey="risk" name="Risk Score" stroke="#be123c" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-2 text-xs text-slate-600">If risk keeps rising, consider an earlier review and stronger reminders for medicines and diet.</p>
        </div>
      </div>

      <div className="mt-6 card p-5">
        <h2 className="text-lg font-extrabold text-slate-900">Medicine Adherence Trend</h2>
        <p className="text-sm text-slate-600">Simple demo trend (average adherence indicator).</p>
        <div className="mt-4 h-56">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={trend}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="label" />
              <YAxis />
              <Tooltip />
              <Line type="monotone" dataKey="adherenceAvg" name="Adherence" stroke="#16a34a" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-2 text-xs text-slate-600">Higher adherence generally supports better sugar/BP control over time.</p>
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-3">
        <div className="card p-5">
          <h3 className="text-sm font-extrabold text-slate-900">Current BP vs Previous BP</h3>
          <p className="mt-2 text-2xl font-extrabold text-slate-900">
            {Number.isFinite(deltas.bp) ? `${deltas.bp > 0 ? '+' : ''}${Math.round(deltas.bp)} sys` : '—'}
          </p>
          <p className="mt-1 text-sm text-slate-600">{deltas.bp == null ? 'Add 2 visits for comparison.' : 'Difference in systolic BP.'}</p>
        </div>
        <div className="card p-5">
          <h3 className="text-sm font-extrabold text-slate-900">Current Sugar vs Previous Sugar</h3>
          <p className="mt-2 text-2xl font-extrabold text-slate-900">
            {Number.isFinite(deltas.sugar) ? `${deltas.sugar > 0 ? '+' : ''}${Math.round(deltas.sugar)}` : '—'}
          </p>
          <p className="mt-1 text-sm text-slate-600">{deltas.sugar == null ? 'Add 2 visits for comparison.' : 'Difference in sugar reading.'}</p>
        </div>
        <div className="card p-5">
          <h3 className="text-sm font-extrabold text-slate-900">Cholesterol Change</h3>
          <p className="mt-2 text-2xl font-extrabold text-slate-900">
            {Number.isFinite(deltas.chol) ? `${deltas.chol > 0 ? '+' : ''}${Math.round(deltas.chol)}` : '—'}
          </p>
          <p className="mt-1 text-sm text-slate-600">{deltas.chol == null ? 'Add 2 visits for comparison.' : 'Difference in cholesterol.'}</p>
        </div>
      </div>
    </PageShell>
  )
}

function AnimatedRoutes({ records, setRecords }) {
  const location = useLocation()
  return (
    <AnimatePresence mode="wait">
      <Routes location={location} key={location.pathname}>
        <Route path="/" element={<HomePage />} />
        <Route path="/doctor" element={<DoctorPortal records={records} setRecords={setRecords} />} />
        <Route path="/elder" element={<ElderPortal records={records} />} />
        <Route path="/caretaker" element={<CaretakerPortal records={records} />} />
        <Route
          path="*"
          element={
            <div className="min-h-screen bg-slate-50">
              <div className="mx-auto max-w-3xl px-4 py-16">
                <div className="card p-8 text-center">
                  <p className="text-xl font-extrabold text-slate-900">Page not found</p>
                  <p className="mt-2 text-slate-600">Go back to the homepage.</p>
                  <Link className="btn btn-primary mt-5" to="/">
                    Return Home
                  </Link>
                </div>
              </div>
            </div>
          }
        />
      </Routes>
    </AnimatePresence>
  )
}

export default function App() {
  const { records, setRecords } = useLocalStorageRecords()
  return (
    <BrowserRouter>
      <AnimatedRoutes records={records} setRecords={setRecords} />
    </BrowserRouter>
  )
}
