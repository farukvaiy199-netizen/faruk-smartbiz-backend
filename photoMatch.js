// Reference-image catalogue matching: send customer photo + catalogue reference images to vision model.
// Existing ai.js visionCall only sends customer image + text context; similar 3-piece designs need references.
const fs=require('fs'),path=require('path');
function loadCatalogue(dir){return JSON.parse(fs.readFileSync(path.join(dir,'catalogue.json'),'utf8'));}
function buildPrompt(cat){return `কাস্টমারের ছবির সঙ্গে নিচের রেফারেন্স ছবিগুলো মিলিয়ে দেখো। হুবহু ডিজাইন/রঙ মিললে সেই কোড বলবে, দাম ক্যাটালগ থেকে হুবহু, বানাবে না। নিশ্চিত না হলে কাছের ২টা অপশন দিয়ে সাইজ/রঙ জিজ্ঞেস করবে। অর্ডারে নাম, মোবাইল, ঠিকানা, সাইজ চাইবে। COD সারাদেশে।\nক্যাটালগ:\n${cat.map(p=>`- Code ${p.code}: ${p.name} — ৳${p.sellingPrice}`).join('\n')}\nJSON: {"reply":"...","matched":true/false,"code":null,"confidence":0-1,"seen":"..."}`;}
function geminiParts(prompt,customerB64,refs){return [{text:prompt},{text:'কাস্টমারের ছবি:'},{inlineData:{mimeType:'image/jpeg',data:customerB64}},...refs.flatMap(r=>[{text:`রেফারেন্স Code ${r.code}:`},{inlineData:{mimeType:'image/jpeg',data:r.b64}}])];}
module.exports={loadCatalogue,buildPrompt,geminiParts};
