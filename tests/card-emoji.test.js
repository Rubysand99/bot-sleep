// Nút BUY không bao giờ làm hỏng tin nhắn vì emoji custom không hợp lệ (chạy độc lập: node tests/card-emoji.test.js)
const assert = require('assert');
const path = require('path');
let pass = 0;
const t = (name, fn) => { fn(); pass++; console.log('  ✅ ' + name); };

function load() {
    for (const k of Object.keys(require.cache)) if (k.includes(path.sep + 'utils' + path.sep) && !k.includes('node_modules')) delete require.cache[k];
    return require(path.join(__dirname, '..', 'utils', 'cardButtons.js'));
}
const emojiOf = (row) => row.components.map(b => b.data.emoji);
const labelOf = (row) => row.components.map(b => b.data.label.trim());
const BUY = '1582230747845234878', READY = '1564401878995832934', LOADING = '1582655317307555840', SOLD = '1582656062488584202';

console.log('\nEmoji nút card:');
t('còn hàng: Mua Account (fr_cardpepe1) + Sẵn sàng giao dịch', () => {
    const m = load(); m.setEmojiChecker(() => true);
    const row = m.buildCardRow('available', 'Acc1');
    assert.deepStrictEqual(labelOf(row), ['Mua Account', 'Sẵn sàng giao dịch']);
    assert.deepStrictEqual(emojiOf(row).map(e => e.id), [BUY, READY]);
});
t('đang giao dịch: cả 2 nút emoji loading, nhãn Đang Giao Dịch / Đang bán', () => {
    const m = load(); m.setEmojiChecker(() => true);
    const row = m.buildCardRow('pending', 'Acc1');
    assert.deepStrictEqual(labelOf(row), ['Đang Giao Dịch', 'Đang bán']);
    assert.deepStrictEqual(emojiOf(row).map(e => e.id), [LOADING, LOADING]);
});
t('đã bán: cả 2 nút emoji chiuboal', () => {
    const m = load(); m.setEmojiChecker(() => true);
    const row = m.buildCardRow('sold', 'Acc1');
    assert.deepStrictEqual(labelOf(row), ['SOLD', 'Đã bán']);
    assert.deepStrictEqual(emojiOf(row).map(e => e.id), [SOLD, SOLD]);
});
t('bot KHÔNG thấy emoji -> đổi sang emoji thường, không còn id lỗi', () => {
    const m = load(); m.setEmojiChecker(() => false);
    for (const s of ['available', 'pending', 'sold']) for (const e of emojiOf(m.buildCardRow(s, 'Acc1'))) assert.ok(e.name && !e.id, s);
});
t('chưa gắn hàm kiểm tra -> dùng emoji custom', () => {
    const m = load();
    assert.strictEqual(emojiOf(m.buildCardRow('available', 'Acc1'))[0].id, BUY);
});
console.log(`\n${pass}/5 kiểm thử emoji nút đạt`);
