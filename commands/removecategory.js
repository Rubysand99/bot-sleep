const { SlashCommandBuilder } = require('discord.js');
const { isOwnerId } = require('../utils/permissions');
const { cfg } = require('../utils/runtime');
const { rotateSoldCategory } = require('../utils/soldMove');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('removecategory')
        .setDescription('Dọn danh mục Sold: đổi tên thành Sold N và tạo danh mục Sold mới (Owner)'),

    async execute(interaction) {
        if (!isOwnerId(interaction.user.id, interaction.guild)) {
            return await interaction.reply({ content: '❌ Lệnh này chỉ dành riêng cho Owner Shop!', allowedMentions: { parse: [] } });
        }
        await interaction.deferReply();
        const r = await rotateSoldCategory(interaction.guild, cfg('SOLD_CATEGORY_ID', interaction.guild));
        await interaction.editReply({
            content: r.ok
                ? `✅ Đã đổi danh mục cũ thành **${r.archivedName}** và tạo danh mục **${r.category.name}** mới làm danh mục Sold.`
                : `❌ ${r.problem}`,
            allowedMentions: { parse: [] }
        });
    }
};
