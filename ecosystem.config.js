const path = require("path");
const root = __dirname;

module.exports = {
  apps: [
    {
      name: "stocks-bot-backend",
      script: "/usr/bin/node",
      args: "/root/stocks-bot/backend/node_modules/.bin/tsx src/index.ts",
      cwd: path.join(root, "backend"),
      watch: false,
      autorestart: true,
      max_restarts: 10,
      restart_delay: 2000,
      env: {
        NODE_ENV: "production",
        PORT: "8084",
        PAPER_TRADING: "true",
        STRATEGY_ENABLED: "true",
        ALPACA_API_KEY: "",
        ALPACA_SECRET_KEY: "",
        TELEGRAM_BOT_TOKEN: "",
        TELEGRAM_CHAT_ID: "",
      },
    },
    {
      name: "stocks-bot-dashboard",
      script: "/usr/bin/node",
      args: "/root/stocks-bot/dashboard/node_modules/.bin/next start -p 3084",
      cwd: path.join(root, "dashboard"),
      watch: false,
      autorestart: true,
      max_restarts: 10,
      restart_delay: 2000,
      env: {
        NODE_ENV: "production",
      },
    },
  ],
};
