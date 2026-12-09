// Khối Note nằm trong embed card ở kênh stock (không nằm trong bill). Kênh và emoji đặt bằng biến, mỗi server một khác.
//  Kênh:  BILL_KENH_DIEUKHOAN, BILL_KENH_DOITHONGTIN, BILL_KENH_2FA (hoặc KENH_2FA / `/config`), BILL_KENH_LUUY
//         (chưa đặt thì dùng kênh mặc định trong utils/constants.js > DEFAULT_CHANNELS, nếu kênh đó nằm trong server)
//  Emoji: đặt bằng /emoji set (note, settings, key, warning) hoặc biến BILL_EMOJI_NOTE / _SETTINGS / _KEY / _WARNING;
//         emoji custom bot không thấy thì tự dùng emoji thường
//  Khác:  BILL_NOTE (dòng ghi chú chung), BILL_FOOTER (dòng nhỏ cuối Note, mặc định không có)
const { cfg } = require('./runtime');
const emojis = require('./emojis');
const { parseAmount } = require('./money');

const fromEnvTrim = (name) => { const v = process.env[name]; return v && v.trim() ? v.trim() : ''; };

function buildStockNote({ guild }) {
    const gid = guild?.id || null;
    const E = {
        note: emojis.text('note', gid), settings: emojis.text('settings', gid),
        key: emojis.text('key', gid), warning: emojis.text('warning', gid)
    };
    const chId = (envName, ...alsoCfg) => cfg(envName, guild) || alsoCfg.map(n => cfg(n, guild)).find(Boolean) || '';
    const rows = [
        ['📜', 'Điều khoản', chId('BILL_KENH_DIEUKHOAN')],
        [E.settings, 'Cách đổi thông tin', chId('BILL_KENH_DOITHONGTIN')],
        [E.key, 'Nếu có 2fa', chId('BILL_KENH_2FA', 'KENH_2FA')],
        [E.warning, 'Lưu ý', chId('BILL_KENH_LUUY')]
    ];
    const lines = [];
    for (const [icon, label, id] of rows) if (id && /^\d{17,20}$/.test(id)) lines.push(`${icon} **${label}:** <#${id}>`);
    const extra = fromEnvTrim('BILL_NOTE');
    if (extra) lines.push('', extra);
    if (!lines.length) return '';
    const footer = fromEnvTrim('BILL_FOOTER');
    return [`--- ${E.note} Note ---`, ...lines, ...(footer ? [`-# ${footer}`] : [])].join('\n');
}

// 160000 -> "160,000 VND"
const formatListingPrice = (raw) => `${parseAmount(raw).toLocaleString('en-US')} VND`;
const orNon = (v) => (String(v ?? '').trim() || 'NON');

// Toàn bộ nội dung embed card stock theo mẫu "MFA LISTING":
//   tiêu đề, Username / Price / Capes, Seller, khối Rank, rồi khối Note (nếu có kênh)
function buildStockDescription({ guild, username, price, capes, rank, sellerId }) {
    const gid = guild?.id || null;
    const e = (k) => emojis.text(k, gid);
    const lines = [
        `${e('listing')} **MFA LISTING** ${e('listing')}`,
        `${e('username')} **Username:** ${orNon(username)}`,
        `${e('price')} **Price:** ${formatListingPrice(price)}`,
        `${e('cape')} **Capes:** ${orNon(capes)}`
    ];
    if (sellerId) lines.push(`${e('info')} **Seller:** <@${sellerId}>`);
    lines.push('', `--- ${e('rank')} Rank ---`, orNon(rank));
    const note = buildStockNote({ guild });
    if (note) lines.push('', note);
    return lines.join('\n');
}

module.exports = { buildStockNote, buildStockDescription, formatListingPrice };
