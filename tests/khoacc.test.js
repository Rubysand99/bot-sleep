// Kiểm thử /khoacc: nút card, chặn mua, db khóa / mở khóa
const assert = require('assert');
const fs = require('fs');
const path = require('path');
let pass = 0;
const t = (n, f) => { f(); pass++; console.log(`  ✅ ${n}`); };
const { buildCardRow } = require('../utils/cardButtons');

t('card locked: nút bị vô hiệu hóa, không có nút BUY', () => {
    const row = buildCardRow('locked', 'Abc', '1').toJSON();
    assert.ok(row.components[0].disabled === true && /locked_acc_abc/.test(row.components[0].custom_id));
    assert.ok(!row.components.some(c => /^buy_acc_/.test(c.custom_id)));
    assert.ok(buildCardRow('available', 'Abc', '1').toJSON().components.some(c => /^buy_acc_abc$/.test(c.custom_id)));
});
t('lệnh khoacc hợp lệ, bật cho autobuy, chỉ Staff/Owner', () => {
    const j = require('../commands/khoacc').data.toJSON();
    assert.strictEqual(j.name, 'khoacc');
    assert.deepStrictEqual(j.options.map(o => o.name), ['acc', 'mokhoa']);
    const idx = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
    assert.ok(/STAFF_RESTRICTED_COMMANDS = \[[^\]]*'khoacc'/.test(idx));
    assert.ok(/existing\.status === 'LOCKED'/.test(idx), 'nút BUY phải chặn acc LOCKED');
    assert.ok(/current\?\.status === 'LOCKED' \? 'LOCKED'/.test(idx), '/add_acc không được mở khóa ngầm');
});
t('db: khóa chỉ từ AVAILABLE, mở khóa chỉ từ LOCKED', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'utils', 'db.js'), 'utf8');
    assert.ok(/status: 'AVAILABLE' \}, \{ \$set: \{ status: 'LOCKED'/.test(src));
    assert.ok(/status: 'LOCKED' \}, \{ \$set: \{ status: 'AVAILABLE'/.test(src));
});
console.log(`\n${pass} kiểm thử /khoacc đạt`);
