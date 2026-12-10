const dotenv = require('dotenv');

dotenv.config({ quiet: true });

function buildConfig() {
  const baseOptions = {
    dialect: 'postgres',
    logging: false
  };

  if (process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0) {
    return {
      use_env_variable: 'DATABASE_URL',
      ...baseOptions
    };
  }

  return {
    username: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 5432),
    ...baseOptions
  };
}

const config = buildConfig();

module.exports = {
  development: config,
  test: config,
  production: config
};
