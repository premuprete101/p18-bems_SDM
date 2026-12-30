function apiNotFoundHandler(req, res) {
  res.status(404).json({
    error: 'API endpoint not found',
    path: req.originalUrl
  });
}

function errorHandler(err, req, res, _next) {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON request payload.' });
  }

  // PostgreSQL unique violation or FK violation mapping
  if (err && err.code === '23505') {
    return res.status(409).json({ error: 'A record with this unique identifier already exists.' });
  }
  if (err && err.code === '23503') {
    return res.status(400).json({ error: 'Referenced record does not exist.' });
  }
  if (err && err.code === '23514') {
    return res.status(400).json({ error: 'Input violates database validation rules.' });
  }

  const status = err.statusCode || err.status || 500;
  if (status >= 500) {
    console.error('[P18 API Error]', err);
  }
  res.status(status).json({
    error: status >= 500 ? 'Internal server error. Please try again.' : (err.message || 'Request failed')
  });
}

module.exports = {
  apiNotFoundHandler,
  errorHandler
};
