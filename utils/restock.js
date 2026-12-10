// Thông báo /restock theo mẫu "THÔNG BÁO RESTOCK": logo server, danh sách kênh stock, khối Note, GIF to bên dưới.
// GIF mặc định là assets/restock-banner.gif (có sẵn trong repo). Đặt RESTOCK_GIF = link để dùng GIF khác:
// bot tải 1 lần rồi lưu ở data/restock-banner.gif để link Discord hết hạn vẫn dùng được.
const fs = require('fs');
const path = require('path');
const { EmbedBuilder } = require('discord.js');
const profile = require('./profile');
const { stockNoteRows } = require('./stockNote');

const emojis = require('./emojis');
const ASSET_FILE = path.join(__dirname, '..', 'assets', 'restock-banner.gif');
const GIF_URL = () => (process.env.RESTOCK_GIF || '').trim();
const CACHE_FILE = path.join(__dirname, '..', 'data', 'restock-banner.gif');
const BANNER_NAME = 'restock-banner.gif';
const DEFAULT_TEXT = 'Kho acc Minecraft vừa được bổ sung hàng mới, xem ngay tại các kênh bên dưới:';
const MAX_DESC = 4000;

// Dòng cuối embed: Bảo hành • Hỗ trợ • Uy tín. Emoji custom bot không thấy thì dùng emoji thường
const TRUST = [
    ['<a:cenar_card_success:1546837455947304961>', '✅', 'Bảo hành đầy đủ'],
    ['<a:alarm:1546837401861754880>', '⏰', 'Hỗ trợ 24/7'],
    ['<a:Moneyh:1580438137853710366>', '💸', 'Uy tín hàng đầu']
];
function trustLine() {
    return TRUST.map(([custom, fb, label]) => {
        const p = emojis.parseEmoji(custom);
        return `${p && emojis.isVisible(p.id) ? custom : fb} ${label}`;
    }).join('•');
}

// Nội dung embed. channelIds: id kênh stock theo thứ tự; text: lời nhắn thay cho câu mặc định
function buildRestockEmbed({ guild, channelIds = [], text = '', hasBanner = false, botAvatarUrl = null }) {
    const brand = profile.brand();
    const cube = emojis.text('restock', guild?.id || null);
    const arrow = emojis.text('restock_kenh', guild?.id || null);
    const head = [
        `-# 💸 THÔNG BÁO RESTOCK — ${brand.toUpperCase()} 💸`,
        `## ${cube} RESTOCK — ${brand.toUpperCase()}`,
        `*${String(text || '').trim() || DEFAULT_TEXT}*`,
        '',
        `${cube} **DANH SÁCH MỤC NHẬP LẠI:**`
    ];
    const note = stockNoteRows({ guild });
    const tail = note.length ? ['', ...note.map(l => `> ${l}`)] : [];
    tail.push('', trustLine());

    const list = channelIds.length ? channelIds.map(id => `> ${arrow} <#${id}>`) : ['> *Hiện chưa có acc nào trong kho.*'];
    // Cắt bớt danh sách nếu quá dài, giữ nguyên phần đầu và khối Note
    const fixed = head.join('\n').length + tail.join('\n').length + 40;
    let shown = [];
    let used = fixed;
    for (const l of list) {
        if (used + l.length + 1 > MAX_DESC) break;
        shown.push(l); used += l.length + 1;
    }
    if (shown.length < list.length) shown.push(`> *... và ${list.length - shown.length} kênh khác*`);

    const embed = new EmbedBuilder()
        .setColor('#2ecc71')
        .setDescription([...head, ...shown, ...tail].join('\n'))
        .setFooter({ text: `${brand} • Cập nhật tự động`, iconURL: botAvatarUrl || undefined })
        .setTimestamp();
    const icon = guild?.iconURL?.({ size: 256, extension: 'png' });
    if (icon) embed.setThumbnail(icon);
    if (hasBanner) embed.setImage(`attachment://${BANNER_NAME}`);
    return embed;
}

// Lấy GIF: file đã lưu -> tải link -> (link hết hạn) xin Discord link mới rồi tải. Không được thì trả null.
async function loadBanner(client, { axiosGet } = {}) {
    const readAsset = () => { try { return fs.readFileSync(ASSET_FILE); } catch { return null; } };
    if (!GIF_URL()) return readAsset();
    try { if (fs.existsSync(CACHE_FILE)) return fs.readFileSync(CACHE_FILE); } catch { /* bỏ qua */ }
    const get = axiosGet || ((url) => require('axios').get(url, { responseType: 'arraybuffer', timeout: 15000 }));
    const tryGet = async (url) => {
        try {
            const r = await get(url);
            const buf = Buffer.from(r.data);
            return buf.length > 100 ? buf : null;
        } catch { return null; }
    };
    const url = GIF_URL();
    let buf = await tryGet(url);
    if (!buf && /cdn\.discordapp\.com|media\.discordapp\.net/.test(url) && client?.rest) {
        try {
            const res = await client.rest.post('/attachments/refresh-urls', { body: { attachment_urls: [url] } });
            const fresh = res?.refreshed_urls?.[0]?.refreshed;
            if (fresh) buf = await tryGet(fresh);
        } catch { /* bỏ qua */ }
    }
    if (!buf) return readAsset();
    if (buf) {
        try { fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true }); fs.writeFileSync(CACHE_FILE, buf); } catch { /* bỏ qua */ }
    }
    return buf;
}

module.exports = { buildRestockEmbed, loadBanner, BANNER_NAME, DEFAULT_TEXT, CACHE_FILE, ASSET_FILE };
