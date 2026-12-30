const express = require('express');
const db = require('../config/db');
const { requireAuth, requireRole } = require('../middleware/auth');
const { cleanString, isValidDateString, isValidEmail, toInt, toNumber } = require('../middleware/validate');
const { createNotification } = require('../services/notificationService');

const router = express.Router();

// Strictly ADMIN-only business operations & financials
router.use(requireAuth, requireRole('ADMIN'));

// --- CUSTOMERS ---
router.get('/customers', async (_req, res, next) => {
  try {
    const result = await db.query('SELECT * FROM customers ORDER BY id DESC');
    res.json({ customers: result.rows });
  } catch (err) {
    next(err);
  }
});

router.post('/customers', async (req, res, next) => {
  try {
    const name = cleanString(req.body.name, 150);
    const company = cleanString(req.body.company || '', 150);
    const email = cleanString(req.body.email || '', 255);
    const phone = cleanString(req.body.phone || '', 40);
    const status = cleanString(req.body.status || 'ACTIVE', 24).toUpperCase();
    const notes = cleanString(req.body.notes || '', 500);

    if (name.length < 2) return res.status(400).json({ error: 'Customer name is required.' });
    if (email && !isValidEmail(email)) return res.status(400).json({ error: 'Invalid customer email.' });
    if (!['ACTIVE', 'PROSPECT', 'INACTIVE'].includes(status)) {
      return res.status(400).json({ error: 'Invalid customer status.' });
    }

    const resIns = await db.query(
      `INSERT INTO customers (name, company, email, phone, status, notes, is_demo)
       VALUES ($1, $2, $3, $4, $5, $6, FALSE) RETURNING *`,
      [name, company, email, phone, status, notes]
    );
    res.status(201).json({ message: 'Customer added.', customer: resIns.rows[0] });
  } catch (err) {
    next(err);
  }
});

// --- PRODUCTS & INVENTORY ---
function computeStockStatus(stockQty, reorderLevel) {
  if (stockQty === 0) return 'OUT_OF_STOCK';
  if (stockQty <= reorderLevel) return 'LOW_STOCK';
  return 'ACTIVE';
}

router.get('/products', async (_req, res, next) => {
  try {
    const result = await db.query('SELECT *, unit_price::float FROM products ORDER BY id ASC');
    res.json({ products: result.rows });
  } catch (err) {
    next(err);
  }
});

router.post('/products', async (req, res, next) => {
  try {
    const sku = cleanString(req.body.sku, 64).toUpperCase();
    const name = cleanString(req.body.name, 160);
    const category = cleanString(req.body.category, 100);
    const unitPrice = toNumber(req.body.unitPrice, NaN);
    const stockQty = toInt(req.body.stockQty, NaN);
    const reorderLevel = toInt(req.body.reorderLevel ?? 10, NaN);

    if (!sku || !name || !category) return res.status(400).json({ error: 'SKU, name, and category are required.' });
    if (Number.isNaN(unitPrice) || unitPrice < 0) return res.status(400).json({ error: 'Valid unit price is required.' });
    if (Number.isNaN(stockQty) || stockQty < 0 || Number.isNaN(reorderLevel) || reorderLevel < 0) {
      return res.status(400).json({ error: 'Stock quantity and reorder level must be non-negative integers.' });
    }

    const status = computeStockStatus(stockQty, reorderLevel);

    const resIns = await db.query(
      `INSERT INTO products (sku, name, category, unit_price, stock_qty, reorder_level, status, is_demo)
       VALUES ($1, $2, $3, $4, $5, $6, $7, FALSE) RETURNING *, unit_price::float`,
      [sku, name, category, unitPrice, stockQty, reorderLevel, status]
    );

    if (status !== 'ACTIVE') {
      await createNotification({
        targetRole: 'ADMIN',
        type: 'BUSINESS_ALERT',
        title: `Inventory Alert: ${name} (${sku})`,
        message: `Added with stock ${stockQty} (reorder threshold: ${reorderLevel}). Status: ${status}.`,
        linkSection: 'business'
      });
    }

    res.status(201).json({ message: 'Product added to inventory.', product: resIns.rows[0] });
  } catch (err) {
    next(err);
  }
});

router.patch('/products/:id/stock', async (req, res, next) => {
  try {
    const productId = toInt(req.params.id);
    if (!productId) return res.status(400).json({ error: 'Invalid product ID.' });

    const stockQty = toInt(req.body.stockQty, NaN);
    if (Number.isNaN(stockQty) || stockQty < 0) {
      return res.status(400).json({ error: 'Stock quantity must be a non-negative integer.' });
    }

    const cur = await db.query('SELECT id, name, sku, reorder_level FROM products WHERE id = $1', [productId]);
    if (cur.rows.length === 0) return res.status(404).json({ error: 'Product not found.' });

    const p = cur.rows[0];
    const nextStatus = computeStockStatus(stockQty, p.reorder_level);

    const upd = await db.query(
      'UPDATE products SET stock_qty = $1, status = $2, updated_at = NOW() WHERE id = $3 RETURNING *, unit_price::float',
      [stockQty, nextStatus, productId]
    );

    res.json({ message: 'Inventory updated.', product: upd.rows[0] });
  } catch (err) {
    next(err);
  }
});

// --- INCOME, EXPENSES & P&L ---
router.get('/transactions', async (req, res, next) => {
  try {
    const txType = cleanString(req.query.txType || '', 16).toUpperCase();
    const params = [];
    let where = '';
    if (txType && ['INCOME', 'EXPENSE'].includes(txType)) {
      params.push(txType);
      where = 'WHERE t.tx_type = $1';
    }

    const result = await db.query(
      `SELECT t.id, t.tx_type, t.category, t.title, t.amount::float, t.tx_date, t.notes, t.is_demo,
              c.name AS customer_name, p.name AS product_name
       FROM transactions t
       LEFT JOIN customers c ON c.id = t.customer_id
       LEFT JOIN products p ON p.id = t.product_id
       ${where}
       ORDER BY t.tx_date DESC, t.id DESC
       LIMIT 100`,
      params
    );
    res.json({ transactions: result.rows });
  } catch (err) {
    next(err);
  }
});

router.post('/transactions', async (req, res, next) => {
  try {
    const txType = cleanString(req.body.txType, 16).toUpperCase();
    const category = cleanString(req.body.category, 100);
    const title = cleanString(req.body.title, 180);
    const amount = toNumber(req.body.amount, NaN);
    const txDate = req.body.txDate ? cleanString(req.body.txDate, 16) : new Date().toISOString().slice(0, 10);
    const notes = cleanString(req.body.notes || '', 500);

    if (!['INCOME', 'EXPENSE'].includes(txType)) return res.status(400).json({ error: 'Type must be INCOME or EXPENSE.' });
    if (!category || title.length < 2) return res.status(400).json({ error: 'Category and title are required.' });
    if (Number.isNaN(amount) || amount <= 0) return res.status(400).json({ error: 'Amount must be greater than 0.' });
    if (!isValidDateString(txDate)) return res.status(400).json({ error: 'Date must be YYYY-MM-DD.' });

    const resIns = await db.query(
      `INSERT INTO transactions (tx_type, category, title, amount, tx_date, created_by, notes, is_demo)
       VALUES ($1, $2, $3, $4, $5, $6, $7, FALSE)
       RETURNING id, tx_type, category, title, amount::float, tx_date, notes`,
      [txType, category, title, amount, txDate, req.user.id, notes]
    );

    res.status(201).json({ message: 'Transaction recorded.', transaction: resIns.rows[0] });
  } catch (err) {
    next(err);
  }
});

router.get('/pnl', async (_req, res, next) => {
  try {
    const [totalsRes, monthlyRes, catRes] = await Promise.all([
      db.query(`
        SELECT
          COALESCE(SUM(amount) FILTER (WHERE tx_type = 'INCOME'), 0)::float AS total_income,
          COALESCE(SUM(amount) FILTER (WHERE tx_type = 'EXPENSE'), 0)::float AS total_expense
        FROM transactions
      `),
      db.query(`
        SELECT
          TO_CHAR(tx_date, 'YYYY-MM') AS month,
          COALESCE(SUM(amount) FILTER (WHERE tx_type = 'INCOME'), 0)::float AS income,
          COALESCE(SUM(amount) FILTER (WHERE tx_type = 'EXPENSE'), 0)::float AS expense
        FROM transactions
        GROUP BY TO_CHAR(tx_date, 'YYYY-MM')
        ORDER BY month ASC
      `),
      db.query(`
        SELECT tx_type, category, COALESCE(SUM(amount), 0)::float AS total
        FROM transactions
        GROUP BY tx_type, category
        ORDER BY tx_type ASC, total DESC
      `)
    ]);

    const t = totalsRes.rows[0];
    const netProfit = Math.round((t.total_income - t.total_expense) * 100) / 100;
    const marginPct = t.total_income > 0 ? Math.round((netProfit / t.total_income) * 1000) / 10 : 0;

    res.json({
      summary: {
        totalIncome: t.total_income,
        totalExpense: t.total_expense,
        netProfit,
        marginPct
      },
      monthly: monthlyRes.rows.map((m) => ({
        ...m,
        profit: Math.round((m.income - m.expense) * 100) / 100
      })),
      byCategory: catRes.rows
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
