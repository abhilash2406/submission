'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.createTable(
        'submissions',
        {
          id: {
            type: Sequelize.BIGINT,
            primaryKey: true,
            autoIncrement: true,
            allowNull: false
          },
          form_id: {
            type: Sequelize.STRING(128),
            allowNull: false
          },
          idempotency_key: {
            type: Sequelize.STRING(255),
            allowNull: false
          },
          email: {
            type: Sequelize.STRING(320),
            allowNull: false
          },
          data: {
            type: Sequelize.JSONB,
            allowNull: false
          },
          created_at: {
            type: Sequelize.DATE,
            allowNull: false,
            defaultValue: Sequelize.fn('NOW')
          },
          updated_at: {
            type: Sequelize.DATE,
            allowNull: false,
            defaultValue: Sequelize.fn('NOW')
          }
        },
        { transaction }
      );

      await queryInterface.addConstraint('submissions', {
        fields: ['idempotency_key'],
        type: 'unique',
        name: 'uq_submissions_idempotency_key',
        transaction
      });

      await queryInterface.addIndex(
        'submissions',
        ['form_id', { name: 'created_at', order: 'DESC' }, { name: 'id', order: 'DESC' }],
        {
          name: 'idx_submissions_form_created_id',
          transaction
        }
      );

      await queryInterface.addIndex(
        'submissions',
        [{ name: 'created_at', order: 'ASC' }, { name: 'id', order: 'ASC' }],
        {
          name: 'idx_submissions_created_id',
          transaction
        }
      );
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.dropTable('submissions', { transaction });
    });
  }
};
