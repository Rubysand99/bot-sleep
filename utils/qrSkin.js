// Ảnh thanh toán payOS trong ticket: 3 khung (nhân vật 3D · mã QR · thông tin acc & đơn hàng) + thanh tiêu đề có mã đơn.
// Có skin 3D: GIF động, nhân vật quay qua quay lại và nhấp nhô lên xuống nhẹ, vòng sáng dưới chân, đốm sáng bay (mã QR đứng yên).
// Không dựng được 3D: PNG tĩnh (ảnh skin phẳng nếu có, không có thì khung trái để trống). Lỗi bất ngờ: trả lại ảnh QR gốc.
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { GIFEncoder, quantize, applyPalette } = require('gifenc');
const skin3d = require('./skin3d');

const NON_KEY_RE = /^non[0-9a-f]{6}$/i;
const W = 1200, H = 620;
const FRAMES = 24, DELAY = 90;
const FONT = 'CardFallback, sans-serif';
const C = {
    bg1: '#0d0b1a', bg2: '#1a1030', panel: 'rgba(255,255,255,0.045)', panelLine: 'rgba(168,140,255,0.28)',
    accent: '#b69bff', accent2: '#ff7ac6', text: '#f3f0ff', sub: '#a59fc0', gold: '#ffd36b', green: '#5ee0a0'
};
// Khung: trái (nhân vật), giữa (thông tin), phải (QR)
const HEAD = { x: 24, y: 22, w: W - 48, h: 64 };
const L = { x: 24, y: 104, w: 330, h: H - 128 };
// Khung giữa = thông tin acc & đơn, khung phải = mã QR
const R = { x: 370, y: 104, w: 410, h: H - 128 };
const M = { x: 796, y: 104, w: W - 820, h: H - 128 };
const tick = () => new Promise(r => setImmediate(r));

function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
}
function box(ctx, b, { fill = C.panel, line = C.panelLine, r = 16, lw = 1.5 } = {}) {
    roundRect(ctx, b.x, b.y, b.w, b.h, r);
    ctx.fillStyle = fill; ctx.fill();
    if (line) { ctx.lineWidth = lw; ctx.strokeStyle = line; ctx.stroke(); }
}
function text(ctx, str, x, y, { size = 16, color = C.text, align = 'left', maxW = 0 } = {}) {
    let s = size;
    ctx.font = `bold ${s}px ${FONT}`;
    if (maxW) while (s > 10 && ctx.measureText(str).width > maxW) { s -= 1; ctx.font = `bold ${s}px ${FONT}`; }
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
}
function panelTitle(ctx, b, title) {
    const t = { x: b.x + 14, y: b.y + 12, w: b.w - 28, h: 36 };
    box(ctx, t, { fill: 'rgba(182,155,255,0.12)', line: null, r: 10 });
    text(ctx, title, t.x + t.w / 2, t.y + t.h / 2 + 1, { size: 15, color: C.accent, align: 'center', maxW: t.w - 16 });
}
const displayName = (u) => (!u || NON_KEY_RE.test(String(u)) ? 'NON' : String(u));
const vnd = (n) => `${Math.round(Number(n) || 0).toLocaleString('vi-VN')}đ`;

function capeItems(raw) {
    const s = String(raw || '').trim();
    if (!s || s.toUpperCase() === 'NON') return [];
    const em = [...s.matchAll(/<(a?):([A-Za-z0-9_]+):(\d+)>/g)];
    if (em.length) return [...new Map(em.map(m => [m[3], { name: m[2], url: `https://cdn.discordapp.com/emojis/${m[3]}.${m[1] ? 'gif' : 'png'}?size=64` }])).values()].slice(0, 8);
    return s.split(/[,\n]+/).map(x => x.trim()).filter(Boolean).slice(0, 8).map(name => ({ name, url: null }));
}

// Mặt nhân vật (ô 8x8 mặt trước + lớp mũ) từ skin đã chuẩn hoá 64px
function drawHead(ctx, skinImg, x, y, size) {
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(skinImg, 8, 8, 8, 8, x, y, size, size);
    if (skinImg.height >= 64 || skinImg.width >= 64) ctx.drawImage(skinImg, 40, 8, 8, 8, x - size * 0.06, y - size * 0.06, size * 1.12, size * 1.12);
    ctx.restore();
}

// Phần đứng yên của cả ảnh
async function drawStatic(ctx, d, deps) {
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, C.bg1); bg.addColorStop(1, C.bg2);
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    // khung viền ngoài
    roundRect(ctx, 8, 8, W - 16, H - 16, 22);
    ctx.lineWidth = 3;
    const edge = ctx.createLinearGradient(0, 0, W, 0);
    edge.addColorStop(0, C.accent); edge.addColorStop(1, C.accent2);
    ctx.strokeStyle = edge; ctx.stroke();

    // Thanh tiêu đề: tên shop · cổng thanh toán · mã đơn
    box(ctx, HEAD, { r: 14 });
    ctx.font = `bold 24px ${FONT}`;
    text(ctx, d.brand.toUpperCase(), HEAD.x + 22, HEAD.y + HEAD.h / 2, { size: 24, color: C.accent, maxW: 300 });
    const brandW = Math.min(300, ctx.measureText(d.brand.toUpperCase()).width);
    text(ctx, '•  CỔNG THANH TOÁN TỰ ĐỘNG', HEAD.x + 40 + brandW, HEAD.y + HEAD.h / 2, { size: 15, color: C.sub });
    if (d.orderCode) {
        text(ctx, String(d.orderCode), HEAD.x + HEAD.w - 22, HEAD.y + HEAD.h / 2, { size: 22, color: C.gold, align: 'right' });
        ctx.font = `bold 22px ${FONT}`;
        const cw = ctx.measureText(String(d.orderCode)).width;
        text(ctx, 'MÃ ĐƠN', HEAD.x + HEAD.w - 34 - cw, HEAD.y + HEAD.h / 2, { size: 14, color: C.sub, align: 'right' });
    }

    // Khung trái: nhân vật 3D + tên
    box(ctx, L);
    panelTitle(ctx, L, 'NHÂN VẬT 3D');
    const pill = { x: L.x + 24, y: L.y + L.h - 62, w: L.w - 48, h: 44 };
    box(ctx, pill, { fill: 'rgba(0,0,0,0.35)', line: C.accent, r: 12, lw: 2 });
    text(ctx, d.name, pill.x + pill.w / 2, pill.y + pill.h / 2 + 1, { size: 22, align: 'center', maxW: pill.w - 20 });

    // Khung phải: mã QR
    box(ctx, M);
    panelTitle(ctx, M, 'QUÉT MÃ QR ĐỂ THANH TOÁN');
    const q = 300, qx = M.x + (M.w - q) / 2, qy = M.y + 68;
    roundRect(ctx, qx - 14, qy - 14, q + 28, q + 28, 16);
    ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.save(); ctx.imageSmoothingEnabled = false;
    ctx.drawImage(d.qr, qx, qy, q, q);
    ctx.restore();
    text(ctx, 'Dùng được mọi app ngân hàng & ví điện tử', M.x + M.w / 2, qy + q + 44, { size: 15, color: C.accent, align: 'center', maxW: M.w - 30 });
    text(ctx, 'Số tiền & nội dung đã điền sẵn, không cần sửa', M.x + M.w / 2, qy + q + 70, { size: 13, color: C.sub, align: 'center', maxW: M.w - 30 });

    // Khung giữa: thông tin acc & đơn
    box(ctx, R);
    panelTitle(ctx, R, 'THÔNG TIN TÀI KHOẢN & ĐƠN HÀNG');
    const acc = { x: R.x + 14, y: R.y + 62, w: R.w - 28, h: 96 };
    box(ctx, acc, { fill: 'rgba(0,0,0,0.25)', r: 12 });
    const hs = 64;
    if (d.skinImg) drawHead(ctx, d.skinImg, acc.x + 18, acc.y + (acc.h - hs) / 2, hs);
    else { box(ctx, { x: acc.x + 18, y: acc.y + (acc.h - hs) / 2, w: hs, h: hs }, { fill: '#2a2440', line: null, r: 10 }); text(ctx, '?', acc.x + 18 + hs / 2, acc.y + acc.h / 2, { size: 30, color: C.sub, align: 'center' }); }
    text(ctx, d.name, acc.x + 100, acc.y + 36, { size: 26, maxW: acc.w - 116 });
    text(ctx, 'Minecraft Java Edition (MFA)', acc.x + 100, acc.y + 66, { size: 14, color: C.accent, maxW: acc.w - 116 });

    const cp = { x: R.x + 14, y: acc.y + acc.h + 14, w: R.w - 28, h: 168 };
    box(ctx, cp, { fill: 'rgba(0,0,0,0.25)', r: 12 });
    text(ctx, 'CAPES SỞ HỮU', cp.x + 18, cp.y + 24, { size: 15, color: C.accent });
    const items = d.capes;
    if (!items.length) {
        text(ctx, 'Không có cape', cp.x + cp.w / 2, cp.y + 80, { size: 16, color: C.sub, align: 'center' });
    } else {
        const n = Math.min(items.length, 6), gap = 10;
        const tile = Math.min(70, Math.floor((cp.w - 28 - (n - 1) * gap) / n));
        let x = cp.x + (cp.w - (n * tile + (n - 1) * gap)) / 2;
        const y = cp.y + 44 + Math.round((70 - tile) / 2);
        for (let i = 0; i < n; i++, x += tile + gap) {
            box(ctx, { x, y, w: tile, h: tile }, { fill: '#1d1830', line: C.panelLine, r: 10 });
            const it = items[i];
            let img = null;
            if (it.url) { const buf = await deps.fetchBuffer(it.url).catch(() => null); if (buf) img = await loadImage(buf).catch(() => null); }
            if (img) ctx.drawImage(img, x + 6, y + 6, tile - 12, tile - 12);
            else text(ctx, it.name.slice(0, 7), x + tile / 2, y + tile / 2, { size: 13, align: 'center', maxW: tile - 6 });
        }
    }
    text(ctx, `${items.length} cape`, cp.x + cp.w / 2, cp.y + cp.h - 22, { size: 14, color: C.sub, align: 'center' });

    const pr = { x: R.x + 14, y: cp.y + cp.h + 14, w: R.w - 28, h: R.y + R.h - (cp.y + cp.h + 14) - 14 };
    box(ctx, pr, { fill: 'rgba(255,211,107,0.07)', line: 'rgba(255,211,107,0.55)', r: 12, lw: 2 });
    text(ctx, 'GIÁ BÁN', pr.x + 18, pr.y + pr.h / 2 - 22, { size: 14, color: C.sub });
    text(ctx, d.price, pr.x + 18, pr.y + pr.h / 2 + 14, { size: 34, color: C.gold, maxW: pr.w - 210 });
    const badge = { x: pr.x + pr.w - 168, y: pr.y + (pr.h - 34) / 2 + 12, w: 152, h: 34 };
    box(ctx, badge, { fill: 'rgba(94,224,160,0.15)', line: null, r: 9 });
    text(ctx, 'TỰ ĐỘNG GIAO ACC', badge.x + badge.w / 2, badge.y + badge.h / 2 + 1, { size: 13, color: C.green, align: 'center', maxW: badge.w - 10 });
}

const GROUND = L.y + L.h - 90;
const CX = L.x + L.w / 2;
function drawRing(ctx, t) {
    const pulse = 0.75 + 0.25 * Math.sin(t * Math.PI * 4);
    ctx.save();
    ctx.translate(CX, GROUND + 4);
    ctx.scale(1, 0.28);
    const glow = ctx.createRadialGradient(0, 0, 10, 0, 0, 110);
    glow.addColorStop(0, `rgba(182,155,255,${(0.35 * pulse).toFixed(2)})`);
    glow.addColorStop(1, 'rgba(182,155,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(0, 0, 110, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = `rgba(200,185,255,${(0.8 * pulse).toFixed(2)})`;
    ctx.beginPath(); ctx.arc(0, 0, 72, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 3;
    ctx.strokeStyle = `rgba(200,185,255,${(0.45 * pulse).toFixed(2)})`;
    ctx.beginPath(); ctx.arc(0, 0, 48, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
}

// data: { qrBuf, username, price (số tiền), capes, orderCode, brand }
// deps (kiểm thử): { fetchTexture, fetchSkinImage, fetchBuffer }
// Trả về { buffer, name } (qr.gif / qr.png)
async function renderPaymentImage(data, deps = {}) {
    const qrBuf = data.qrBuf;
    try {
        const renderer = require('./cardRenderer');   // nạp font CardFallback
        const fetchTexture = deps.fetchTexture || renderer.fetchSkinTexture;
        const fetchSkinImage = deps.fetchSkinImage || (async (n) => (await renderer.fetchSkinData(n))?.skinImg || null);
        const fetchBuffer = deps.fetchBuffer || renderer.fetchBuffer;
        const name = displayName(data.username);
        const skinName = name === 'NON' ? 'MHF_Steve' : name;

        const texture = await fetchTexture(skinName).catch(() => null);
        const prepared = texture ? skin3d.prepareSkin(texture, createCanvas) : null;
        const flat = prepared ? null : await fetchSkinImage(skinName).catch(() => null);

        const d = {
            qr: await loadImage(qrBuf), name, brand: String(data.brand || 'SHOP'),
            price: Number(data.price) > 0 ? vnd(data.price) : String(data.price || ''),
            capes: capeItems(data.capes), orderCode: data.orderCode || '', skinImg: prepared?.img || null
        };
        const base = createCanvas(W, H);
        await drawStatic(base.getContext('2d'), d, { fetchBuffer });

        if (!prepared) {
            const ctx = base.getContext('2d');
            drawRing(ctx, 0);
            if (flat) {
                const maxH = GROUND - L.y - 80, maxW = L.w - 80;
                const r = Math.min(maxW / flat.width, maxH / flat.height);
                const dw = Math.round(flat.width * r), dh = Math.round(flat.height * r);
                ctx.drawImage(flat, Math.round(CX - dw / 2), GROUND - dh, dw, dh);
            }
            return { buffer: base.toBuffer('image/png'), name: 'qr.png' };
        }

        // GIF: mỗi khung vẽ lại nhân vật, vòng sáng và đốm sáng trên nền đứng yên
        const canvas = createCanvas(W, H);
        const ctx = canvas.getContext('2d');
        const sparks = Array.from({ length: 14 }, (_, i) => ({
            x: L.x + 30 + ((i * 97) % (L.w - 60)), y0: L.y + 80 + ((i * 173) % (L.h - 200)), sp: 0.6 + (i % 4) * 0.25, ph: (i * 0.37) % 1
        }));
        const scale = (GROUND - L.y - 90) / 32;
        const frame = (t) => {
            ctx.drawImage(base, 0, 0);
            drawRing(ctx, t);
            for (const p of sparks) {
                const k = (t * p.sp + p.ph) % 1;
                ctx.fillStyle = `rgba(220,210,255,${(0.75 * Math.sin(k * Math.PI)).toFixed(2)})`;
                ctx.fillRect(Math.round(p.x), Math.round(p.y0 - k * 40), 3, 3);
            }
            // quay qua trái rồi qua phải, nhấp nhô lên xuống nhẹ (2 nhịp mỗi vòng)
            const yaw = Math.sin(t * Math.PI * 2) * 0.95;
            const bob = (1 - Math.cos(t * Math.PI * 4)) / 2 * 8;
            skin3d.drawPlayer(ctx, prepared, { cx: CX, ground: GROUND - 4 - bob, s: scale, yaw });
            return ctx.getImageData(0, 0, W, H).data;
        };

        // Bảng màu chung (có sẵn đen / trắng tinh cho mã QR), chừa 1 màu làm trong suốt
        const samples = [0, 0.25, 0.5, 0.75].map(t => frame(t));
        const all = new Uint8Array(samples.length * W * H + 8000 * 4);
        let off = 0;
        for (const smp of samples) {   // lấy mẫu 1/4 điểm ảnh cho nhanh
            for (let p = 0; p < smp.length; p += 16) { all[off++] = smp[p]; all[off++] = smp[p + 1]; all[off++] = smp[p + 2]; all[off++] = 255; }
        }
        for (let n = 0; n < 8000; n++) { const v = n < 4000 ? 0 : 255; all[off++] = v; all[off++] = v; all[off++] = v; all[off++] = 255; }
        const palette = quantize(all.subarray(0, off), 255, { format: 'rgb565' });
        const TRANSPARENT = palette.length;
        const colors = palette.slice();
        palette.push([255, 0, 255]);

        const gif = GIFEncoder();
        let prev = null;
        for (let i = 0; i < FRAMES; i++) {
            const idx = applyPalette(frame(i / FRAMES), colors, 'rgb565');
            if (!prev) {
                gif.writeFrame(idx, W, H, { palette, delay: DELAY, repeat: 0, dispose: 1 });
            } else {
                // chỉ ghi điểm ảnh đổi so với khung trước, còn lại trong suốt (GIF nhẹ hơn nhiều)
                const out = new Uint8Array(idx.length);
                for (let p = 0; p < idx.length; p++) out[p] = idx[p] === prev[p] ? TRANSPARENT : idx[p];
                gif.writeFrame(out, W, H, { delay: DELAY, transparent: true, transparentIndex: TRANSPARENT, dispose: 1 });
            }
            prev = idx;
            await tick();
        }
        gif.finish();
        return { buffer: Buffer.from(gif.bytes()), name: 'qr.gif' };
    } catch (err) {
        return { buffer: qrBuf, name: 'qr.png' };
    }
}

// Giữ tên cũ: chỉ có QR + username
const composeQrWithSkin = (qrBuf, username, deps = {}) => renderPaymentImage({ qrBuf, username }, deps);

module.exports = { renderPaymentImage, composeQrWithSkin };
