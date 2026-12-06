import { useState, useMemo } from 'react'
import { useCurrentUser, useTransactions, useAccountsWithDeleted, useCategories, useCategoriesWithDeleted, useCashiers } from '../db/hooks'
import { refLabel } from '../db/refs'
import { cn, Card, CardHeader, CardTitle, CardContent, Button, Badge, Select, EmptyState } from '../components/ui'
import { formatCurrency, centsToDisplay } from '../utils/currency'
import { toISODate, formatDate } from '../utils/dates'
import { computeDailyBalance } from '../utils/balanceTrend'
import { useHideBalance, maskAmount } from '../hooks/useHideBalance'
import { startOfMonth, endOfMonth, subMonths, differenceInMonths, subDays } from 'date-fns'
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, PieChart, Pie, Cell, Legend,
} from 'recharts'
import { Download, RefreshCw, Calendar, TrendingUp, TrendingDown, MapPin, Users, DollarSign } from 'lucide-react'
import { TxnMap } from '../components/TxnMap'

type ChartType = 'balance' | 'pie'

const CHART_TYPES: { value: ChartType; label: string }[] = [
  { value: 'balance', label: 'Balance Over Time' },
  { value: 'pie', label: 'Expense Category Breakdown' },
]

const REPORT_PERIODS = [
  { value: '7d', label: 'Last 7 Days' },
  { value: '30d', label: 'Last 30 Days' },
  { value: '90d', label: 'Last 90 Days' },
  { value: '6m', label: 'Last 6 Months' },
  { value: '1y', label: 'Last Year' },
  { value: 'all', label: 'All Time' },
]

const MAP_PROVIDERS = [
  { value: 'openstreetmap', label: 'OpenStreetMap', icon: MapPin },
  { value: 'google', label: 'Google Maps', icon: MapPin },
]

export function ReportsSection() {
  const { user, userId } = useCurrentUser()
  const currency = user?.currency || 'IDR'
  const transactions = useTransactions(userId)
  const accountsAll = useAccountsWithDeleted(userId)
  const categories = useCategories(userId)
  const categoriesAll = useCategoriesWithDeleted(userId)
  const { hidden } = useHideBalance()
  const [chartType, setChartType] = useState<ChartType>('balance')
  const [period, setPeriod] = useState('30d')
  const [customStart, setCustomStart] = useState('')
  const [customEnd, setCustomEnd] = useState('')
  const [mapProvider, setMapProvider] = useState<'openstreetmap' | 'google'>('openstreetmap')

  // Rentang periode. start null = Semua waktu (tanpa batas awal).
  const range = useMemo(() => {
    const now = new Date()
    switch (period) {
      case '7d':
        return { start: subDays(now, 7), end: now }
      case '30d':
        return { start: subDays(now, 30), end: now }
      case '90d':
        return { start: subDays(now, 90), end: now }
      case '6m':
        return { start: subMonths(now, 6), end: now }
      case '1y':
        return { start: subMonths(now, 12), end: now }
      case 'all':
        return { start: null, end: now }
      default: // custom
        return {
          start: customStart ? new Date(customStart) : subMonths(now, 1),
          end: customEnd ? new Date(customEnd) : now,
        }
    }
  }, [period, customStart, customEnd])

  // Filter transactions by period
  const filteredTxns = useMemo(() => {
    if (!transactions) return []
    const { start, end } = range
    return transactions.filter(t => {
      const txDate = new Date(t.date)
      return (!start || txDate >= start) && txDate <= end
    })
  }, [transactions, range])

  // Saldo harian: satu titik per hari dalam periode (akun sama dengan Total Balance)
  const balanceData = useMemo(() => {
    if (!transactions || !accountsAll) return []
    const endIso = toISODate(range.end)
    let startIso: string
    if (range.start) {
      startIso = toISODate(range.start)
    } else {
      // Semua waktu: mulai dari transaksi paling awal (util membatasi ke 366 hari)
      const earliest = filteredTxns.map(t => t.date.slice(0, 10)).sort()[0]
      startIso = earliest ?? toISODate(subDays(range.end, 29))
    }
    return computeDailyBalance(transactions, accountsAll.map(a => a.id), startIso, endIso)
  }, [transactions, accountsAll, filteredTxns, range])

  // Label sumbu X: tampilkan tiap n hari bila titik banyak agar tidak bertumpuk
  const labelStep = balanceData.length > 15 ? Math.ceil(balanceData.length / 8) : 1

  // Located transactions (for map)
  const locatedTxns = useMemo(() => {
    if (!filteredTxns) return []
    return filteredTxns.filter(tx => tx.latitude !== null && tx.longitude !== null)
  }, [filteredTxns])

  // Map bounds for located transactions
  const mapBounds = useMemo(() => {
    if (!locatedTxns || locatedTxns.length === 0) return null
    const lats = locatedTxns.map(t => t.latitude).filter((lat): lat is number => lat !== null)
    const longs = locatedTxns.map(t => t.longitude).filter((lng): lng is number => lng !== null)
    if (lats.length === 0 || longs.length === 0) return null
    return {
      minLat: Math.min(...lats),
      maxLat: Math.max(...lats),
      minLng: Math.min(...longs),
      maxLng: Math.max(...longs)
    }
  }, [locatedTxns])

  // Padded view bounds — shared by the map tiles and the pin positions so pins align with the map
  const mapViewBounds = useMemo(() => {
    if (!mapBounds) return null
    const padLat = Math.max((mapBounds.maxLat - mapBounds.minLat) * 0.1, 0.005)
    const padLng = Math.max((mapBounds.maxLng - mapBounds.minLng) * 0.1, 0.005)
    return {
      minLat: mapBounds.minLat - padLat,
      maxLat: mapBounds.maxLat + padLat,
      minLng: mapBounds.minLng - padLng,
      maxLng: mapBounds.maxLng + padLng,
    }
  }, [mapBounds])

  // Category breakdown
  const categoryBreakdown = useMemo(() => {
    if (filteredTxns.length === 0) return []

    const byCat: Record<string, number> = {}

    for (const tx of filteredTxns) {
      if (tx.type !== 'expense') continue
      const catId = tx.categoryId || 'uncategorized'
      byCat[catId] = (byCat[catId] || 0) + tx.amount
    }

    return Object.entries(byCat)
      .map(([catId, value]) => {
        // Termasuk kategori terhapus: nilainya tetap muncul dengan label "(kategori dihapus)".
        const cat = categoriesAll?.find(c => c.id === catId)
        return {
          name: catId === 'uncategorized' ? catId : refLabel(categoriesAll, catId, 'kategori') || catId,
          value,
          color: cat?.color || '#6B7280'
        }
      })
      .sort((a, b) => b.value - a.value)
  }, [filteredTxns, categoriesAll])

  // Summary stats
  const stats = useMemo(() => {
    if (filteredTxns.length === 0) return { income: 0, expense: 0, net: 0, count: 0 }
    const income = filteredTxns.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0)
    const expense = filteredTxns.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0)
    return { income, expense, net: income - expense, count: filteredTxns.length }
  }, [filteredTxns])

  // Export CSV
  const exportCsv = () => {
    if (!filteredTxns.length) return
    // Properly escape CSV fields (handles commas and quotes)
    const escape = (val: string | number | null | undefined): string => {
      const s = val == null ? '' : String(val)
      const needsQuote = s.includes(',') || s.includes('"') || s.includes('\n')
      return needsQuote ? '"' + s.replace(/"/g, '""') + '"' : s
    }
    const header = 'Date,Description,Category,Type,Amount,Account,Location,Latitude,Longitude\n'
    const rows = filteredTxns.map(tx => {
      const catName = tx.categoryId ? refLabel(categoriesAll, tx.categoryId, 'kategori') : 'Uncategorized'
      return `${escape(tx.date)},${escape(tx.description)},${escape(catName)},${escape(tx.type)},${escape(tx.amount)},${escape(tx.accountId)},${escape(tx.location || '')},${escape(tx.latitude ?? '')},${escape(tx.longitude ?? '')}`
    }).join('\n')
    const blob = new Blob([header + rows], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `nabung-export-${toISODate(new Date())}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-6">
      {/* Controls */}
      <div className="flex flex-wrap items-center gap-3">
        <Select
          label="Period"
          value={period}
          onChange={e => setPeriod(e.target.value as any)}
          className="w-36"
        >
          {REPORT_PERIODS.map(p => (
            <option key={p.value} value={p.value}>{p.label}</option>
          ))}
        </Select>

        <Select
          label="Chart"
          value={chartType}
          onChange={e => setChartType(e.target.value as ChartType)}
          className="w-64"
        >
          {CHART_TYPES.map(c => (
            <option key={c.value} value={c.value}>{c.label}</option>
          ))}
        </Select>

        <div className="ml-auto flex gap-2">
          <Button variant="outline" size="sm" onClick={exportCsv} disabled={!filteredTxns.length}>
            <Download className="w-4 h-4 mr-1" /> Export CSV
          </Button>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Period</p>
            <p className="text-lg font-medium text-foreground mt-1">
              {period === 'custom' ? `${customStart || '—'} to ${customEnd || '—'}` : REPORT_PERIODS.find(p => p.value === period)?.label}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Transactions</p>
            <p className="text-lg font-bold text-foreground mt-1">{stats.count}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-1.5 text-sm text-muted-foreground mb-1">
              <TrendingUp className="w-3.5 h-3.5 text-income" />
              <span>Income</span>
            </div>
            <p className="text-xl font-bold text-income font-mono mt-0.5">
              {maskAmount(formatCurrency(stats.income, currency), hidden)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-1.5 text-sm text-muted-foreground mb-1">
              <TrendingDown className="w-3.5 h-3.5 text-expense" />
              <span>Expense</span>
            </div>
            <p className="text-xl font-bold text-expense font-mono mt-0.5">
              {maskAmount(formatCurrency(stats.expense, currency), hidden)}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Map Section */}
      <Card className="mb-4">
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="text-base">
              Transaction Map
            </CardTitle>
            <Select
              value={mapProvider}
              onChange={e => setMapProvider(e.target.value as any)}
              className="w-32"
            >
              {MAP_PROVIDERS.map(provider => (
                <option key={provider.value} value={provider.value}>
                  {provider.label}
                </option>
              ))}
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          {locatedTxns.length === 0 ? (
            <div className="flex flex-col items-center justify-center text-center text-muted-foreground py-10">
              <MapPin className="w-10 h-10 text-primary mb-2" />
              <p className="font-medium">No transactions with location data for this period</p>
              <small className="block mt-1">
                Enable location detection when adding transactions to see them on the map
              </small>
            </div>
          ) : (
            <div className="h-[400px] relative rounded-xl overflow-hidden border border-border z-0">
              {mapViewBounds ? (
                <TxnMap
                  locatedTxns={locatedTxns}
                  bounds={mapViewBounds}
                  mapProvider={mapProvider}
                  currency={currency}
                  hidden={hidden}
                />
              ) : (
                // Fallback if bounds calculation failed
                <div className="absolute inset-0 flex items-center justify-center">
                  <div className="text-center">
                    <MapPin className="w-10 h-10 text-primary mb-2" />
                    <p className="font-medium">{locatedTxns.length} located transactions</p>
                    <p className="text-sm text-muted-foreground">
                      Unable to calculate map bounds
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Chart */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {chartType === 'balance' ? 'Balance Over Time' : 'Expense Category Breakdown'}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {chartType === 'pie' ? (
            categoryBreakdown.length > 0 ? (
              <div className="h-[300px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={categoryBreakdown}
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={100}
                      paddingAngle={2}
                      dataKey="value"
                    >
                      {categoryBreakdown.map((entry, i) => (
                        <Cell key={i} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                    // @ts-expect-error - recharts Formatter type is too restrictive
                    formatter={(v: number | string | undefined) => [maskAmount(v ? formatCurrency(typeof v === 'number' ? v : parseFloat(v as string), currency) : '-', hidden), 'Amount']} />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-[300px] flex items-center justify-center text-muted-foreground">
                No expense data for this period
              </div>
            )
          ) : (
            balanceData.length > 0 ? (
              <div className="h-[300px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={balanceData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                    <XAxis
                      dataKey="date"
                      tickFormatter={d => formatDate(String(d), 'd MMM')}
                      interval={labelStep - 1}
                      stroke="var(--color-muted-foreground)"
                      fontSize={11}
                    />
                    <YAxis
                      stroke="var(--color-muted-foreground)"
                      fontSize={11}
                      tickFormatter={v => maskAmount(formatCurrency(v, currency), hidden)}
                    />
                    <Tooltip
                      contentStyle={{
                        background: 'var(--color-card)',
                        border: '1px solid var(--color-border)',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                      labelFormatter={label => formatDate(String(label), 'EEEE, d MMMM yyyy')}
                      formatter={value => [maskAmount(formatCurrency(Number(value), currency), hidden), 'Balance']}
                    />
                    <Line
                      type="monotone"
                      dataKey="balance"
                      stroke="var(--color-primary)"
                      strokeWidth={2}
                      dot={balanceData.length > 15 ? false : { r: 3 }}
                      name="Balance"
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-[300px] flex items-center justify-center text-muted-foreground">
                No data for this period
              </div>
            )
          )}
        </CardContent>
      </Card>
    </div>
  )
}
