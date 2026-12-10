// Ảnh QR payOS kèm nhân vật Minecraft của acc đứng bên trái (ghép thành 1 ảnh PNG).
// Không tải được skin thì trả lại ảnh QR gốc.
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const skin3d = require('./skin3d');

const NON_KEY_RE = /^non[0-9a-f]{6}$/i;
const H = 600, SKIN_W = 420;

function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
}

// deps (cho kiểm thử): { fetchTexture(name) -> Image|null, fetchSkinImage(name) -> Image|null }
async function composeQrWithSkin(qrBuf, username, deps = {}) {
    try {
        const renderer = require('./cardRenderer');
        const fetchTexture = deps.fetchTexture || renderer.fetchSkinTexture;
        const fetchSkinImage = deps.fetchSkinImage || (async (n) => (await renderer.fetchSkinData(n))?.skinImg || null);
        const name = !username || NON_KEY_RE.test(String(username)) ? 'MHF_Steve' : String(username);

        const texture = await fetchTexture(name).catch(() => null);
        const prepared = texture ? skin3d.prepareSkin(texture, createCanvas) : null;
        const flat = prepared ? null : await fetchSkinImage(name).catch(() => null);
        if (!prepared && !flat) return qrBuf;

        const qr = await loadImage(qrBuf);
        const W = SKIN_W + H;
        const canvas = createCanvas(W, H);
        const ctx = canvas.getContext('2d');

        // Nền: tối bên trái, đỏ đậm sau mã QR
        const bg = ctx.createLinearGradient(0, 0, W, H);
        bg.addColorStop(0, '#15161c');
        bg.addColorStop(0.45, '#2a0f14');
        bg.addColorStop(1, '#5c0a10');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, W, H);

        // Vệt sáng dưới chân nhân vật
        const glow = ctx.createRadialGradient(SKIN_W / 2, H - 70, 10, SKIN_W / 2, H - 70, 150);
        glow.addColorStop(0, 'rgba(120,170,255,0.35)');
        glow.addColorStop(1, 'rgba(120,170,255,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, H - 220, SKIN_W, 220);

        const ground = H - 60;
        if (prepared) {
            skin3d.drawPlayer(ctx, prepared, { cx: SKIN_W / 2, ground, s: (H - 150) / 32, yaw: -0.5 });
        } else {
            const maxH = H - 150, maxW = SKIN_W - 80;
            const r = Math.min(maxW / flat.width, maxH / flat.height);
            const dw = Math.round(flat.width * r), dh = Math.round(flat.height * r);
            ctx.drawImage(flat, Math.round(SKIN_W / 2 - dw / 2), ground - dh, dw, dh);
        }

        // Tên acc trên đầu nhân vật
        const label = NON_KEY_RE.test(String(username || '')) || !username ? 'NON' : String(username);
        ctx.font = 'bold 30px CardFallback, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffffff';
        ctx.fillText(label, SKIN_W / 2, 48);

        // Mã QR trong khung trắng bo góc
        const pad = 30, box = H - pad * 2;
        ctx.fillStyle = '#ffffff';
        roundRect(ctx, SKIN_W + pad, pad, box, box, 24);
        ctx.fill();
        ctx.save();
        roundRect(ctx, SKIN_W + pad + 12, pad + 12, box - 24, box - 24, 16);
        ctx.clip();
        ctx.drawImage(qr, SKIN_W + pad + 12, pad + 12, box - 24, box - 24);
        ctx.restore();

        return canvas.toBuffer('image/png');
    } catch (err) {
        return qrBuf;
    }
}

module.exports = { composeQrWithSkin };
