const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const db = require('../utils/db');
const { checkStaffOrOwner } = require('../utils/permissions');
const { buildList, STATUS_LABEL } = require('../utils/listAcc');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('listacc')
        .setDescription('Xem danh sách acc trong kho (không hiện thông tin đăng nhập)')
        .addStringOption(o => o.setName('trangthai').setDescription('Lọc theo trạng thái (mặc định: chưa bán)').addChoices(
            { name: 'Chưa bán (đang bán + khóa + đang có đơn)', value: 'chuaban' },
            { name: 'Đang bán', value: 'dangban' },
            { name: 'Đang khóa', value: 'khoa' },
            { name: 'Đang có đơn', value: 'codon' },
            { name: 'Đã bán', value: 'daban' },
            { name: 'Tất cả', value: 'tatca' }
        )),

    async execute(interaction) {
        if (!checkStaffOrOwner(interaction.member)) {
            return await interaction.reply({ content: '❌ Lệnh này chỉ dành cho Staff hoặc Owner!', allowedMentions: { parse: [] } });
        }
        await interaction.deferReply();
        try {
            const filter = interaction.options.getString('trangthai') || 'chuaban';
            const accounts = await db.findAccounts({});
            const { lines, total, shown, counts } = buildList(accounts, filter);
            const sum = Object.keys(STATUS_LABEL).filter(k => counts[k]).map(k => `${STATUS_LABEL[k]}: **${counts[k]}**`).join(' · ') || 'Kho trống';
            let desc = `${sum}\n\n` + (lines.length ? lines.join('\n') : '*Không có acc nào khớp bộ lọc.*');
            if (shown < total) desc += `\n\n*…và ${total - shown} acc nữa. Lọc bằng \`trangthai\` để xem gọn hơn.*`;
            const embed = new EmbedBuilder()
                .setTitle(`📦 Danh sách acc (${total})`)
                .setColor('#00FFAA')
                .setDescription(desc);
            await interaction.editReply({ embeds: [embed], allowedMentions: { parse: [] } });
        } catch (err) {
            console.error('[LỖI LISTACC]:', err);
            await interaction.editReply({ content: `❌ Đã xảy ra lỗi: ${err.message}` }).catch(() => null);
        }
    }
};
