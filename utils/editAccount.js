// Gom các giá trị nhập ở /editaccount thành bản vá cho acc. Ô để trống = giữ nguyên, "NON" = xóa.
const { parseAmount } = require('./money');

const NON = 'NON';
const CRED_FIELDS = ['primaryEmail', 'recoveryCode', 'securityEmail', 'password', 'secretKey'];
const EMOJI_RE = /<(?:a)?:[a-zA-Z0-9_]+:[0-9]+>/g;

function normCapes(raw) {
    const text = String(raw || '').trim();
    if (!text || text.toUpperCase() === NON) return '';
    const emojis = Array.from(new Set(text.match(EMOJI_RE) || []));
    if (emojis.length) return emojis.join(' ');
    return text.split(/[,\n]+/).map(x => x.trim()).filter(Boolean).join(', ');
}

// input: { price, rank, capes, sellerId, primaryEmail... } (null / '' = không sửa)
// Trả về { patch (trường hiển thị cần lưu), credentials (chỉ ô được nhập; '' = xóa) hoặc null, changed: ['price', ...] }
function buildEditPatch(account, input) {
    const patch = {}, changed = [];
    const has = (v) => v !== null && v !== undefined && String(v).trim() !== '';

    if (has(input.price)) {
        const n = parseAmount(input.price);
        if (n > 0 && String(input.price).trim() !== String(account.price || '').trim()) { patch.price = String(input.price).trim(); changed.push('price'); }
    }
    if (has(input.rank)) {
        const rank = String(input.rank).trim();
        if (rank !== String(account.rank || NON)) { patch.rank = rank.toUpperCase() === NON ? NON : rank; changed.push('rank'); }
    }
    if (has(input.capes)) {
        const capes = normCapes(input.capes);
        if (capes !== String(account.capes || '')) { patch.capes = capes; changed.push('capes'); }
    }
    if (has(input.sellerId) && input.sellerId !== account.sellerId) { patch.sellerId = String(input.sellerId); changed.push('seller'); }

    let credentials = null;
    for (const f of CRED_FIELDS) {
        if (!has(input[f])) continue;
        credentials = credentials || {};
        const v = String(input[f]).trim();
        credentials[f] = v.toUpperCase() === NON ? '' : v;
    }
    if (credentials) changed.push('credentials');
    return { patch, credentials, changed };
}

// Tên kênh stock: ✅・160k・4-Steve account mc  (icon・giá・số cape-tên acc account mc)
const NON_KEY_RE = /^non[0-9a-f]{6}$/;
function stockChannelName(icon, priceDisplay, capeCount, username) {
    const name = NON_KEY_RE.test(String(username || '')) || !username ? 'NON' : String(username);
    return `${icon}・${priceDisplay}・${capeCount}-${name} account mc`.slice(0, 100);
}
// Kênh stock theo cả tên cũ (…・3-cape) lẫn tên mới (…・3-Steve account mc)
const STOCK_NAME_RE = /^[✅⌛]・[^・]+・\d+-.+$/u;
const USERNAME_RE = /^[A-Za-z0-9_]{1,16}$/;

module.exports = { stockChannelName, STOCK_NAME_RE, USERNAME_RE, buildEditPatch, normCapes, CRED_FIELDS };
