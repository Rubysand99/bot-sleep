// Kiểm thử gom thay đổi của /editaccount
const assert = require('assert');
const { buildEditPatch, normCapes } = require('../utils/editAccount');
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
console.log(`\n${pass} kiểm thử /editaccount đạt`);
