// AI দিয়ে অর্ডারের নাম/ফোন/ঠিকানা গুছানো — অ্যাডমিন প্যানেল (Firebase লগইন) থেকে ডাকা হয়।
// শুধু প্রস্তাব ফেরত দেয়; কিছু সেভ করে না। AI কোটা নষ্ট ঠেকাতে: লগইন লাগে + ঘণ্টায় সীমা + ছোট ইনপুট।
const express = require('express');
const router = express.Router();
const store = require('../services/store');
const ai = require('../services/ai');

// Firebase লগইন-টোকেন যাচাই — firebase-admin বা সার্ভিস-অ্যাকাউন্ট ছাড়াই, গুগলের পাবলিক কী দিয়ে (কোনো গোপন তথ্য লাগে না)
const crypto = require('crypto');
const axios = require('axios');
const FB_PROJECT = process.env.FIREBASE_PROJECT_ID || 'khanglobalshop';
let certCache = { certs: null, exp: 0 };
async function getCerts() {
  if (certCache.certs && Date.now() < certCache.exp) return certCache.certs;
  const r = await axios.get('https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com', { timeout: 8000 });
  const m = /max-age=(\d+)/.exec(String(r.headers['cache-control'] || ''));
  certCache = { certs: r.data, exp: Date.now() + (m ? Number(m[1]) : 3600) * 1000 };
  return certCache.certs;
}
const b64j = (x) => JSON.parse(Buffer.from(x, 'base64url').toString('utf8'));
async function verifyFirebaseToken(token) {
  const parts = String(token).split('.');
  if (parts.length !== 3) throw new Error('টোকেনের গঠন ভুল');
  const header = b64j(parts[0]), payload = b64j(parts[1]);
  if (header.alg !== 'RS256') throw new Error('alg ভুল');
  const certs = await getCerts();
  const pem = certs[header.kid];
  if (!pem) throw new Error('kid মেলেনি');
  const ok = crypto.createVerify('RSA-SHA256').update(parts[0] + '.' + parts[1]).verify(pem, Buffer.from(parts[2], 'base64url'));
  if (!ok) throw new Error('সিগনেচার মেলেনি');
  const now = Math.floor(Date.now() / 1000);
  if (payload.exp < now) throw new Error('মেয়াদ শেষ');
  if (payload.aud !== FB_PROJECT) throw new Error('প্রজেক্ট মেলেনি (aud=' + payload.aud + ')');
  if (payload.iss !== 'https://securetoken.google.com/' + FB_PROJECT) throw new Error('iss মেলেনি');
  if (!payload.sub) throw new Error('sub নেই');
  return { uid: payload.sub, email: payload.email || '' };
}

const hits = new Map();
function allow(uid) {
  const now = Date.now(), arr = (hits.get(uid) || []).filter(t => now - t < 3600e3);
  if (arr.length >= 40) return false;
  arr.push(now); hits.set(uid, arr); return true;
}
setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (!v.some(t => now - t < 3600e3)) hits.delete(k); }, 600e3).unref();

async function authMw(req, res, next) {
  const h = String(req.headers.authorization || '');
  if (!h.startsWith('Bearer ')) return res.status(401).json({ error: 'সাইন-ইন প্রয়োজন' });
  try {
    const u = await verifyFirebaseToken(h.slice(7));
    const only = String(process.env.ADMIN_EMAILS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    if (only.length && !only.includes(String(u.email || '').toLowerCase())) return res.status(403).json({ error: 'অনুমতি নেই' });
    req.user = u; next();
  } catch (e) {
    console.error('[orderClean] টোকেন যাচাই ব্যর্থ:', e.message);
    res.status(401).json({ error: 'সাইন-ইন যাচাই ব্যর্থ: ' + e.message });
  }
}

const BN = '০১২৩৪৫৬৭৮৯';
function normPhone(p) {
  let d = String(p || '').replace(/[০-৯]/g, c => BN.indexOf(c)).replace(/\D/g, '');
  if (d.startsWith('880')) d = d.slice(2);
  if (d.length === 10 && d[0] === '1') d = '0' + d;
  return d;
}
const clip = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);

const SYSTEM = `তুমি বাংলাদেশের কুরিয়ার (পাঠাও/স্টেডফাস্ট) বুকিংয়ের জন্য অর্ডারের তথ্য গোছানোর সহকারী।
ইনপুট: কাস্টমারের নাম, ফোন, ঠিকানা (এলোমেলো হতে পারে)।
কাজ:
- নাম: বাড়তি চিহ্ন/ইমোজি/ফোন নম্বর বাদ দিয়ে শুধু ব্যক্তির নাম। নতুন নাম বানাবে না।
- ঠিকানা: একই শব্দ দুবার থাকলে একবার রাখো; দাঁড়ি (।) বা বাড়তি কমা সরাও; ক্রম: বাড়ি/রাস্তা, গ্রাম/মহল্লা, ইউনিয়ন/ওয়ার্ড, উপজেলা/থানা, জেলা। ঠিকানায় যা নেই তা নিজে বানাবে না।
- district: ঠিকানা থেকে স্পষ্ট বোঝা গেলে বাংলায় জেলার নাম, না হলে ""। upazila একইভাবে।
- flags: সমস্যা থাকলে ছোট বাংলা বাক্যে (যেমন "উপজেলা বা এলাকার নাম নেই", "ঠিকানা খুব ছোট"), না থাকলে খালি তালিকা।
আউটপুট শুধু এই JSON, আর কিছু না:
{"name":"","address":"","district":"","upazila":"","flags":[]}`;

router.post('/clean-order', authMw, async (req, res) => {
  if (!allow(req.user.uid)) return res.status(429).json({ error: 'ঘণ্টায় সীমা শেষ — একটু পরে চেষ্টা করুন' });
  const name = clip(req.body && req.body.customer, 120), address = clip(req.body && req.body.address, 400), rawPhone = clip(req.body && req.body.phone, 40);
  const phone = normPhone(rawPhone);
  const flags = [];
  if (!/^01[3-9]\d{8}$/.test(phone)) flags.push('ফোন নম্বর ঠিক নয় (১১ সংখ্যার ০১… হতে হবে)');
  let out = { name, address, district: '', upazila: '', flags: [] };
  try {
    const settings = await store.getSettings();
    const raw = await ai.getJsonReply({ settings, systemPrompt: SYSTEM, userMessage: JSON.stringify({ name, phone: rawPhone, address }) });
    const j = typeof raw === 'string' ? (function () { try { return JSON.parse(raw); } catch (e) { const m = raw.match(/\{[\s\S]*\}/); try { return JSON.parse(m && m[0]); } catch (e2) { return {}; } } })() : (raw || {});
    out = {
      name: clip(j.name, 120) || name, address: clip(j.address, 400) || address,
      district: clip(j.district, 40), upazila: clip(j.upazila, 40),
      flags: Array.isArray(j.flags) ? j.flags.map(f => clip(f, 90)).filter(Boolean).slice(0, 5) : []
    };
    // সুরক্ষা: AI ঠিকানা প্রায় মুছে ফেললে/অনেক ছোট করলে আসলটাই রাখি
    if (out.address.length < Math.min(10, address.length)) out.address = address;
  } catch (e) {
    return res.json({ ok: true, ai: false, name, phone, address, district: '', upazila: '', flags: flags.concat(['AI এখন সাড়া দিচ্ছে না — শুধু ফোন যাচাই হয়েছে']) });
  }
  res.json({ ok: true, ai: true, name: out.name, phone, address: out.address, district: out.district, upazila: out.upazila, flags: flags.concat(out.flags) });
});

module.exports = router;
