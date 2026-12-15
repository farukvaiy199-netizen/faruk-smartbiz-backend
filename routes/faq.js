// রেডিমেড উত্তর (FAQ) — SmartBiz থেকে সেভ/লোড। AI টোকেন খরচ ছাড়াই সাধারণ প্রশ্নের উত্তর যায়।
const express = require('express');
const router = express.Router();
const store = require('../services/store');

const clip = (v, n) => String(v == null ? '' : v).replace(/\r/g, '').trim().slice(0, n);

router.get('/', async (req, res) => {
  try {
    const s = await store.getSettings();
    res.json({ items: Array.isArray(s.faqList) ? s.faqList : [], saved: Number(s.faqSaved) || 0 });
  } catch (e) { res.status(500).json({ error: 'লোড করা যায়নি' }); }
});

router.put('/', async (req, res) => {
  try {
    const raw = Array.isArray(req.body && req.body.items) ? req.body.items : null;
    if (!raw) return res.status(400).json({ error: 'items দিন' });
    const items = raw.slice(0, 100).map((x, i) => ({
      id: clip(x && x.id, 40) || ('f' + Date.now().toString(36) + i),
      keys: clip(x && x.keys, 600),
      answer: clip(x && x.answer, 1500),
      on: !(x && x.on === false)
    })).filter(x => x.keys && x.answer);
    await store.saveSettings({ faqList: items });
    res.json({ ok: true, count: items.length });
  } catch (e) { res.status(500).json({ error: 'সেভ করা যায়নি' }); }
});

module.exports = router;
