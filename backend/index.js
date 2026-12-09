import dotenv from 'dotenv';
import mongoose from 'mongoose';
import connectDB from './config/db.js';
import { createApp } from './app.js';
import { getOrCreatePolicy } from './services/riskGateService.js';
import { seedIfEmpty } from './scripts/seed.js';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  try {
    await connectDB();
    await getOrCreatePolicy();

    if (process.env.AUTO_SEED === 'true') {
      await seedIfEmpty();
    }

    const app = createApp();
    const server = app.listen(PORT, () => {
      console.log(`TradeGate API listening on port ${PORT}`);
    });

    const shutdown = async (signal) => {
      console.log(`${signal} received, shutting down gracefully...`);
      server.close(async () => {
        await mongoose.connection.close();
        process.exit(0);
      });
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  } catch (err) {
    console.error('Failed to start TradeGate API:', err);
    process.exit(1);
  }
}

startServer();
