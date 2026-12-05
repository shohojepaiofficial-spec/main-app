import { Request, Response } from "express";
import mongoose from "mongoose";

// How much of the database is in use, for the admin dashboard's
// Infrastructure tile — same "remaining credit" story as Railway, but for
// Atlas's free-tier storage cap. Always available (no API token needed):
// `db.stats()` runs on the app's own live connection.
export interface DbUsage {
  dataSize: number;
  storageSize: number;
  indexSize: number;
  totalSize: number;
}

export const getDbUsage = async (_req: Request, res: Response) => {
  const db = mongoose.connection.db;
  if (!db) {
    res.status(503).json({ message: "Database not connected" });
    return;
  }
  try {
    const stats = await db.stats();
    const usage: DbUsage = {
      dataSize: stats.dataSize,
      storageSize: stats.storageSize,
      indexSize: stats.indexSize,
      totalSize: stats.storageSize + stats.indexSize,
    };
    res.json(usage);
  } catch (err) {
    console.error("Database usage check failed:", (err as Error).message);
    res.status(502).json({ message: "Could not get database usage" });
  }
};
