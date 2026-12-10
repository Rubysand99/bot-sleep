// Ảnh QR payOS kèm nhân vật Minecraft của acc đứng bên trái.
// Có skin 3D: GIF động, nhân vật quay qua quay lại và nhấp nhô lên xuống nhẹ, vòng sáng dưới chân và đốm sáng bay (mã QR đứng yên).
// Chỉ có ảnh skin phẳng: PNG tĩnh. Không tải được skin: trả lại ảnh QR gốc.
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { GIFEncoder, quantize, applyPalette } = require('gifenc');
const skin3d = require('./skin3d');

const NON_KEY_RE = /^non[0-9a-f]{6}$/i;
const H = 500, SKIN_W = 350;
const FRAMES = 24, DELAY = 90;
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

// Phần đứng yên: nền, tên acc, mã QR trong khung trắng
function drawStatic(ctx, qr, username, W) {
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#15161c');
    bg.addColorStop(0.45, '#2a0f14');
    bg.addColorStop(1, '#5c0a10');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    const label = NON_KEY_RE.test(String(username || '')) || !username ? 'NON' : String(username);
    ctx.font = 'bold 28px CardFallback, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(label, SKIN_W / 2, 44);

    const pad = 25, box = H - pad * 2;
    ctx.fillStyle = '#ffffff';
    roundRect(ctx, SKIN_W + pad, pad, box, box, 22);
    ctx.fill();
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(qr, SKIN_W + pad + 10, pad + 10, box - 20, box - 20);
    ctx.restore();
}

// Vòng sáng dưới chân (nhịp sáng nhẹ theo t)
function drawRing(ctx, ground, t) {
    const pulse = 0.75 + 0.25 * Math.sin(t * Math.PI * 4);
    const cx = SKIN_W / 2;
    ctx.save();
    ctx.translate(cx, ground + 4);
    ctx.scale(1, 0.28);
    const glow = ctx.createRadialGradient(0, 0, 10, 0, 0, 120);
    glow.addColorStop(0, `rgba(120,170,255,${(0.35 * pulse).toFixed(2)})`);
    glow.addColorStop(1, 'rgba(120,170,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(0, 0, 120, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = `rgba(170,205,255,${(0.8 * pulse).toFixed(2)})`;
    ctx.beginPath(); ctx.arc(0, 0, 80, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 3;
    ctx.strokeStyle = `rgba(170,205,255,${(0.45 * pulse).toFixed(2)})`;
    ctx.beginPath(); ctx.arc(0, 0, 55, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
}

// Trả về { buffer, name } (qr.gif / qr.png). deps (cho kiểm thử): { fetchTexture(name) -> Image|null, fetchSkinImage(name) -> Image|null }
async function composeQrWithSkin(qrBuf, username, deps = {}) {
    try {
        const renderer = require('./cardRenderer');
        const fetchTexture = deps.fetchTexture || renderer.fetchSkinTexture;
        const fetchSkinImage = deps.fetchSkinImage || (async (n) => (await renderer.fetchSkinData(n))?.skinImg || null);
        const name = !username || NON_KEY_RE.test(String(username)) ? 'MHF_Steve' : String(username);

        const texture = await fetchTexture(name).catch(() => null);
        const prepared = texture ? skin3d.prepareSkin(texture, createCanvas) : null;
        const flat = prepared ? null : await fetchSkinImage(name).catch(() => null);
        if (!prepared && !flat) return { buffer: qrBuf, name: 'qr.png' };

        const qr = await loadImage(qrBuf);
        const W = SKIN_W + H;
        const base = createCanvas(W, H);
        drawStatic(base.getContext('2d'), qr, username, W);
        const ground = H - 55;

        if (!prepared) {
            const ctx = base.getContext('2d');
            drawRing(ctx, ground, 0);
            const maxH = H - 130, maxW = SKIN_W - 70;
            const r = Math.min(maxW / flat.width, maxH / flat.height);
            const dw = Math.round(flat.width * r), dh = Math.round(flat.height * r);
            ctx.drawImage(flat, Math.round(SKIN_W / 2 - dw / 2), ground - dh, dw, dh);
            return { buffer: base.toBuffer('image/png'), name: 'qr.png' };
        }

        // GIF động: mỗi khung vẽ lại phần bên trái (nền + vòng sáng + đốm sáng + nhân vật)
        const canvas = createCanvas(W, H);
        const ctx = canvas.getContext('2d');
        const sparks = Array.from({ length: 14 }, (_, i) => ({
            x: 40 + ((i * 97) % (SKIN_W - 80)), y0: 60 + ((i * 173) % (H - 140)), sp: 0.6 + (i % 4) * 0.25, ph: (i * 0.37) % 1
        }));
        const frame = (t) => {
            ctx.drawImage(base, 0, 0);
            drawRing(ctx, ground, t);
            for (const p of sparks) {
                const k = (t * p.sp + p.ph) % 1;
                const a = Math.sin(k * Math.PI);
                ctx.fillStyle = `rgba(200,225,255,${(0.75 * a).toFixed(2)})`;
                const y = p.y0 - k * 40;
                ctx.fillRect(Math.round(p.x), Math.round(y), 3, 3);
            }
            // quay qua trái rồi qua phải như đang nhìn quanh
            const yaw = Math.sin(t * Math.PI * 2) * 0.95;
            // nhấp nhô lên xuống nhẹ (2 nhịp mỗi vòng), vòng sáng dưới chân đứng yên
            const bob = (1 - Math.cos(t * Math.PI * 4)) / 2 * 8;
            skin3d.drawPlayer(ctx, prepared, { cx: SKIN_W / 2, ground: ground - 4 - bob, s: (H - 130) / 32, yaw });
            return ctx.getImageData(0, 0, W, H).data;
        };

        // Bảng màu chung (có sẵn đen / trắng tinh cho mã QR), chừa 1 màu làm trong suốt
        const samples = [0, 0.25, 0.5, 0.75].map(t => frame(t));
        const swatch = new Uint8Array(4 * 2 * 4000);
        for (let n = 0; n < 8000; n++) { const v = n < 4000 ? 0 : 255; swatch.set([v, v, v, 255], n * 4); }
        const all = new Uint8Array(samples.reduce((n, c) => n + c.length / 4, 0) + swatch.length);
        let off = 0;
        for (const smp of samples) {   // lấy mẫu 1/4 điểm ảnh cho nhanh
            for (let p = 0; p < smp.length; p += 16) { all[off++] = smp[p]; all[off++] = smp[p + 1]; all[off++] = smp[p + 2]; all[off++] = 255; }
        }
        all.set(swatch, off); off += swatch.length;
        const palette = quantize(all.subarray(0, off), 255, { format: 'rgb565' });
        const TRANSPARENT = palette.length;
        palette.push([255, 0, 255]);

        const gif = GIFEncoder();
        let prev = null;
        for (let i = 0; i < FRAMES; i++) {
            const idx = applyPalette(frame(i / FRAMES), palette.slice(0, TRANSPARENT), 'rgb565');
            if (!prev) {
                gif.writeFrame(idx, W, H, { palette, delay: DELAY, repeat: 0, dispose: 1 });
            } else {
                // Chỉ ghi điểm ảnh đổi so với khung trước, còn lại trong suốt (GIF nhẹ hơn nhiều)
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

module.exports = { composeQrWithSkin };
