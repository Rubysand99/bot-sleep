// Kiểm thử gom thay đổi của /editaccount
const assert = require('assert');
const { buildEditPatch, normCapes, stockChannelName, STOCK_NAME_RE, USERNAME_RE } = require('../utils/editAccount');
let pass = 0;
const t = (n, f) => { f(); pass++; console.log(`  ✅ ${n}`); };
const acc = { username: 'abc', price: '100k', rank: 'NON', capes: 'Migrator', sellerId: '1' };

t('không nhập gì: không có thay đổi', () => {
    const r = buildEditPatch(acc, {});
    assert.deepStrictEqual(r.changed, []); assert.strictEqual(r.credentials, null);
});
t('đổi giá / rank / capes / seller', () => {
    const r = buildEditPatch(acc, { price: '150k', rank: 'MVP+', capes: 'Vanilla, Optifine', sellerId: '2' });
    assert.deepStrictEqual(r.changed, ['price', 'rank', 'capes', 'seller']);
    assert.deepStrictEqual(r.patch, { price: '150k', rank: 'MVP+', capes: 'Vanilla, Optifine', sellerId: '2' });
});
t('giá không hợp lệ hoặc giống cũ thì bỏ qua; rank NON xóa rank', () => {
    assert.deepStrictEqual(buildEditPatch(acc, { price: 'abc' }).changed, []);
    assert.deepStrictEqual(buildEditPatch(acc, { price: '100k' }).changed, []);
    assert.strictEqual(buildEditPatch({ ...acc, rank: 'VIP' }, { rank: 'non' }).patch.rank, 'NON');
});
t('capes: NON xóa hết, emoji bỏ trùng', () => {
    assert.strictEqual(normCapes('NON'), '');
    assert.strictEqual(buildEditPatch(acc, { capes: 'non' }).patch.capes, '');
    assert.strictEqual(normCapes('<:a:111> <:a:111> <:b:222>'), '<:a:111> <:b:222>');
});
t('đăng nhập: chỉ ô được nhập, NON = xóa ô đó', () => {
    const r = buildEditPatch(acc, { password: 'p@ss', secretKey: 'NON' });
    assert.deepStrictEqual(r.credentials, { password: 'p@ss', secretKey: '' });
    assert.deepStrictEqual(r.changed, ['credentials']);
    assert.deepStrictEqual(r.patch, {});
});
t('tên kênh stock: ✅・160k・username', () => {
    assert.strictEqual(stockChannelName('✅', '160k', 'Steve'), '✅・160k・Steve');
    assert.strictEqual(stockChannelName('⌛', '1.2M', 'non1a2b3c'), '⌛・1.2M・NON');
    assert.strictEqual(stockChannelName('✅', '160k', ''), '✅・160k・NON');
    assert.ok(STOCK_NAME_RE.test('✅・190k・3-cape') && STOCK_NAME_RE.test('⌛・160k・4-Steve account mc') && STOCK_NAME_RE.test('✅・160k・4-steve-account-mc') && STOCK_NAME_RE.test('✅・160k・4-Steve') && STOCK_NAME_RE.test('✅・160k・steve'));
    assert.ok(!STOCK_NAME_RE.test('❌・190k・3-cape') && !STOCK_NAME_RE.test('chat-chung'));
});
t('username mới hợp lệ: 1-16 ký tự chữ, số, _', () => {
    assert.ok(USERNAME_RE.test('Steve_01') && !USERNAME_RE.test('co dau') && !USERNAME_RE.test('a'.repeat(17)) && !USERNAME_RE.test(''));
});
console.log(`\n${pass} kiểm thử /editaccount đạt`);
