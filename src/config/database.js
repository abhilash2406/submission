import { Sequelize } from 'sequelize';
import { getEnvironment } from './environment.js';

let sequelizeInstance = null;

/**
 * Creates a Sequelize instance from validated environment configuration.
 * @param {Readonly<Record<string, unknown>>} [env]
 * @returns {Sequelize}
 */
export function createSequelizeInstance(env = getEnvironment()) {
  const commonOptions = {
    dialect: 'postgres',
    logging: false,
    pool: {
      max: env.DB_POOL_MAX,
      min: env.DB_POOL_MIN,
      acquire: env.DB_POOL_ACQUIRE,
      idle: env.DB_POOL_IDLE
    },
    define: {
      underscored: true,
      timestamps: true
    }
  };

  if (env.DATABASE_URL) {
    return new Sequelize(env.DATABASE_URL, commonOptions);
  }

  return new Sequelize(env.DB_NAME, env.DB_USER, env.DB_PASSWORD, {
    ...commonOptions,
    host: env.DB_HOST,
    port: env.DB_PORT
  });
}

/**
 * Returns the shared application Sequelize instance.
 * @returns {Sequelize}
 */
export function getSequelize() {
  if (!sequelizeInstance) {
    sequelizeInstance = createSequelizeInstance();
  }
  return sequelizeInstance;
}

/**
 * Verifies database connectivity during startup.
 */
export async function testDatabaseConnection() {
  await getSequelize().authenticate();
}

/**
 * Gracefully closes the Sequelize connection pool.
 */
export async function closeDatabaseConnection() {
  if (sequelizeInstance) {
    await sequelizeInstance.close();
    sequelizeInstance = null;
  }
}
