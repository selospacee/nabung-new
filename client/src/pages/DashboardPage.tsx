import { useMemo, useState, useEffect } from 'react'
import { useSupabaseAuth } from '../auth/SupabaseAuthContext'
import { useCurrentUser, useTransactions, useAccounts, useCategories, useAccountsWithDeleted, useCategoriesWithDeleted, useDefaultAccount, useAccountBalances, computeMonthlyStats } from '../db/hooks'
import { refLabel } from '../db/refs'
import { useIncomeCategories, useExpenseCategories } from '../db/hooks'
import { computeBalanceTrend } from '../utils/balanceTrend'
import { useHideBalance, maskAmount } from '../hooks/useHideBalance'
import { syncUserDataFromSupabase } from '../db/sync'
import { cn, Card, CardHeader, CardTitle, CardContent, Button, Badge, Progress, EmptyState, Skeleton } from '../components/ui'
import { formatCurrency, centsToDisplay } from '../utils/currency'
import { toISODate, formatDate, toYearMonth } from '../utils/dates'
import { startOfMonth, endOfMonth, subMonths } from 'date-fns'
import {
  TrendingUp, TrendingDown, Wallet, Plus, ArrowRightLeft,
  BarChart3, PieChart, Calendar, Eye, EyeOff,
} from 'lucide-react'
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart as RePieChart, Pie, Cell } from 'recharts'
import { useNavigate } from 'react-router-dom'
import { ReportsSection } from './ReportsPage'

const RECENT_TX_MIN = 5
const RECENT_TX_STEP = 10
const RECENT_TX_MAX = 100

export function DashboardPage() {
  const { user: authUser } = useSupabaseAuth()
  const { user } = useCurrentUser()
  const accounts = useAccounts()
  const categories = useCategories()
  const accountsAll = useAccountsWithDeleted()
  const categoriesAll = useCategoriesWithDeleted()
  const incomeCats = useIncomeCategories()
  const expenseCats = useExpenseCategories()
  const defaultAccount = useDefaultAccount()

  const [selectedMonth, setSelectedMonth] = useState(toYearMonth(new Date()))
  const [isSyncing, setIsSyncing] = useState(false)
  const { hidden, toggle: toggleHidden } = useHideBalance()
  const [recentLimit, setRecentLimit] = useState(RECENT_TX_MIN)
  const navigate = useNavigate()

  // Sync data from Supabase on mount
  useEffect(() => {
    if (authUser?.id) {
      setIsSyncing(true)
      syncUserDataFromSupabase(authUser.id)
        .finally(() => setIsSyncing(false))
    }
  }, [authUser?.id])

  const monthRange = useMemo(() => {
    // Ensure selectedMonth is valid (YYYY-MM format)
    if (!selectedMonth || !/^\d{4}-\d{2}$/.test(selectedMonth)) {
      return { start: '', end: '' }
    }
    const d = new Date(selectedMonth + '-01')
    if (isNaN(d.getTime())) {
      return { start: '', end: '' }
    }
    return {
      start: toISODate(startOfMonth(d)),
      end: toISODate(endOfMonth(d)),
    }
  }, [selectedMonth])

  const { user: u } = useCurrentUser()
  const currency = user?.currency || 'IDR'
  const userId = u?.id
  const transactions = useTransactions(userId, { startDate: monthRange.start, endDate: monthRange.end })
  const allTransactions = useTransactions(userId)
  const balances = useAccountBalances(userId)

  const stats = useMemo(() => {
    if (!transactions) return null
    return computeMonthlyStats(transactions, selectedMonth)
  }, [transactions, selectedMonth])

  // Saldo total akhir tiap bulan (6 bulan terakhir); akun yang sama dengan Total Balance.
  const balanceTrend = useMemo(() => {
    if (!allTransactions || !accountsAll) return []
    return computeBalanceTrend(allTransactions, accountsAll.map((a: { id: string }) => a.id), 6, new Date())
  }, [allTransactions, accountsAll])

  const categoryData = useMemo(() => {
    if (!stats || !categoriesAll) return []
    return Object.entries(stats.byCategory)
      .map(([catId, vals]) => {
        const cat = categoriesAll.find(c => c.id === catId)
        return {
          name: catId === 'uncategorized' ? 'Uncategorized' : refLabel(categoriesAll, catId, 'kategori'),
          value: vals.expense,
          color: cat?.color || '#6B7280',
          icon: cat?.icon || 'MoreHorizontal',
        }
      })
      .filter(d => d.value > 0)
      .sort((a, b) => b.value - a.value)
      .slice(0, 8)
  }, [stats, categoriesAll])

  // Total memakai akun terhapus juga: uang di akun yang dihapus tetap dihitung.
  const totalBalance = useMemo(() => {
    if (!accountsAll) return 0
    return accountsAll.reduce((sum, a) => sum + (balances[a.id] || 0), 0)
  }, [accountsAll, balances])

  const prevMonth = () => {
    const d = new Date(selectedMonth + '-01')
    const prev = subMonths(d, 1)
    setSelectedMonth(toYearMonth(prev))
  }

  const nextMonth = () => {
    const d = new Date(selectedMonth + '-01')
    const next = subMonths(d, -1)
    if (next <= new Date()) setSelectedMonth(toYearMonth(next))
  }

  const isCurrentMonth = selectedMonth === toYearMonth(new Date())

    // Empty state — only show after data has finished loading and sync is complete
    const hasLoaded = transactions !== undefined && categories !== undefined && !isSyncing
    if (hasLoaded && (!transactions || transactions.length === 0)) {
    return (
      <div className="space-y-6">
        <EmptyState
          icon={<PieChart className="w-12 h-12" />}
          title="No transactions yet"
          description="Start tracking your finances by adding your first transaction."
          action={
            <Button onClick={() => navigate('/transactions/new')}>
              <Plus className="w-4 h-4 mr-2" />
              Add Transaction
            </Button>
          }
        />
      </div>
    )
  }

  const COLORS = ['#6366F1', '#10B981', '#F59E0B', '#EC4899', '#06B6D4', '#8B5CF6', '#F97316', '#6B7280']

  return (
    <div className="space-y-6">
      {/* Month selector */}
      <div className="flex items-center gap-4">
        <Button variant="outline" size="icon" onClick={prevMonth} disabled={isCurrentMonth}>
          <ArrowRightLeft className="w-4 h-4 rotate-180" />
        </Button>
        <div className="flex items-center gap-2">
          <Calendar className="w-4 h-4 text-muted-foreground" />
          <span className="text-lg font-semibold min-w-[140px] text-center">
            {formatDate(selectedMonth + '-01', 'MMMM yyyy')}
          </span>
        </div>
        <Button variant="outline" size="icon" onClick={nextMonth} disabled={isCurrentMonth}>
          <ArrowRightLeft className="w-4 h-4 rotate-0" />
        </Button>
        <div className="ml-auto flex gap-2">
          <Button variant="outline" size="sm" onClick={() => navigate('/transactions/new')}>
            <Plus className="w-4 h-4 mr-1" /> Add
          </Button>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4 sm:gap-4">
        <Card className="min-w-0">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Total Balance</CardTitle>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={toggleHidden}
                aria-label={hidden ? 'Tampilkan saldo' : 'Sembunyikan saldo'}
                aria-pressed={hidden}
                className="p-1 rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {hidden ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
              <Wallet className="w-4 h-4 text-muted-foreground" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-foreground font-mono truncate">
              {maskAmount(formatCurrency(totalBalance, currency), hidden)}
            </div>
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Income</CardTitle>
            <TrendingUp className="w-4 h-4 text-income" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-income font-mono truncate">
              {stats ? maskAmount(formatCurrency(stats.income, currency), hidden) : '-$'}
            </div>
            {stats && <p className="text-xs text-muted-foreground mt-1">{stats.count} transactions</p>}
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Expenses</CardTitle>
            <TrendingDown className="w-4 h-4 text-expense" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-expense font-mono truncate">
              {stats ? maskAmount(formatCurrency(stats.expense, currency), hidden) : '-$'}
            </div>
            {stats && <p className="text-xs text-muted-foreground mt-1">{stats.count} transactions</p>}
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Net</CardTitle>
            <BarChart3 className="w-4 h-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className={`text-2xl font-bold font-mono truncate ${
              stats && stats.net >= 0 ? 'text-success' : 'text-expense'
            }`}>
              {stats ? maskAmount(formatCurrency(stats.net, currency), hidden) : '-$'}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Charts row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Balance over time (saldo total akhir bulan) */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Balance Over Time</CardTitle>
            <p className="text-xs text-muted-foreground mt-1">Last 6 months</p>
          </CardHeader>
          <CardContent>
            {balanceTrend.length > 0 ? (
              <div className="h-[240px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={balanceTrend}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                    <XAxis
                      dataKey="month"
                      tickFormatter={m => {
                        const d = new Date(m + '-01')
                        return d.toLocaleDateString('en', { month: 'short' })
                      }}
                      stroke="var(--color-muted-foreground)"
                      fontSize={12}
                    />
                    <YAxis
                      stroke="var(--color-muted-foreground)"
                      fontSize={12}
                      tickFormatter={v => maskAmount(formatCurrency(v, currency), hidden)}
                    />
                    <Tooltip
                      contentStyle={{
                        background: 'var(--color-card)',
                        border: '1px solid var(--color-border)',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                      formatter={value => [maskAmount(formatCurrency(Number(value), currency), hidden), 'Balance']}
                    />
                    <Line
                      type="monotone"
                      dataKey="balance"
                      stroke="var(--color-primary)"
                      strokeWidth={2}
                      dot={false}
                      name="Balance"
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-[240px] flex items-center justify-center text-muted-foreground">
                No data for this period
              </div>
            )}
          </CardContent>
        </Card>

        {/* Category donut */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Expense Breakdown</CardTitle>
            <p className="text-xs text-muted-foreground mt-1">{selectedMonth}</p>
          </CardHeader>
          <CardContent>
            {categoryData.length > 0 ? (
              <div className="h-[240px]">
                <ResponsiveContainer width="100%" height="100%">
                  <RePieChart>
                    <Pie
                      data={categoryData}
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={100}
                      paddingAngle={2}
                      dataKey="value"
                      label={({ name, percent }) => `${name} ${((percent || 0) * 100).toFixed(0)}%`}
                      labelLine={false}
                    >
                      {categoryData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        background: 'var(--color-card)',
                        border: '1px solid var(--color-border)',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                      // @ts-expect-error - recharts Formatter type is too restrictive
                      formatter={(value: number | string | undefined) => [maskAmount(value ? formatCurrency(typeof value === 'number' ? value : parseFloat(value as string), currency) : '-', hidden), '']}
                    />
                  </RePieChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-[240px] flex items-center justify-center text-muted-foreground">
                No expense data
              </div>
            )}

            {/* Category legend */}
            {categoryData.length > 0 && (
              <div className="mt-4 space-y-1.5">
                {categoryData.map((cat, i) => (
                  <div key={cat.name} className="flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2">
                      <div className="w-3 h-3 rounded-full" style={{ backgroundColor: cat.color }} />
                      <span className="text-foreground">{cat.name}</span>
                    </div>
                    <span className="font-mono text-muted-foreground">
                      {maskAmount(formatCurrency(cat.value, currency), hidden)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent transactions */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recent Transactions</CardTitle>
          <Button variant="ghost" size="sm" onClick={() => navigate('/transactions')} className="ml-auto">
            View all
          </Button>
        </CardHeader>
        <CardContent>
          {transactions && transactions.length > 0 ? (
            <div className="space-y-2">
              {transactions.slice(0, recentLimit).map(tx => {
                const cat = categoriesAll?.find(c => c.id === tx.categoryId)
                const account = accountsAll?.find(a => a.id === tx.accountId)
                const isIncome = tx.type === 'income'
                const icon = cat?.icon || (isIncome ? 'TrendingUp' : 'TrendingDown')

                return (
                  <div key={tx.id} className="flex items-center justify-between py-2.5 border-b border-border last:border-0">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-lg flex items-center justify-center text-xs font-bold"
                        style={{ backgroundColor: (cat?.color || '#6B7280') + '20', color: cat?.color || '#6B7280' }}>
                        <span className="uppercase">{icon?.[0] || '•'}</span>
                      </div>
                      <div>
                        <p className="text-sm font-medium text-foreground">
                          {tx.description || 'Transaction'}
                        </p>
                        <div className="flex items-center gap-2 mt-0.5">
                          {tx.categoryId && (
                            <Badge variant={tx.type === 'income' ? 'income' : tx.type === 'expense' ? 'expense' : 'secondary'}>
                              {refLabel(categoriesAll, tx.categoryId, 'kategori')}
                            </Badge>
                          )}
                          <span className="text-xs text-muted-foreground">
                            {formatDate(tx.date, 'MMM d')}
                            {tx.accountId && <span className="ml-1">· {refLabel(accountsAll, tx.accountId, 'akun')}</span>}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className={cn(
                      'text-right font-mono text-sm font-semibold',
                      isIncome ? 'text-income' : tx.type === 'expense' ? 'text-expense' : 'text-foreground'
                    )}>
                      {isIncome ? '+' : tx.type === 'expense' ? '-' : ''}
                      {maskAmount(centsToDisplay(tx.amount, currency), hidden)}
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <EmptyState
              title="No transactions this month"
              description="Add a transaction to see it here."
              action={
                <Button size="sm" onClick={() => navigate('/transactions/new')}>
                  <Plus className="w-4 h-4 mr-1" /> Add
                </Button>
              }
            />
          )}
          {transactions && transactions.length > RECENT_TX_MIN && (
            <div className="flex justify-center gap-2 pt-3">
              {recentLimit < Math.min(transactions.length, RECENT_TX_MAX) && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setRecentLimit((n: number) => Math.min(n + RECENT_TX_STEP, RECENT_TX_MAX))}
                >
                  Tampilkan lebih banyak
                </Button>
              )}
              {recentLimit > RECENT_TX_MIN && (
                <Button variant="ghost" size="sm" onClick={() => setRecentLimit(RECENT_TX_MIN)}>
                  Tampilkan lebih sedikit
                </Button>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Laporan (dulunya halaman Reports) */}
      <section id="reports" ref={el => { if (el && window.location.hash === '#reports') el.scrollIntoView() }} className="space-y-4 pt-2">
        <h2 className="text-lg font-semibold">Reports</h2>
        <ReportsSection />
      </section>
    </div>
  )
}
