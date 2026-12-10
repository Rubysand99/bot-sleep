// Kiểm thử /listacc: lọc, sắp xếp, cắt độ dài, không lộ thông tin đăng nhập
const assert = require('assert');
const { buildList, accountLine, suggest } = require('../utils/listAcc');
let pass = 0;
const t = (n, f) => { f(); pass++; console.log(`  ✅ ${n}`); };
const accs = [
    { username: 'zed', price: '150k', rank: 'MVP+', status: 'SOLD', sellerId: '1' },
    { username: 'abc', price: '100k', rank: 'NON', status: 'AVAILABLE', sellerId: '2', password: 'bimat', credentials: 'x' },
    { username: 'non1a2b3c', price: '1.2M', status: 'LOCKED' },
    { username: 'bob', price: '80k', status: 'PROCESSING' }
];
t('mặc định: chưa bán, sắp theo trạng thái rồi tên; đếm đủ', () => {
    const r = buildList(accs);
    assert.strictEqual(r.total, 3);
    assert.ok(r.lines[0].includes('abc') && r.lines[1].includes('non1a2b3c') && r.lines[2].includes('bob'));
    assert.deepStrictEqual(r.counts, { SOLD: 1, AVAILABLE: 1, LOCKED: 1, PROCESSING: 1 });
});
t('lọc theo trạng thái', () => {
    assert.strictEqual(buildList(accs, 'daban').total, 1);
    assert.strictEqual(buildList(accs, 'khoa').total, 1);
    assert.strictEqual(buildList(accs, 'tatca').total, 4);
});
t('acc không username hiện rõ; không lộ mật khẩu', () => {
    assert.ok(accountLine(accs[2]).includes('không username'));
    assert.ok(!buildList(accs, 'tatca').lines.join('\n').includes('bimat'));
});
t('cắt theo giới hạn ký tự', () => {
    const many = Array.from({ length: 200 }, (_, i) => ({ username: `acc${i}`, price: '100k', status: 'AVAILABLE', sellerId: '123456789012345678' }));
    const r = buildList(many, 'chuaban', 3800);
    assert.ok(r.shown < 200 && r.lines.join('\n').length <= 3800 && r.total === 200);
});
t('gợi ý autocomplete: chỉ acc đang bán / khóa, lọc theo chữ, tối đa 25', () => {
    const r = suggest(accs, '');
    assert.deepStrictEqual(r.map(x => x.value), ['abc', 'non1a2b3c']);
    assert.ok(r[1].name.startsWith('🔐') && r[1].name.includes('NON (non1a2b3c)'));
    assert.deepStrictEqual(suggest(accs, 'AB').map(x => x.value), ['abc']);
    const many = Array.from({ length: 60 }, (_, i) => ({ username: `acc${i}`, status: 'AVAILABLE' }));
    assert.strictEqual(suggest(many).length, 25);
});
t('gợi ý /editaccount: chỉ acc đã đăng card trong kênh stock', () => {
    const list = [
        { username: 'coCard', status: 'AVAILABLE', cardChannelId: '1', cardMessageId: '2' },
        { username: 'chuaDang', status: 'AVAILABLE' },
        { username: 'khoaCoCard', status: 'LOCKED', cardChannelId: '1', cardMessageId: '3' }
    ];
    assert.deepStrictEqual(suggest(list, '', { onlyStocked: true }).map(x => x.value), ['coCard', 'khoaCoCard']);
    assert.strictEqual(suggest(list, '').length, 3);
});
t('gợi ý /editaccount: bỏ acc mà kênh card cho thấy đã bán', () => {
    const ch = (id, name, parentId) => [id, { id, name, parentId }];
    const channels = new Map([
        ch('c1', '✅・160k・ok', 'stock'),
        ch('c2', '❌・160k・ban', 'stock'),
        ch('c3', '✅・160k・trongsold', 'sold'),
        ch('c4', '✅・160k・sold2', 'sold2'),
        ch('stock', 'Stock'), ch('sold', 'Sold'), ch('sold2', 'Sold 2')
    ]);
    const list = ['c1', 'c2', 'c3', 'c4', 'daxoa'].map((c, i) => ({ username: 'a' + i, status: 'AVAILABLE', cardChannelId: c, cardMessageId: 'm' }));
    const r = suggest(list, '', { onlyStocked: true, channels, soldCatIdOf: () => 'sold' });
    assert.deepStrictEqual(r.map(x => x.value), ['a0']);
    // không có danh sách kênh: giữ hành vi cũ
    assert.strictEqual(suggest(list, '', { onlyStocked: true }).length, 5);
});
console.log(`\n${pass} kiểm thử /listacc đạt`);
