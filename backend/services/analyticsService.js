const db = require('../config/db');
const env = require('../config/env');

function linearSlope(values) {
  const n = values.length;
  if (n < 2) return { slope: 0, nextEstimate: values[0] || 0 };
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;
  for (let i = 0; i < n; i++) {
    sumX += i;
    sumY += values[i];
    sumXY += i * values[i];
    sumXX += i * i;
  }
  const denom = n * sumXX - sumX * sumX;
  const slope = denom === 0 ? 0 : (n * sumXY - sumX * sumY) / denom;
  const intercept = (sumY - slope * sumX) / n;
  const nextEstimate = Math.max(0, Math.round((intercept + slope * n) * 100) / 100);
  return { slope: Math.round(slope * 100) / 100, nextEstimate };
}

async function computeBusinessIntelligence({ role }) {
  const canSeeFinancials = role === 'ADMIN';

  // 1. Task completion insights (available to ADMIN and HR_MANAGER; scoped summary)
  const taskStatsRes = await db.query(`
    SELECT
      COUNT(*)::int AS total_tasks,
      COUNT(*) FILTER (WHERE status = 'COMPLETED')::int AS completed_tasks,
      COUNT(*) FILTER (WHERE status != 'COMPLETED' AND due_date < CURRENT_DATE)::int AS overdue_tasks,
      COUNT(*) FILTER (WHERE priority IN ('HIGH', 'URGENT') AND status != 'COMPLETED')::int AS critical_open,
      COALESCE(ROUND(AVG(progress_percent)::numeric, 1), 0)::float AS avg_progress
    FROM tasks
  `);
  const taskStats = taskStatsRes.rows[0];
  const taskCompletionRate = taskStats.total_tasks > 0
    ? Math.round((taskStats.completed_tasks / taskStats.total_tasks) * 1000) / 10
    : 0;

  const employeeTaskBreakdownRes = await db.query(`
    SELECT
      u.full_name,
      e.employee_code,
      COUNT(t.id)::int AS assigned_count,
      COUNT(t.id) FILTER (WHERE t.status = 'COMPLETED')::int AS completed_count,
      COALESCE(ROUND(AVG(t.progress_percent)::numeric, 1), 0)::float AS avg_progress
    FROM employees e
    JOIN users u ON u.id = e.user_id
    LEFT JOIN tasks t ON t.assigned_to = e.id
    WHERE e.status = 'ACTIVE'
    GROUP BY u.full_name, e.employee_code
    ORDER BY avg_progress DESC, assigned_count DESC
  `);

  // 2. Attendance & Leave insights
  const attendanceStatsRes = await db.query(`
    SELECT
      COUNT(*)::int AS total_records,
      COUNT(*) FILTER (WHERE status IN ('PRESENT', 'REMOTE', 'LATE'))::int AS attended_records,
      COUNT(*) FILTER (WHERE status = 'ABSENT')::int AS absent_records,
      COALESCE(ROUND(AVG(hours_worked) FILTER (WHERE hours_worked > 0)::numeric, 2), 0)::float AS avg_hours
    FROM attendance
    WHERE work_date >= CURRENT_DATE - INTERVAL '30 days'
  `);
  const attStats = attendanceStatsRes.rows[0];
  const attendanceRate = attStats.total_records > 0
    ? Math.round((attStats.attended_records / attStats.total_records) * 1000) / 10
    : 0;

  const pendingLeavesRes = await db.query(`
    SELECT COUNT(*)::int AS pending_count FROM leave_requests WHERE status = 'PENDING'
  `);
  const pendingLeavesCount = pendingLeavesRes.rows[0].pending_count;

  // 3. Inventory Low-Stock Predictions (Admin only or summary)
  let inventoryPredictions = [];
  let monthlySeries = [];
  let expenseByCategory = [];
  let financialSummary = null;

  if (canSeeFinancials) {
    const prodRes = await db.query(`
      SELECT id, sku, name, category, stock_qty, reorder_level, unit_price, status
      FROM products
      WHERE status != 'DISCONTINUED'
      ORDER BY (stock_qty - reorder_level) ASC, id ASC
    `);

    inventoryPredictions = prodRes.rows.map((p) => {
      const gap = p.stock_qty - p.reorder_level;
      let riskLevel = 'HEALTHY';
      let recommendation = 'Stock buffer exceeds configured reorder threshold.';
      if (p.stock_qty === 0) {
        riskLevel = 'CRITICAL_OUT_OF_STOCK';
        recommendation = `Immediate restock needed (suggested minimum order: ${Math.max(p.reorder_level * 2, 10)} units).`;
      } else if (p.stock_qty <= p.reorder_level) {
        riskLevel = 'LOW_STOCK_WARNING';
        recommendation = `At or below reorder level (${p.reorder_level}). Reorder ${Math.max(p.reorder_level * 2 - p.stock_qty, 5)} units soon.`;
      } else if (gap <= 10) {
        riskLevel = 'WATCHLIST';
        recommendation = `Approaching reorder threshold (${gap} units above minimum). Monitor weekly.`;
      }
      return {
        id: p.id,
        sku: p.sku,
        name: p.name,
        category: p.category,
        stockQty: p.stock_qty,
        reorderLevel: p.reorder_level,
        riskLevel,
        estimatedAction: recommendation
      };
    });

    const monthlyRes = await db.query(`
      SELECT
        TO_CHAR(tx_date, 'YYYY-MM') AS month,
        COALESCE(SUM(amount) FILTER (WHERE tx_type = 'INCOME'), 0)::float AS revenue,
        COALESCE(SUM(amount) FILTER (WHERE tx_type = 'EXPENSE'), 0)::float AS expenses
      FROM transactions
      GROUP BY TO_CHAR(tx_date, 'YYYY-MM')
      ORDER BY month ASC
    `);

    monthlySeries = monthlyRes.rows.map((r) => ({
      month: r.month,
      revenue: r.revenue,
      expenses: r.expenses,
      profit: Math.round((r.revenue - r.expenses) * 100) / 100
    }));

    const catRes = await db.query(`
      SELECT category, COALESCE(SUM(amount), 0)::float AS total
      FROM transactions
      WHERE tx_type = 'EXPENSE'
      GROUP BY category
      ORDER BY total DESC
    `);
    expenseByCategory = catRes.rows;

    const revValues = monthlySeries.map((m) => m.revenue);
    const expValues = monthlySeries.map((m) => m.expenses);
    const revTrend = linearSlope(revValues);
    const expTrend = linearSlope(expValues);

    const totalRevenue = revValues.reduce((a, b) => a + b, 0);
    const totalExpenses = expValues.reduce((a, b) => a + b, 0);
    const netProfit = Math.round((totalRevenue - totalExpenses) * 100) / 100;
    const profitMargin = totalRevenue > 0 ? Math.round((netProfit / totalRevenue) * 1000) / 10 : 0;

    const latestMonth = monthlySeries[monthlySeries.length - 1] || { revenue: 0, expenses: 0 };
    const prevMonth = monthlySeries[monthlySeries.length - 2] || null;
    const revenueMomPct = prevMonth && prevMonth.revenue > 0
      ? Math.round(((latestMonth.revenue - prevMonth.revenue) / prevMonth.revenue) * 1000) / 10
      : null;

    financialSummary = {
      totalRevenue,
      totalExpenses,
      netProfit,
      profitMarginPct: profitMargin,
      revenueMomPct,
      estimatedNextMonthRevenue: revTrend.nextEstimate,
      estimatedNextMonthExpenses: expTrend.nextEstimate,
      revenueTrendSlope: revTrend.slope,
      expenseTrendSlope: expTrend.slope,
      estimateLabel: 'Rule-based linear trend estimate calculated strictly from stored ledger entries.'
    };
  }

  // 4. Smart Business Alerts (strictly derived from real DB rows)
  const alerts = [];
  if (taskStats.overdue_tasks > 0) {
    alerts.push({
      severity: 'HIGH',
      category: 'TASKS',
      title: `${taskStats.overdue_tasks} overdue task(s) detected`,
      detail: `${taskStats.critical_open} high/urgent task(s) remain open. Review task deadlines in Task Management.`
    });
  }
  if (pendingLeavesCount > 0) {
    alerts.push({
      severity: 'MEDIUM',
      category: 'HR',
      title: `${pendingLeavesCount} pending leave request(s)`,
      detail: 'Pending leave applications are awaiting HR or Admin decision.'
    });
  }
  if (canSeeFinancials) {
    const lowStockItems = inventoryPredictions.filter((i) => i.riskLevel === 'CRITICAL_OUT_OF_STOCK' || i.riskLevel === 'LOW_STOCK_WARNING');
    if (lowStockItems.length > 0) {
      alerts.push({
        severity: 'HIGH',
        category: 'INVENTORY',
        title: `${lowStockItems.length} product(s) at or below reorder level`,
        detail: `Priority SKUs: ${lowStockItems.map((i) => i.sku).join(', ')}.`
      });
    }
    if (financialSummary && financialSummary.profitMarginPct < 15) {
      alerts.push({
        severity: 'MEDIUM',
        category: 'FINANCE',
        title: 'Operating margin below 15% threshold',
        detail: `Current stored net profit margin is ${financialSummary.profitMarginPct}%. Inspect top expense categories.`
      });
    }
  }
  if (attStats.absent_records > 2) {
    alerts.push({
      severity: 'LOW',
      category: 'ATTENDANCE',
      title: `${attStats.absent_records} absence records in the last 30 days`,
      detail: `Current 30-day attendance rate is ${attendanceRate}%.`
    });
  }

  // 5. Business Performance Summary narratives (strictly rule-based)
  const summaryPoints = [
    `Workforce attendance rate over the last 30 days is ${attendanceRate}% (avg ${attStats.avg_hours} hrs/shift).`,
    `Task completion stands at ${taskCompletionRate}% (${taskStats.completed_tasks} of ${taskStats.total_tasks} tasks completed, avg progress ${taskStats.avg_progress}%).`
  ];
  if (financialSummary) {
    summaryPoints.unshift(
      `Stored ledger totals ${financialSummary.totalRevenue.toLocaleString()} in income vs ${financialSummary.totalExpenses.toLocaleString()} in expenses (Net Margin: ${financialSummary.profitMarginPct}%).`
    );
    if (financialSummary.revenueMomPct !== null) {
      summaryPoints.push(
        `Latest month revenue shifted ${financialSummary.revenueMomPct >= 0 ? '+' : ''}${financialSummary.revenueMomPct}% month-over-month; linear trend estimate for next month is ${financialSummary.estimatedNextMonthRevenue.toLocaleString()} (rule-based estimate).`
      );
    }
  }

  return {
    engine: env.aiApiKey ? 'HYBRID_RULE_BASED' : 'RULE_BASED_ANALYTICS_ENGINE',
    isEstimateNotice: 'Analytics are computed directly from stored PostgreSQL data. Future projections are mathematical rule-based estimates, not guaranteed outcomes.',
    financialSummary,
    monthlySeries,
    expenseByCategory,
    taskInsights: {
      ...taskStats,
      completionRatePct: taskCompletionRate,
      byEmployee: employeeTaskBreakdownRes.rows
    },
    attendanceInsights: {
      ...attStats,
      attendanceRatePct: attendanceRate,
      pendingLeavesCount
    },
    inventoryPredictions,
    alerts,
    summaryPoints
  };
}

module.exports = { computeBusinessIntelligence };
