'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.createTable(
        'hourly_submission_aggregates',
        {
          form_id: {
            type: Sequelize.STRING(128),
            allowNull: false,
            primaryKey: true
          },
          window_start: {
            type: Sequelize.DATE,
            allowNull: false,
            primaryKey: true
          },
          window_end: {
            type: Sequelize.DATE,
            allowNull: false
          },
          submission_count: {
            type: Sequelize.BIGINT,
            allowNull: false,
            defaultValue: 0
          },
          updated_at: {
            type: Sequelize.DATE,
            allowNull: false,
            defaultValue: Sequelize.fn('NOW')
          }
        },
        { transaction }
      );
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.dropTable('hourly_submission_aggregates', { transaction });
    });
  }
};
