// শুধু অর্ডার মোছে (টেস্ট অর্ডার পরিষ্কার)। আর কিছুতে হাত দেয় না — কাস্টমার, মেসেজ, স্টক, সেটিংস সব অক্ষত।
// শুধু লগইন-করা মালিক চালাতে পারে (server.js-এ requireAuth-এর পেছনে বসানো)।
const express = require('express');
const store = require('../services/store');
const router = express.Router();

const WIPE = ['orders'];
const PHRASE = 'মুছে ফেলুন';
const label = { orders: 'অর্ডার' };

async function counts(db) {
  const out = {};
  for (const c of WIPE) { try { out[c] = await db.collection(c).countDocuments({}); } catch (e) { out[c] = 0; } }
  return out;
}

// কতগুলো মুছবে — মোছে না
router.get('/', async (req, res) => {
  try {
    const db = await store.getDb();
    const c = await counts(db);
    res.json({ counts: c, labels: label, phrase: PHRASE });
  } catch (e) { res.status(500).json({ error: 'গণনা করা যায়নি' }); }
});

// মোছার আগে ব্যাকআপ (JSON ফাইল) — ফোনে সেভ করে রাখুন
router.get('/backup', async (req, res) => {
  try {
    const db = await store.getDb();
    const data = {};
    for (const c of WIPE) data[c] = await db.collection(c).find({}).toArray();
    res.setHeader('Content-Disposition', 'attachment; filename="smartbiz-backup-' + new Date().toISOString().slice(0, 10) + '.json"');
    res.json({ at: new Date().toISOString(), data });
  } catch (e) { res.status(500).json({ error: 'ব্যাকআপ তৈরি হয়নি' }); }
});

router.post('/', async (req, res) => {
  try {
    if (!req.body || req.body.confirm !== PHRASE) return res.status(400).json({ error: 'নিশ্চিতকরণ লেখা ঠিক নেই' });
    const db = await store.getDb();
    const before = await counts(db);
    for (const c of WIPE) await db.collection(c).deleteMany({});
    res.json({ ok: true, deleted: before });
  } catch (e) {
    console.error('রিসেট এরর:', e.message);
    res.status(500).json({ error: 'মুছতে সমস্যা হয়েছে' });
  }
});

module.exports = router;
