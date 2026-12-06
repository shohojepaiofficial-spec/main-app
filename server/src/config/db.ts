import mongoose from "mongoose";

export const connectDB = async (): Promise<void> => {
  const uri = process.env.MONGODB_URI;

  if (!uri) {
    console.error("MONGODB_URI is not set in .env — server will run without a database connection.");
    return;
  }

  mongoose.connection.on("disconnected", () => console.error("MongoDB disconnected"));
  mongoose.connection.on("reconnected", () => console.log("MongoDB reconnected"));

  try {
    // retryWrites/retryReads are on by default via the +srv connection
    // string, but spelled out here so a transient blip on Atlas's side
    // (replica election, brief network hiccup) gets retried by the driver
    // instead of surfacing as a one-off failure to whichever request hit it.
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000, retryWrites: true, retryReads: true });
    console.log("MongoDB connected");
  } catch (error) {
    console.error("MongoDB connection error:", error);
    process.exit(1);
  }
};
