// Chuyển kênh đã bán sang danh mục Sold (dùng chung cho lệnh `sold` và nút Confirm của ticket).
// Trả về { ok, moved, problem?, err?, created? } và KHÔNG ném lỗi, để người gọi tự log / báo cho staff.
// Danh mục Sold đầy 50 kênh thì "xoay vòng": danh mục cũ đổi tên thành "<tên> 1", "<tên> 2", ... và một danh mục
// mới mang tên "<tên>" (cùng quyền) trở thành danh mục Sold. Lệnh /removecategory dùng chung cơ chế này.
const { ChannelType } = require('discord.js');
const { setConfig } = require('./config');
const { cfg } = require('./runtime');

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

// "Sold 3" -> { base: 'Sold', n: 3 } ; "Sold" -> { base: 'Sold', n: 0 }
function splitName(name) {
    const m = /^(.*?)\s+(\d+)$/.exec(String(name || '').trim());
    return m ? { base: m[1].trim(), n: parseInt(m[2], 10) } : { base: String(name || '').trim(), n: 0 };
}

// Xoay vòng danh mục Sold (gọi bên trong withGuildLock). Lỗi giữa chừng thì hoàn tác rồi ném lỗi.
async function rotate(guild, cat) {
    const oldName = String(cat.name);
    const { base } = splitName(oldName);
    const escaped = base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`^${escaped}\\s+(\\d+)$`, 'i');
    const numbers = [...guild.channels.cache.values()]
        .filter(c => c?.type === ChannelType.GuildCategory && c.id !== cat.id)
        .map(c => parseInt(re.exec(String(c.name || '').trim())?.[1] || '0', 10));
    const archivedName = `${base} ${Math.max(0, ...numbers) + 1}`;
    const overwrites = cat.permissionOverwrites?.cache
        ? [...cat.permissionOverwrites.cache.values()].map(o => ({ id: o.id, type: o.type, allow: o.allow, deny: o.deny }))
        : [];
    const reason = `Xoay vòng danh mục Sold: ${oldName} -> ${archivedName}`;

    const created = await guild.channels.create({
        name: base,
        type: ChannelType.GuildCategory,
        permissionOverwrites: overwrites,
        position: typeof cat.position === 'number' ? cat.position : undefined,
        reason
    });
    let renamed = false;
    try {
        await cat.setName(archivedName, reason);
        renamed = true;
        await setConfig('SOLD_CATEGORY_ID', created.id, guild.id);
    } catch (err) {
        if (renamed) await cat.setName(oldName).catch(() => null);
        await created.delete('Hoàn tác xoay vòng danh mục Sold').catch(() => null);
        throw err;
    }
    return { category: created, archived: cat, archivedName };
}

// Danh mục Sold đang dùng (đơn trước có thể vừa xoay vòng, nên ID người gọi đưa vào đã cũ)
function currentSoldCategory(guild, fallback) {
    const id = cfg('SOLD_CATEGORY_ID', guild.id);
    const c = id ? guild.channels.cache.get(id) : null;
    return c && c.type === ChannelType.GuildCategory ? c : fallback;
}

// Xoay vòng theo yêu cầu (lệnh /removecategory). Trả về { ok, category?, archivedName?, problem? }, không ném lỗi.
async function rotateSoldCategory(guild, soldCatId) {
    if (!soldCatId) return { ok: false, problem: 'Chưa đặt **danh mục Sold**: dùng `/set_kenhsold` trước.' };
    const cat = await guild.channels.fetch(soldCatId).catch(() => null);
    if (!cat || cat.type !== ChannelType.GuildCategory) {
        return { ok: false, problem: 'Danh mục Sold đang đặt không còn tồn tại hoặc không phải danh mục. Chạy lại `/set_kenhsold`.' };
    }
    return withGuildLock(guild.id, async () => {
        const current = currentSoldCategory(guild, cat);
        if (!countChildren(guild, current.id)) return { ok: false, problem: `Danh mục **${current.name}** đang trống, chưa cần dọn.` };
        try {
            return { ok: true, ...(await rotate(guild, current)) };
        } catch (err) {
            return {
                ok: false, err,
                problem: err?.code === 50013
                    ? 'Bot thiếu quyền **Manage Channels** để tạo / đổi tên danh mục.'
                    : `Không dọn được danh mục **${current.name}**: ${err?.message || 'lỗi không rõ'}`
            };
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
    const rotateError = (err, c) => fail(err?.code === 50013
        ? `Danh mục **${c.name}** đã đầy nhưng bot thiếu quyền **Manage Channels** để tự tạo danh mục Sold mới.`
        : `Danh mục **${c.name}** đã đầy và không tự tạo được danh mục mới: ${err?.message || 'lỗi không rõ'}`, err, c);

    return withGuildLock(guild.id, async () => {
        const current = currentSoldCategory(guild, cat);

        // Kênh đã nằm trong một danh mục Sold (đang dùng hoặc "Sold N") thì không cần chuyển nữa
        const { base } = splitName(current.name);
        const parent = channel.parentId ? guild.channels.cache.get(channel.parentId) : null;
        if (channel.parentId === current.id) return { ok: true, moved: false };
        if (parent && parent.type === ChannelType.GuildCategory && splitName(parent.name).base.toLowerCase() === base.toLowerCase()
            && /^\s*\d+\s*$/.test(String(parent.name).slice(base.length))) {
            return { ok: true, moved: false };
        }

        let target = current, created = false;
        if (countChildren(guild, current.id) >= MAX_CHANNELS_PER_CATEGORY) {
            try { ({ category: target } = await rotate(guild, current)); created = true; }
            catch (err) { return rotateError(err, current); }
        }

        try {
            await channel.setParent(target.id, { lockPermissions: false });
            return { ok: true, moved: true, category: target, created };
        } catch (err) {
            if (!isFullError(err)) return fail(describeError(err, target), err, target);
            // Bộ nhớ đệm của bot chưa kịp cập nhật nên đếm thiếu: Discord báo đầy thì xoay vòng
            let next;
            try { ({ category: next } = await rotate(guild, target)); }
            catch (err2) { return rotateError(err2, target); }
            try {
                await channel.setParent(next.id, { lockPermissions: false });
                return { ok: true, moved: true, category: next, created: true };
            } catch (err2) {
                return fail(describeError(err2, next), err2, next);
            }
        }
    });
}

module.exports = { moveToSoldCategory, rotateSoldCategory, MAX_CHANNELS_PER_CATEGORY };
