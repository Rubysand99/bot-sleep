const { SlashCommandBuilder, ChannelType } = require('discord.js');
const { isOwnerId } = require('../utils/permissions');
const { cfg } = require('../utils/runtime');
const { cleanSoldCategory } = require('../utils/soldMove');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('removecategory')
        .setDescription('Xóa các kênh trong danh mục Sold và ghi tên vào kênh sold-N (Owner)')
        .addChannelOption(opt =>
            opt.setName('danhmuc')
                .setDescription('Danh mục cần dọn (bỏ trống = danh mục Sold)')
                .addChannelTypes(ChannelType.GuildCategory)
                .setRequired(false)),

    async execute(interaction) {
        if (!isOwnerId(interaction.user.id, interaction.guild)) {
            return await interaction.reply({ content: '❌ Lệnh này chỉ dành riêng cho Owner Shop!', allowedMentions: { parse: [] } });
        }
        await interaction.deferReply();
        const r = await cleanSoldCategory(interaction.guild, cfg('SOLD_CATEGORY_ID', interaction.guild), interaction.options.getChannel('danhmuc')?.id);
        await interaction.editReply({
            content: r.ok
                ? `✅ Đã dọn **${r.count}** kênh, danh sách ở <#${r.logChannel.id}>.` + (r.failed ? ` Còn ${r.failed} kênh chưa xóa được.` : '')
                : `❌ ${r.problem}`,
            allowedMentions: { parse: [] }
        }).catch(() => null);   // lệnh có thể được gõ trong kênh vừa bị xóa
    }
};
