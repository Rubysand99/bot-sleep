// Chuyển kênh đã bán sang danh mục Sold (dùng chung cho lệnh `sold` và nút Confirm của ticket).
// Trả về { ok, moved, problem?, err?, created? } và KHÔNG ném lỗi, để người gọi tự log / báo cho staff.
// Chỉ dùng MỘT danh mục Sold. Đầy 50 kênh (hoặc Owner gõ /removecategory) thì "dọn": xóa các kênh trong đó,
// ghi tên vào kênh chung "sold-<tổng số kênh đã dọn>" (mỗi lần dọn 1 embed). Danh mục được giữ lại dùng tiếp.
const { ChannelType, EmbedBuilder } = require('discord.js');
const db = require('./db');
const { cfg } = require('./runtime');
const { checkDeletable } = require('./channelManager');

const MAX_CHANNELS_PER_CATEGORY = 50;   // giới hạn của Discord

const isFullError = (err) => err?.code === 50035 || /maximum number of channels/i.test(err?.message || '');

// Mỗi server chỉ cho 1 lượt chọn / tạo danh mục tại một thời điểm (tránh Confirm cùng lúc tạo trùng danh mục)
const locks = new Map();
function withGuildLock(guildId, fn) {
    const prev = locks.get(guildId) || Promise.resolve();
    const run = prev.catch(() => null).then(fn);
    const tail = run.catch(() => null);
    locks.set(guildId, tail);
    tail.then(() => { if (locks.get(guildId) === tail) locks.delete(guildId); });
    return run;
}

const countChildren = (guild, catId) => [...guild.channels.cache.values()].filter(c => c?.parentId === catId).length;

// "Sold 3" -> { base: 'Sold', n: 3 } (danh mục "Sold N" do bản cũ tạo vẫn được coi là đã bán)
function splitName(name) {
    const m = /^(.*?)\s+(\d+)$/.exec(String(name || '').trim());
    return m ? { base: m[1].trim(), n: parseInt(m[2], 10) } : { base: String(name || '').trim(), n: 0 };
}

const logKey = (guild) => `SOLD_LOG_CHANNEL@${guild.id}`;
const countKey = (guild) => `SOLD_CLEANED@${guild.id}`;

// Kênh nhật ký dùng chung: nằm TRONG danh mục Sold (không bị dọn), cùng quyền với danh mục.
// Danh mục đang đầy thì tạo tạm ở ngoài, dọn xong mới chuyển vào.
async function getLogChannel(guild, cat, total) {
    const id = await db.getSetting(logKey(guild));
    const existing = id ? await guild.channels.fetch(id).catch(err => { if (err?.code === 10003) return null; throw err; }) : null;
    if (existing) return existing;
    const overwrites = cat.permissionOverwrites?.cache
        ? [...cat.permissionOverwrites.cache.values()].map(o => ({ id: o.id, type: o.type, allow: o.allow, deny: o.deny }))
        : [];
    const created = await guild.channels.create({
        name: `sold-${total}`, type: ChannelType.GuildText, permissionOverwrites: overwrites,
        parent: countChildren(guild, cat.id) < MAX_CHANNELS_PER_CATEGORY ? cat.id : undefined, reason: 'Kênh ghi các kênh Sold đã dọn'
    });
    await db.saveSetting(logKey(guild), created.id);
    return created;
}

// Chia danh sách tên thành các đoạn vừa giới hạn mô tả embed (4096 ký tự)
function chunk(names) {
    const parts = [''];
    for (const n of names) {
        const line = `• ${n}\n`;
        if (parts[parts.length - 1].length + line.length > 4000) parts.push('');
        parts[parts.length - 1] += line;
    }
    return parts;
}

const buildEmbeds = (names, total, label) => chunk(names).map(text => new EmbedBuilder()
    .setTitle(`🧹 Đã dọn ${names.length} kênh ${label}`.slice(0, 256))
    .setColor('#FF4D4D')
    .setDescription(text || '*(không xóa được kênh nào)*')
    .setFooter({ text: `Tổng đã dọn: ${total}` })
    .setTimestamp());

// Dọn danh mục Sold (gọi bên trong withGuildLock). Ghi danh sách TRƯỚC rồi mới xóa: không ghi được thì không xóa gì.
// cat = danh mục được dọn; home = danh mục Sold (nơi đặt kênh nhật ký)
async function cleanup(guild, cat, home = cat) {
    const label = cat.id === home.id ? 'Sold' : `trong ${cat.name}`;
    const targets = [];
    const logId = await db.getSetting(logKey(guild));
    for (const c of [...guild.channels.cache.values()].filter(x => x?.parentId === cat.id)) {
        if (c.id !== logId && (await checkDeletable(c)).ok) targets.push(c);   // chừa kênh hệ thống và card còn hàng
    }
    if (!targets.length) return { count: 0, total: 0, failed: 0, logChannel: null };

    const before = Number(await db.getSetting(countKey(guild), 0)) || 0;
    const names = targets.map(c => c.name);
    const logChannel = await getLogChannel(guild, home, before + targets.length);
    const message = await logChannel.send({ embeds: buildEmbeds(names, before + targets.length, label).slice(0, 10), allowedMentions: { parse: [] } });

    const deleted = [];
    let error = null;
    for (const c of targets) {
        const name = c.name;
        try { await c.delete('Dọn danh mục Sold'); deleted.push(name); }
        catch (err) { if (err?.code === 10003) deleted.push(name); else error = err; }
    }

    const total = before + deleted.length;
    await db.saveSetting(countKey(guild), total);
    if (deleted.length !== targets.length) await message.edit({ embeds: buildEmbeds(deleted, total, label).slice(0, 10) }).catch(() => null);
    if (logChannel.parentId !== home.id) await Promise.resolve(logChannel.setParent(home.id, { lockPermissions: false })).catch(() => null);
    // Discord giới hạn đổi tên 2 lần / 10 phút nên không chờ
    if (logChannel.name !== `sold-${total}`) Promise.resolve(logChannel.setName(`sold-${total}`)).catch(() => null);
    if (!deleted.length && error) throw error;
    return { count: deleted.length, total, failed: targets.length - deleted.length, logChannel };
}

const cleanupProblem = (err) => err?.code === 50013
    ? 'Bot thiếu quyền **Manage Channels** hoặc không gửi được tin vào kênh ghi nhật ký Sold.'
    : `Không dọn được: ${err?.message || 'lỗi không rõ'}`;

// Dọn theo yêu cầu (lệnh /removecategory). Trả về { ok, count?, total?, failed?, logChannel?, problem? }, không ném lỗi.
// targetId: danh mục khác do Owner chọn; bỏ trống thì dọn danh mục Sold
async function cleanSoldCategory(guild, soldCatId, targetId = null) {
    if (!soldCatId) return { ok: false, problem: 'Chưa đặt **danh mục Sold**: dùng `/set_kenhsold` trước.' };
    const cat = await guild.channels.fetch(soldCatId).catch(() => null);
    if (!cat || cat.type !== ChannelType.GuildCategory) {
        return { ok: false, problem: 'Danh mục Sold đang đặt không còn tồn tại hoặc không phải danh mục. Chạy lại `/set_kenhsold`.' };
    }
    let target = cat;
    if (targetId && targetId !== cat.id) {
        target = await guild.channels.fetch(targetId).catch(() => null);
        if (!target || target.type !== ChannelType.GuildCategory) return { ok: false, problem: 'Mục đã chọn không phải danh mục.' };
        if (target.id === cfg('TICKET_CATEGORY_ID', guild)) return { ok: false, problem: 'Không dọn danh mục ticket (sẽ hủy các đơn đang mở).' };
    }
    return withGuildLock(guild.id, async () => {
        try {
            const r = await cleanup(guild, target, cat);
            if (!r.count) return { ok: false, problem: `Danh mục **${target.name}** không có kênh nào để dọn.` };
            return { ok: true, ...r };
        } catch (err) {
            return { ok: false, err, problem: cleanupProblem(err) };
        }
    });
}

async function moveToSoldCategory(channel, soldCatId, guildArg = null) {
    const guild = guildArg || channel?.guild;
    if (!channel || !guild) return { ok: false, moved: false, problem: 'Không xác định được server của kênh.' };
    if (!soldCatId) {
        return { ok: false, moved: false, problem: 'Chưa đặt **danh mục Sold**: dùng `/config set muc:Danh mục chứa kênh đã bán kenh:<danh mục>` hoặc `/set_kenhsold`.' };
    }

    const cat = await guild.channels.fetch(soldCatId).catch(() => null);
    if (!cat) {
        return { ok: false, moved: false, problem: `Danh mục Sold đang đặt (\`${soldCatId}\`) **không thuộc server này** hoặc đã bị xóa. Hãy chạy \`/config set\` ngay trong server này.` };
    }
    if (cat.type !== ChannelType.GuildCategory) {
        return { ok: false, moved: false, problem: `<#${soldCatId}> **không phải là danh mục (category)**, hãy chọn đúng danh mục chứa kênh đã bán.` };
    }

    const fail = (problem, err, category) => ({ ok: false, moved: false, problem, err, category });
    const describeError = (err, c) =>
        err?.code === 50013 ? `Bot thiếu quyền **Manage Channels** ở kênh này hoặc ở danh mục **${c.name}**.`
        : `Không chuyển được kênh sang **${c.name}**: ${err?.message || 'lỗi không rõ'}`;
    const cleanError = (err) => fail(`Danh mục **${cat.name}** đã đầy nhưng chưa dọn được. ${cleanupProblem(err)}`, err, cat);

    return withGuildLock(guild.id, async () => {
        // Kênh đã nằm trong danh mục Sold thì không cần chuyển nữa
        const { base } = splitName(cat.name);
        const parent = channel.parentId ? guild.channels.cache.get(channel.parentId) : null;
        if (channel.parentId === cat.id) return { ok: true, moved: false };
        if (parent && parent.type === ChannelType.GuildCategory && splitName(parent.name).base.toLowerCase() === base.toLowerCase()
            && /^\s*\d+\s*$/.test(String(parent.name).slice(base.length))) {
            return { ok: true, moved: false };
        }

        let cleaned = 0;
        if (countChildren(guild, cat.id) >= MAX_CHANNELS_PER_CATEGORY) {
            try { cleaned = (await cleanup(guild, cat)).count; }
            catch (err) { return cleanError(err); }
        }

        try {
            await channel.setParent(cat.id, { lockPermissions: false });
            return { ok: true, moved: true, category: cat, cleaned };
        } catch (err) {
            if (!isFullError(err)) return fail(describeError(err, cat), err, cat);
            // Bộ nhớ đệm của bot chưa kịp cập nhật nên đếm thiếu: Discord báo đầy thì dọn rồi thử lại
            try { cleaned = (await cleanup(guild, cat)).count; }
            catch (err2) { return cleanError(err2); }
            try {
                await channel.setParent(cat.id, { lockPermissions: false });
                return { ok: true, moved: true, category: cat, cleaned };
            } catch (err2) {
                return fail(isFullError(err2)
                    ? `Danh mục **${cat.name}** đã đầy (tối đa ${MAX_CHANNELS_PER_CATEGORY} kênh) và không có kênh nào dọn được.`
                    : describeError(err2, cat), err2, cat);
            }
        }
    });
}

module.exports = { moveToSoldCategory, cleanSoldCategory, MAX_CHANNELS_PER_CATEGORY };
