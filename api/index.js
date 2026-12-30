const { app, bootstrap } = require('../backend/server');

let ready;
module.exports = async (req, res) => {
  try {
    ready = ready || bootstrap();
    await ready;
  } catch (err) {
    ready = null;
    console.error('Startup failed:', err);
    res.statusCode = 500;
    return res.end('Server start nahi ho paya. Vercel logs dekhein.');
  }
  return app(req, res);
};
