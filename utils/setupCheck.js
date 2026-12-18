// Kiểm tra bot đã được cài đặt đủ để chạy đúng trong 1 server chưa (lệnh /kiemtra, chỉ Owner).
// Trả về các mục { title, lines[] }, mỗi dòng bắt đầu bằng ✅ (ổn) / ⚠️ (nên sửa) / ❌ (bot sẽ lỗi).
const { PermissionFlagsBits: P, ChannelType } = require('discord.js');
const db = require('./db');
const { cfg } = require('./runtime');
const profile = require('./profile');
const emojis = require('./emojis');
const { isPrimaryOwner, isValidSnowflake } = require('./permissions');
const { CONFIG_KEYS } = require('./config');
const { legitChannelFor } = require('./runtime');

const OK = '✅', WARN = '⚠️', BAD = '❌';
const envSet = (k) => Boolean(String(process.env[k] || '').trim());

// Quyền bot cần có ở cấp server
const GUILD_PERMS = [
    ['ViewChannel', 'Xem kênh', true], ['SendMessages', 'Gửi tin nhắn', true], ['EmbedLinks', 'Nhúng link (embed)', true],
    ['AttachFiles', 'Đính kèm file (card / QR)', true], ['ReadMessageHistory', 'Đọc lịch sử tin nhắn', true],
    ['ManageChannels', 'Quản lý kênh (tạo ticket, đổi tên kênh)', true], ['ManageRoles', 'Quản lý role (role mốc / role done)', false],
    ['AddReactions', 'Thêm reaction (legit)', true], ['UseExternalEmojis', 'Dùng emoji ngoài server', true], ['ManageMessages', 'Quản lý tin nhắn (sticky)', false]
];

// Mục cấu hình kênh: [khóa, bắt buộc?, loại, quyền cần có trong kênh / danh mục]
const CHANNEL_RULES = {
    AUTOREACTER_VOUCH: { need: true, kind: 'text', perms: ['ViewChannel', 'ReadMessageHistory', 'AddReactions', 'ManageChannels'] },
    STOCK_ID: { need: true, kind: 'any', perms: ['ViewChannel', 'ManageChannels', 'SendMessages', 'AttachFiles'] },
    TICKET_CATEGORY_ID: { need: true, kind: 'category', perms: ['ViewChannel', 'ManageChannels'] },
    SOLD_CATEGORY_ID: { need: true, kind: 'category', perms: ['ViewChannel', 'ManageChannels'] },
    BILL_ID: { need: true, kind: 'text', perms: ['ViewChannel', 'SendMessages', 'AttachFiles'] },
    TRANSCRIPT_ID: { need: true, kind: 'text', perms: ['ViewChannel', 'SendMessages', 'AttachFiles'] },
    KENH_VOUCH: { need: false, kind: 'text', perms: [] },
    KENH_YOUTUBE: { need: false, kind: 'text', perms: [] },
    KENH_2FA: { need: false, kind: 'text', perms: [] },
    KENH_LOCK: { need: false, kind: 'text', perms: [] }
};

async function runSetupCheck(client, guild) {
    const sections = [];
    const me = guild.members?.me || await guild.members?.fetchMe?.().catch(() => null);
    const botPerms = me?.permissions;

    // ---- 1. Biến môi trường của bot (chung mọi server) ----
    const env = [];
    for (const k of ['DISCORD_TOKEN', 'CLIENT_ID', 'OWNER_ID', 'MONGODB_URI']) {
        if (!envSet(k) && !(k === 'MONGODB_URI' && envSet('MONGO_URL'))) env.push(`${BAD} Thiếu biến \`${k}\``);
    }
    if (envSet('OWNER_ID') && !isValidSnowflake(process.env.OWNER_ID.trim())) env.push(`${BAD} \`OWNER_ID\` không phải ID Discord hợp lệ`);
    const key = String(process.env.DATA_ENCRYPTION_KEY || '');
    env.push(key.length >= 16 ? `${OK} \`DATA_ENCRYPTION_KEY\` đã đặt` : `${BAD} \`DATA_ENCRYPTION_KEY\` thiếu hoặc quá ngắn (cần từ 16 ký tự)`);
    env.push(`${OK} Chế độ bot: \`${profile.current().id}\` (${profile.brand()})`);
    const allowed = profile.allowedGuilds();
    if (allowed.length && !allowed.includes(guild.id)) env.push(`${WARN} Server này KHÔNG nằm trong \`ALLOWED_GUILD_IDS\` (chỉ Owner gốc dùng được, người khác bị từ chối)`);
    else env.push(allowed.length ? `${OK} Server này nằm trong \`ALLOWED_GUILD_IDS\`` : `${OK} \`ALLOWED_GUILD_IDS\` để trống: bot phục vụ mọi server`);
    if (profile.ownerOnlyGuild(guild.id)) env.push(`${WARN} Server này nằm trong \`OWNER_ONLY_GUILD_IDS\`: chỉ Owner gốc dùng được bot`);
    try { await db.getSetting('__kiemtra__'); env.push(`${OK} Kết nối MongoDB ổn`); }
    catch (err) { env.push(`${BAD} MongoDB lỗi: ${String(err.message).slice(0, 120)}`); }
    sections.push({ title: '1. Biến môi trường & dữ liệu', lines: env });

    // ---- 2. Quyền của bot ở server ----
    const pl = [];
    if (!botPerms) pl.push(`${WARN} Không đọc được quyền của bot trong server`);
    else if (botPerms.has(P.Administrator)) pl.push(`${OK} Bot có quyền Administrator (đủ mọi quyền)`);
    else for (const [flag, label, must] of GUILD_PERMS) {
        if (botPerms.has(P[flag])) continue;
        pl.push(`${must ? BAD : WARN} Bot thiếu quyền **${label}**`);
    }
    if (botPerms && !pl.length) pl.push(`${OK} Bot đủ các quyền cần thiết`);
    if (guild.mfaLevel === 1) pl.push(`${WARN} Server bật "Yêu cầu 2FA cho thao tác quản trị": tài khoản chủ bot phải bật 2FA, nếu không bot không tạo được kênh ticket (lỗi "Two factor is required")`);
    sections.push({ title: '2. Quyền của bot', lines: pl });

    // ---- 3. Kênh / danh mục ----
    const cl = [];
    for (const k of CONFIG_KEYS) {
        const rule = CHANNEL_RULES[k.value] || { need: false, kind: 'text', perms: [] };
        const id = k.value === 'AUTOREACTER_VOUCH' ? legitChannelFor(guild.id) : cfg(k.value, guild);
        const name = k.name.split(' (')[0];
        if (!id) { cl.push(`${rule.need ? BAD : WARN} **${name}**: chưa đặt (\`/config set\`)`); continue; }
        const ch = guild.channels.cache.get(id) || await guild.channels.fetch(id).catch(() => null);
        if (!ch) { cl.push(`${rule.need ? BAD : WARN} **${name}**: <#${id}> không có trong server này (đã xóa hoặc thuộc server khác)`); continue; }
        const isCat = ch.type === ChannelType.GuildCategory;
        if (rule.kind === 'category' && !isCat) { cl.push(`${BAD} **${name}**: <#${id}> phải là DANH MỤC (category), đang là kênh thường`); continue; }
        if (rule.kind === 'text' && isCat) { cl.push(`${BAD} **${name}**: <#${id}> là danh mục, cần chọn kênh chat`); continue; }
        const perms = ch.permissionsFor?.(me || client.user);
        const missing = perms ? rule.perms.filter(f => !perms.has(P[f])) : [];
        cl.push(missing.length ? `${BAD} **${name}**: <#${id}> bot thiếu quyền ${missing.join(', ')}` : `${OK} **${name}**: <#${id}>`);
    }
    const doneRole = cfg('DONE_ROLE_ID', guild);
    if (doneRole) cl.push(guild.roles.cache.has(doneRole) ? `${OK} **Role tặng khi done**: <@&${doneRole}>` : `${BAD} **Role tặng khi done**: role ${doneRole} không tồn tại`);
    sections.push({ title: '3. Kênh & danh mục (/config)', lines: cl });

    // ---- 4. Role Staff / Owner / Seller ----
    const rl = [];
    for (const [k, label, must] of [['STAFF_ROLE_ID', 'Staff', true], ['OWNER_ROLE_ID', 'Owner', false], ['SELLER_ROLE_ID', 'Seller', false]]) {
        const id = cfg(k, guild);
        if (!id) rl.push(`${must ? WARN : OK} Role ${label}: chưa đặt${must ? ' (đặt bằng `/staff role`, hoặc thêm Staff bằng `/staff add`)' : ''}`);
        else rl.push(guild.roles.cache.has(id) ? `${OK} Role ${label}: <@&${id}>` : `${BAD} Role ${label}: ${id} không tồn tại trong server`);
    }
    sections.push({ title: '4. Role', lines: rl });

    // ---- 5. Thanh toán của người bán + kho acc ----
    const pay = [];
    try {
        const accounts = await db.findAccounts({ status: { $in: ['AVAILABLE', 'LOCKED', 'PROCESSING'] } });
        const stock = accounts.filter(a => a.status === 'AVAILABLE');
        pay.push(`${OK} Kho: **${stock.length}** acc đang bán, ${accounts.length - stock.length} acc khóa / đang có đơn`);
        const noCreds = stock.filter(a => a.hasCredentials === false);
        if (noCreds.length) pay.push(`${WARN} **${noCreds.length}** acc chưa có thông tin đăng nhập (bot không tự DM được): ${noCreds.slice(0, 8).map(a => `\`${a.username}\``).join(', ')}${noCreds.length > 8 ? '…' : ''}`);
        const sellers = [...new Set(stock.map(a => a.sellerId).filter(Boolean))];
        const linkQr = envSet('LINK_QR');
        for (const sid of sellers.slice(0, 15)) {
            const hasPayos = Boolean(await db.hasPayosChannel(sid)) || (isPrimaryOwner(sid) && envSet('PAYOS_CLIENT_ID') && envSet('PAYOS_API_KEY') && envSet('PAYOS_CHECKSUM_KEY'));
            const hasQr = Boolean(await db.getStaffQR(sid));
            pay.push(hasPayos || hasQr ? `${OK} Người bán <@${sid}>: ${hasPayos ? 'payOS' : 'VietQR'}` : linkQr ? `${WARN} Người bán <@${sid}>: chưa có payOS / VietQR, dùng ảnh QR chung \`LINK_QR\` (phải xác nhận tay)` : `${BAD} Người bán <@${sid}>: chưa có payOS (\`/payos set\`) hoặc VietQR (\`/set_qr\`), khách mua sẽ không có mã thanh toán`);
        }
        if (!sellers.length) pay.push(`${WARN} Chưa có acc nào đang bán trong server này`);
    } catch (err) { pay.push(`${WARN} Không đọc được kho acc: ${String(err.message).slice(0, 100)}`); }
    sections.push({ title: '5. Kho acc & thanh toán', lines: pay });

    // ---- 6. Emoji ----
    const slots = emojis.activeSlots();
    const hidden = [];
    for (const s of slots) {
        const e = emojis.effective(s.key, guild.id);
        const p = emojis.parseEmoji(e.configured);
        if (p?.custom && !client.emojis.cache.has(p.id)) hidden.push(s.key);
    }
    sections.push({ title: '6. Emoji', lines: [hidden.length
        ? `${WARN} ${hidden.length}/${slots.length} emoji custom bot không thấy (${hidden.slice(0, 10).join(', ')}${hidden.length > 10 ? '…' : ''}): bot dùng emoji thường thay thế. Mời bot vào server chứa emoji hoặc dùng \`/emoji set\``
        : `${OK} Bot thấy đủ ${slots.length} emoji`] });
    return sections;
}

// Tóm tắt: số mục lỗi / cảnh báo
function summarize(sections) {
    const all = sections.flatMap(s => s.lines);
    return { bad: all.filter(l => l.startsWith(BAD)).length, warn: all.filter(l => l.startsWith(WARN)).length };
}

module.exports = { runSetupCheck, summarize };
