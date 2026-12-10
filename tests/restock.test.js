// Kiểm thử thông báo /restock theo mẫu THÔNG BÁO RESTOCK
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
process.env.BOT_PROFILE = 'cartone';
const r = require('../utils/restock');

let pass = 0;
const tests = [];
const t = (name, fn) => tests.push([name, fn]);

const guild = { id: 'G1', iconURL: () => 'https://cdn/icon.png', channels: { cache: new Map([['1574313882846101524', {}]]) } };

t('tiêu đề, emoji cube, logo server, câu mặc định, danh sách kênh, Note, GIF', () => {
    const e = r.buildRestockEmbed({ guild, channelIds: ['111111111111111111', '222222222222222222'], hasBanner: true }).toJSON();
    assert.ok(e.description.includes('RESTOCK — ZIN YEAH STORE'));
    assert.ok(e.description.includes('<a:88103minecraftcube:1580207948993658960> **DANH SÁCH MỤC NHẬP LẠI:**'));
    assert.ok(e.description.includes(r.DEFAULT_TEXT));
    assert.ok(e.description.includes('> <a:c2muiten:1580407229671014569> <#111111111111111111>\n> <a:c2muiten:1580407229671014569> <#222222222222222222>'));
    assert.ok(e.description.includes('> ⚠️ **Lưu ý:** <#1574313882846101524>') || /> .* \*\*Lưu ý:\*\* <#1574313882846101524>/.test(e.description));
    assert.ok(!/discord\.gg/.test(e.description), 'không có link mời');
    assert.ok(e.description.endsWith('<a:cenar_card_success:1546837455947304961> Bảo hành đầy đủ•<a:alarm:1546837401861754880> Hỗ trợ 24/7•<a:Moneyh:1580438137853710366> Uy tín hàng đầu'), 'dòng cuối');
    assert.strictEqual(e.thumbnail.url, 'https://cdn/icon.png');
    assert.strictEqual(e.image.url, `attachment://${r.BANNER_NAME}`);
    assert.ok(e.footer.text.includes('Cập nhật tự động'));
});
t('lời nhắn riêng thay câu mặc định; không có GIF thì không có ảnh', () => {
    const e = r.buildRestockEmbed({ guild, channelIds: [], text: 'Hàng mới về!' }).toJSON();
    assert.ok(e.description.includes('*Hàng mới về!*') && !e.description.includes(r.DEFAULT_TEXT));
    assert.ok(e.description.includes('chưa có acc'));
    assert.ok(!e.image);
});
t('quá nhiều kênh: cắt bớt, mô tả không vượt giới hạn', () => {
    const ids = Array.from({ length: 300 }, (_, i) => String(100000000000000000n + BigInt(i)));
    const e = r.buildRestockEmbed({ guild, channelIds: ids }).toJSON();
    assert.ok(e.description.length <= 4096);
    assert.ok(/và \d+ kênh khác/.test(e.description));
});
t('GIF mặc định: dùng file có sẵn trong repo, không tải gì', async () => {
    delete process.env.RESTOCK_GIF;
    const buf = await r.loadBanner(null, { axiosGet: async () => { throw new Error('không được tải'); } });
    assert.ok(buf && buf.subarray(0, 6).toString() === 'GIF89a');
});
t('GIF: tải 1 lần rồi dùng file đã lưu; link hết hạn thì xin link mới', async () => {
    const backup = fs.existsSync(r.CACHE_FILE) ? fs.readFileSync(r.CACHE_FILE) : null;
    try {
        if (fs.existsSync(r.CACHE_FILE)) fs.unlinkSync(r.CACHE_FILE);
        const calls = [];
        const gif = Buffer.alloc(500, 7);
        const client = { rest: { post: async (route, { body }) => { calls.push(route); return { refreshed_urls: [{ original: body.attachment_urls[0], refreshed: 'https://cdn.discordapp.com/new.gif' }] }; } } };
        const axiosGet = async (url) => { calls.push(url); if (url.endsWith('new.gif')) return { data: gif }; throw new Error('404'); };
        process.env.RESTOCK_GIF = 'https://cdn.discordapp.com/attachments/1/2/old.gif?ex=1';
        const buf = await r.loadBanner(client, { axiosGet });
        assert.ok(buf && buf.equals(gif));
        assert.ok(calls.includes('/attachments/refresh-urls'));
        const again = await r.loadBanner(client, { axiosGet: async () => { throw new Error('không được gọi'); } });
        assert.ok(again.equals(gif), 'dùng file đã lưu');
    } finally {
        delete process.env.RESTOCK_GIF;
        if (backup) fs.writeFileSync(r.CACHE_FILE, backup); else if (fs.existsSync(r.CACHE_FILE)) fs.unlinkSync(r.CACHE_FILE);
    }
});

t('QR payOS: ảnh 3 khung GIF khi có skin 3D; skin phẳng / không skin thì PNG; lỗi thì giữ QR gốc', async () => {
    const { createCanvas, loadImage } = require('@napi-rs/canvas');
    const { composeQrWithSkin } = require('../utils/qrSkin');
    const qr = await require('../utils/payos').qrToPng('test-qr');
    const tex = createCanvas(64, 64); tex.getContext('2d').fillRect(0, 0, 64, 64);
    const out = await composeQrWithSkin(qr, 'Steve', { fetchTexture: async () => tex });
    assert.strictEqual(out.name, 'qr.gif');
    assert.strictEqual(out.buffer.subarray(0, 6).toString(), 'GIF89a');
    assert.ok(out.buffer.length < 8 * 1024 * 1024, 'dưới giới hạn file Discord');
    const flat = await composeQrWithSkin(qr, 'Steve', { fetchTexture: async () => null, fetchSkinImage: async () => tex });
    assert.strictEqual(flat.name, 'qr.png');
    const img = await loadImage(flat.buffer);
    assert.ok(img.width > img.height, 'ảnh ngang: nhân vật + QR');
    const { renderPaymentImage } = require('../utils/qrSkin');
    const full = await renderPaymentImage({ qrBuf: qr, username: 'Steve', price: 165000, capes: 'Pan, Common', orderCode: 'ABC123', brand: 'Zin Yeah Store' }, { fetchTexture: async () => tex });
    assert.strictEqual(full.name, 'qr.gif');
    // đọc kích thước trong đầu file GIF (không giải mã cả GIF)
    assert.strictEqual(full.buffer.readUInt16LE(6), 1200);
    assert.strictEqual(full.buffer.readUInt16LE(8), 620);
    // không có skin: vẫn vẽ ảnh 3 khung (PNG), chỉ thiếu nhân vật
    const noSkin = await composeQrWithSkin(qr, 'Steve', { fetchTexture: async () => null, fetchSkinImage: async () => null });
    assert.ok(noSkin.name === 'qr.png' && noSkin.buffer !== qr && (await loadImage(noSkin.buffer)).width === 1200);
    // lỗi bất ngờ (QR hỏng): trả lại QR gốc
    const bad = Buffer.from('khong-phai-anh');
    assert.ok((await composeQrWithSkin(bad, 'Steve', { fetchTexture: async () => tex })).buffer === bad);
});

(async () => {
    for (const [name, fn] of tests.filter(([n]) => !process.env.ONLY || n.startsWith(process.env.ONLY))) {
        try { await fn(); pass++; console.log(`  ✅ ${name}`); }
        catch (e) { console.log(`  ❌ ${name}\n     ${e.stack}`); process.exitCode = 1; }
    }
    console.log(`\n${pass}/${tests.length} kiểm thử /restock đạt`);
})();
