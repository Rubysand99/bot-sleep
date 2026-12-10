// Dựng danh sách acc cho /listacc (không bao giờ đưa thông tin đăng nhập vào)
const { formatPriceDisplay } = require('./money');

const STATUS_LABEL = { AVAILABLE: '🟢 Đang bán', LOCKED: '🔐 Khóa', PROCESSING: '⏳ Đang có đơn', SOLD: '🔴 Đã bán' };
const FILTERS = {
    chuaban: s => s !== 'SOLD',
    dangban: s => s === 'AVAILABLE',
    khoa: s => s === 'LOCKED',
    codon: s => s === 'PROCESSING',
    daban: s => s === 'SOLD',
    tatca: () => true
};
const ORDER = { AVAILABLE: 0, LOCKED: 1, PROCESSING: 2, SOLD: 3 };

function accountLine(a) {
    const nonKey = /^non[0-9a-f]{6}$/.test(String(a.username || ''));
    const name = nonKey ? `${a.username}\` (không username)\`` : `${a.username}\``;
    const price = a.price ? formatPriceDisplay(a.price) : '?';
    const rank = a.rank && String(a.rank).toUpperCase() !== 'NON' ? a.rank : 'NON';
    const seller = a.sellerId ? ` · <@${a.sellerId}>` : '';
    return `\`${name} · ${price} · ${rank} · ${STATUS_LABEL[a.status] || a.status || '?'}${seller}`;
}

// Trả về { lines, total, shown, counts } — cắt cho vừa giới hạn mô tả embed (maxChars)
function buildList(accounts, filter = 'chuaban', maxChars = 3800) {
    const pass = FILTERS[filter] || FILTERS.chuaban;
    const counts = {};
    for (const a of accounts) counts[a.status] = (counts[a.status] || 0) + 1;
    const rows = accounts.filter(a => pass(a.status))
        .sort((x, y) => (ORDER[x.status] ?? 9) - (ORDER[y.status] ?? 9) || String(x.username).localeCompare(String(y.username)));
    const lines = [];
    let len = 0;
    for (const a of rows) {
        const l = accountLine(a);
        if (len + l.length + 1 > maxChars) break;
        lines.push(l); len += l.length + 1;
    }
    return { lines, total: rows.length, shown: lines.length, counts };
}

// Gợi ý khi gõ ô `acc` (autocomplete): acc đang bán (+ đang khóa), lọc theo chữ đã gõ, tối đa 25 gợi ý, tên <= 100 ký tự
// onlyStocked: chỉ acc đã đăng card trong kênh stock (có tin nhắn card)
function suggest(accounts, query = '', { onlyStocked = false } = {}) {
    const q = String(query || '').trim().toLowerCase();
    return accounts
        .filter(a => a.status === 'AVAILABLE' || a.status === 'LOCKED')
        .filter(a => !onlyStocked || (a.cardChannelId && a.cardMessageId))
        .filter(a => !q || String(a.username).toLowerCase().includes(q))
        .sort((x, y) => (ORDER[x.status] ?? 9) - (ORDER[y.status] ?? 9) || String(x.username).localeCompare(String(y.username)))
        .slice(0, 25)
        .map(a => {
            const nonKey = /^non[0-9a-f]{6}$/.test(String(a.username || ''));
            const rank = a.rank && String(a.rank).toUpperCase() !== 'NON' ? ` · ${a.rank}` : '';
            const label = `${a.status === 'LOCKED' ? '🔐 ' : ''}${nonKey ? `NON (${a.username})` : a.username} · ${a.price ? formatPriceDisplay(a.price) : '?'}${rank}`;
            return { name: label.slice(0, 100), value: String(a.username).slice(0, 100) };
        });
}

module.exports = { suggest, buildList, accountLine, STATUS_LABEL, FILTERS };
