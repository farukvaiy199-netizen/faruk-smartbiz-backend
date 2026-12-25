// কুরিয়ার (Pathao / Steadfast) API-কে ব্রাউজার সরাসরি ডাকতে পারে না (CORS বাধা)। অ্যাডমিন প্যানেল এখান দিয়ে ডাকে।
// সুরক্ষা: শুধু নিচের তালিকার হোস্টে যায় (খোলা রিলে নয়), মিনিটে সীমিত, শুধু https। কোনো তথ্য সংরক্ষণ বা লগ হয় না।
const express = require('express');
const axios = require('axios');
const rateLimit = require('express-rate-limit');
const router = express.Router();

const ALLOWED = new Set(['api-hermes.pathao.com', 'courier-api-sandbox.pathao.com', 'portal.packzy.com', 'portal.steadfast.com.bd', 'api.nishchit.tech', 'api.infinireach.io']);
const limiter = rateLimit({ windowMs: 60 * 1000, max: 40, standardHeaders: true, legacyHeaders: false, message: { error: 'একটু পরে চেষ্টা করুন' } });

router.post('/', limiter, async (req, res) => {
  try {
    const { url, method, headers, body } = req.body || {};
    let u;
    try { u = new URL(String(url || '')); } catch (e) { return res.status(400).json({ error: 'ঠিকানা ঠিক নেই' }); }
    if (u.protocol !== 'https:' || !ALLOWED.has(u.hostname)) return res.status(403).json({ error: 'এই ঠিকানা অনুমোদিত নয়' });
    const m = String(method || 'GET').toUpperCase();
    if (!['GET', 'POST'].includes(m)) return res.status(400).json({ error: 'মেথড অনুমোদিত নয়' });
    const h = {};
    for (const k of ['Content-Type', 'Accept', 'Authorization', 'Api-Key', 'Secret-Key', 'Idempotency-Key', 'X-API-Key']) {
      const v = headers && (headers[k] || headers[k.toLowerCase()]);
      if (v) h[k] = String(v);
    }
    const r = await axios({ url: u.toString(), method: m, headers: h, data: m === 'POST' ? body : undefined, timeout: 25000, validateStatus: () => true, responseType: 'text', transformResponse: x => x });
    res.json({ status: r.status, body: typeof r.data === 'string' ? r.data : JSON.stringify(r.data) });
  } catch (e) {
    res.status(502).json({ error: 'কুরিয়ারের সার্ভারে পৌঁছানো যায়নি' });
  }
});

module.exports = router;
